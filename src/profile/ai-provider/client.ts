import AiProvider from 'openai';
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from 'openai/error';

import {
  AiProviderAuthenticationError,
  AiProviderBillingError,
  AiProviderEmptyResponseError,
  AiProviderNetworkError,
  AiProviderInvalidRequestError,
  AiProviderRateLimitError,
  AiProviderRefusalError,
  AiProviderPermissionError,
  AiProviderServerError,
  AiProviderTimeoutError,
  AiProviderUnsupportedModelError,
  ProfileExtractionError,
  ProfileExtractionRefusalError,
} from './errors.js';
import {
  DEFAULT_REFUSAL_MARKERS,
  createRefusalDetector,
  detectRefusal,
  type RefusalDetectorOptions,
} from './refusal-detector.js';
import { getResponseSchema } from './response-schemas.js';
import type {
  AiProviderExtractionRawResponse,
  AiProviderClient,
  AiProviderExtractionRequest,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 60_000;

const DEFAULT_RETRY_AFTER_SECONDS = 1;

/**
 * Error codes that the AiProvider API uses to signal quota / billing
 * exhaustion. We treat these as **non-retryable billing failures** even
 * when they arrive on a 429 (rate-limit) response, otherwise we would
 * burn the entire retry budget on a permanent billing problem.
 */
const QUOTA_ERROR_CODES: ReadonlySet<string> = new Set([
  'insufficient_quota',
  'billing_not_active',
  'billing_hard_limit_reached',
  'account_deactivated',
  'plan_upgrade_required',
]);

/**
 * Options accepted by {@link createDefaultAiProviderClient} in addition
 * to the transport-level `apiKey` + `timeoutMs` + `maxRetries`. The
 * refusal-detection knobs flow from `config.aiProvider.{refusalMarkers,flagEmptyBodies}`
 * (see `src/config/schema.ts`) so a model-version bump can add new
 * markers without code-surgery in this module.
 */
export interface DefaultAiProviderClientRefusalOptions {
  readonly refusalMarkers?: readonly string[];
  readonly flagEmptyBodies?: boolean;
}

/**
 * Build the production `AiProviderClient` backed by the official `openai`
 * SDK. The SDK is imported only inside this module — every other file
 * in `src/profile/` (and all tests) sees the `AiProviderClient` interface
 * only, so the dependency boundary stays clean.
 *
 * The client is a pure transport: it forwards the pre-built `messages`
 * from the request, looks up the response schema in
 * `RESPONSE_SCHEMA_REGISTRY`, and forwards an optional
 * `maxCompletionTokens` cap to the SDK. Prompt building is the
 * caller's responsibility (see `buildProfileExtractionPrompt` for
 * profile extraction, and `buildScoringPrompt` in `src/scoring/prompt.ts`
 * for scoring).
 *
 * `maxRetries` disables the SDK's built-in retry loop (default 2) for
 * callers whose retry policy is owned by `runWithRetry` — leaving both
 * active stacks three SDK attempts inside every service-level attempt.
 */
export function createDefaultAiProviderClient(options: {
  readonly apiKey: string;
  /** OpenAI-compatible endpoint; omitted → the SDK's default (api.openai.com/v1). */
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly maxRetries?: number;
  readonly refusal?: DefaultAiProviderClientRefusalOptions;
}): AiProviderClient {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sdk = new AiProvider({
    apiKey: options.apiKey,
    timeout: timeoutMs,
    ...(options.baseUrl !== undefined ? { baseURL: options.baseUrl } : {}),
    ...(options.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
  });
  const detect = createRefusalDetector(toRefusalDetectorOptions(options.refusal));

  return {
    async extract(request: AiProviderExtractionRequest): Promise<AiProviderExtractionRawResponse> {
      const responseSchema = getResponseSchema(
        request.responseSchemaName,
        request.structuredOutputSchemaVersion,
      );
      try {
        const completion = await sdk.chat.completions.create({
          model: request.model,
          reasoning_effort: request.reasoningEffort,
          messages: [...request.messages],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: request.responseSchemaName,
              schema: responseSchema.schema,
              strict: true,
            },
          },
          ...(request.maxCompletionTokens !== undefined && {
            max_completion_tokens: request.maxCompletionTokens,
          }),
        });

        const choice = completion.choices[0];
        const refusalText = choice?.message?.refusal ?? '';
        const rawJsonText = choice?.message?.content ?? '';
        const usage = completion.usage;
        const tokenUsage =
          usage === null || usage === undefined
            ? null
            : { promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens };

        // The AiProvider API returns HTTP 200 on refusal; the model signals
        // the decline via `choices[0].message.refusal`. Surface it as a
        // typed error before the caller can mistake an empty
        // `rawJsonText` for a legitimate (but empty) extraction.
        if (refusalText.trim().length > 0) {
          throw new AiProviderRefusalError(refusalText);
        }
        if (rawJsonText.trim().length === 0) {
          // Some models emit `content: ""` on refusal-like behaviour
          // without populating `refusal`, or when truncation /
          // content-filter removes the completion. The caller cannot
          // parse this as structured output, so fail loud.
          throw new AiProviderEmptyResponseError();
        }

        // B2-M8: scan the raw content for refusal markers + empty
        // bodies the SDK signals missed. Routed through a typed error
        // (retryable once) so the existing `runWithRetry` classifier
        // gets the structured-output-failure signal it already
        // understands. `detect` is bound with the configured marker
        // list at construction time, so this hot path iterates the
        // marker array without re-reading config on every call.
        const refusal = detect(rawJsonText);
        if (refusal.isRefusal) {
          throw new ProfileExtractionRefusalError({
            reason: refusal.reason,
            ...(refusal.matchedMarker !== undefined
              ? { matchedMarker: refusal.matchedMarker }
              : {}),
          });
        }

        return { rawJsonText, tokenUsage };
      } catch (error) {
        throw translateSdkError(error);
      }
    },

    async validate(): Promise<void> {
      try {
        await sdk.models.list();
      } catch (error) {
        throw translateSdkError(error);
      }
    },

    async listModels(): Promise<readonly string[]> {
      try {
        const ids: string[] = [];
        for await (const model of await sdk.models.list()) {
          ids.push(model.id);
        }
        return [...ids].sort();
      } catch (error) {
        throw translateSdkError(error);
      }
    },
  };
}

/**
 * Build a `RefusalDetectorOptions` from the client-level options.
 * Defaults fall through to the module-level `DEFAULT_REFUSAL_MARKERS`
 * + `flagEmpty: true`.
 */
function toRefusalDetectorOptions(
  options: DefaultAiProviderClientRefusalOptions | undefined,
): RefusalDetectorOptions | undefined {
  if (options === undefined) return undefined;
  const out: {
    markers?: readonly string[];
    flagEmpty?: boolean;
  } = {};
  if (options.refusalMarkers !== undefined) {
    out.markers = options.refusalMarkers;
  }
  if (options.flagEmptyBodies !== undefined) {
    out.flagEmpty = options.flagEmptyBodies;
  }
  // Touch the imported constant so the linter / tree-shaker doesn't
  // drop it from the build — it's the documented default for callers
  // who don't override.
  void DEFAULT_REFUSAL_MARKERS;
  return Object.keys(out).length === 0 ? undefined : out;
}

// `detectRefusal` is exported for tests + direct callers that want
// one-off scans without instantiating a client.
export { detectRefusal };

/**
 * Translate an arbitrary `openai` SDK error into the typed
 * `ProfileExtractionError` family. Existing `ProfileExtractionError`
 * subclasses are re-thrown unchanged so the retry policy can still
 * classify them via `OPENAI_RETRYABLE_ERROR_CODES`.
 *
 * The check order matters:
 * 1. `ProfileExtractionError` first (idempotent re-throw).
 * 2. Quota/billing errors on a 429 take precedence over the rate-limit
 *    mapping so we don't retry permanent billing failures.
 * 3. Otherwise match the SDK's documented status -> typed error mapping.
 * 4. Fall back to duck-typed status code for synthetic errors that
 *    happen to look like SDK errors.
 * 5. Anything else is a transport failure.
 */
function translateSdkError(error: unknown): unknown {
  if (error instanceof ProfileExtractionError) {
    return error;
  }

  if (error instanceof AuthenticationError) {
    return new AiProviderAuthenticationError({ status: error.status }, error);
  }
  if (error instanceof PermissionDeniedError) {
    return new AiProviderPermissionError({ status: error.status }, error);
  }
  if (error instanceof RateLimitError) {
    return translateRateLimitError(error);
  }
  if (error instanceof BadRequestError) {
    return translateBadRequestError(error);
  }
  if (error instanceof NotFoundError) {
    return translateNotFoundError(error);
  }
  if (error instanceof APIConnectionTimeoutError) {
    return new AiProviderTimeoutError({ status: null }, error);
  }
  if (error instanceof APIConnectionError) {
    return new AiProviderNetworkError({ status: null }, error);
  }
  if (error instanceof InternalServerError) {
    return new AiProviderServerError({ status: error.status }, error);
  }

  const status = (error as { status?: number } | null)?.status;
  if (typeof status === 'number') {
    return translateByStatus(status, error);
  }

  // Treat anything else (TypeError from fetch, network reset, etc.) as a
  // transport failure.
  return new AiProviderNetworkError({ status: null }, asError(error));
}

/**
 * 429 with a quota/billing code is a permanent failure — no amount of
 * retrying will fix it. 429 without a quota code is a transient rate
 * limit and is retried by the retry policy.
 */
function translateRateLimitError(error: RateLimitError): ProfileExtractionError {
  const code = readErrorCode((error as { error?: unknown }).error);
  if (code !== undefined && QUOTA_ERROR_CODES.has(code)) {
    return new AiProviderBillingError({ status: error.status, code }, error);
  }
  const retryAfterMs = parseRetryAfterMs(error.headers);
  return new AiProviderRateLimitError(retryAfterMs, { status: error.status, code }, error);
}

function translateBadRequestError(error: BadRequestError): ProfileExtractionError {
  const errorBody = (error as { error?: unknown }).error;
  const code = readErrorCode(errorBody);
  const type = readErrorType(errorBody);

  if (code === 'insufficient_quota' || type === 'insufficient_quota') {
    return new AiProviderBillingError({ status: error.status, code, type }, error);
  }
  if (
    code === 'model_not_found' ||
    type === 'model_not_found' ||
    code === 'unsupported_model' ||
    type === 'unsupported_model'
  ) {
    return new AiProviderUnsupportedModelError({ status: error.status, code, type }, error);
  }
  return new AiProviderInvalidRequestError({ status: error.status, code, type }, error);
}

/**
 * 404 is `AiProviderUnsupportedModelError` only when the upstream
 * explicitly tags the response as `model_not_found`. Any other 404
 * (e.g. an unknown endpoint) is a generic invalid request so the
 * caller can surface the precise code.
 */
function translateNotFoundError(error: NotFoundError): ProfileExtractionError {
  const errorBody = (error as { error?: unknown }).error;
  const code = readErrorCode(errorBody);
  const type = readErrorType(errorBody);
  if (code === 'model_not_found' || type === 'model_not_found') {
    return new AiProviderUnsupportedModelError({ status: error.status, code, type }, error);
  }
  return new AiProviderInvalidRequestError({ status: error.status, code, type }, error);
}

/**
 * Duck-typed fallback for synthetic errors that carry a `status` field
 * but no SDK class. Quota codes on a 429 take precedence over the
 * rate-limit mapping; unmatched 4xx codes map to `AiProviderInvalidRequestError`
 * (non-retryable), not to `AiProviderNetworkError` (which would be retried).
 */
function translateByStatus(status: number, error: unknown): ProfileExtractionError {
  if (status === 401) return new AiProviderAuthenticationError({ status }, asError(error));
  if (status === 403) return new AiProviderPermissionError({ status }, asError(error));
  if (status === 429) {
    const code = readErrorCode((error as { error?: unknown }).error);
    if (code !== undefined && QUOTA_ERROR_CODES.has(code)) {
      return new AiProviderBillingError({ status, code }, asError(error));
    }
    const retryAfterMs = parseRetryAfterMsFromUnknown(error);
    return new AiProviderRateLimitError(retryAfterMs, { status, code }, asError(error));
  }
  if (status === 400) return new AiProviderInvalidRequestError({ status }, asError(error));
  if (status === 402) return new AiProviderBillingError({ status }, asError(error));
  if (status === 408) return new AiProviderTimeoutError({ status }, asError(error));
  if (status === 404) {
    const code = readErrorCode((error as { error?: unknown }).error);
    if (code === 'model_not_found') {
      return new AiProviderUnsupportedModelError({ status, code }, asError(error));
    }
    return new AiProviderInvalidRequestError({ status, code }, asError(error));
  }
  if (status >= 500) return new AiProviderServerError({ status }, asError(error));
  // 4xx without a specific mapping (409, 422, 451, etc.) — non-retryable
  // client error, not a network failure.
  if (status >= 400 && status < 500) {
    return new AiProviderInvalidRequestError({ status }, asError(error));
  }
  return new AiProviderNetworkError({ status }, asError(error));
}

function asError(value: unknown): Error {
  if (value instanceof Error) return value;
  return new Error(typeof value === 'string' ? value : 'AiProvider SDK error');
}

function parseRetryAfterMs(headers: Headers | undefined): number | null {
  if (!headers) return null;
  const raw = headers.get('retry-after');
  if (raw === null) return null;
  const seconds = Number.parseFloat(raw);
  if (Number.isFinite(seconds)) return Math.round(seconds * 1000);
  return DEFAULT_RETRY_AFTER_SECONDS * 1000;
}

function parseRetryAfterMsFromUnknown(error: unknown): number | null {
  const headers = (error as { headers?: Headers } | null)?.headers;
  if (headers && typeof (headers as Headers).get === 'function') {
    return parseRetryAfterMs(headers as Headers);
  }
  return null;
}

function readErrorCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const record = body as Record<string, unknown>;
  const code = record['code'];
  return typeof code === 'string' ? code : undefined;
}

function readErrorType(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const record = body as Record<string, unknown>;
  const type = record['type'];
  return typeof type === 'string' ? type : undefined;
}
