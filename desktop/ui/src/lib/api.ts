import { invoke } from '@tauri-apps/api/core';
import type { AiProviderId } from '@jobhunter/core/config/schemas';
import { resolveSidecar } from './sidecar-url';
import type {
  ApiKeyResponse,
  ClearApiKeyResponse,
  MigrateApiKeyResponse,
  PutApiKeyResponse,
  ApproveProfileResponse,
  CancelPipelineResponse,
  ConfigResponse,
  DeleteSourceResponse,
  EditProfileResponse,
  ExtractProfileResponse,
  GeoTypeaheadResponse,
  GetJobHistoryResponse,
  GetJobResponse,
  GetProfileResponse,
  GetRunResponse,
  BulkJobDecisionsResponse,
  SetJobDecisionResponse,
  TriageStatus,
  HealthResponse,
  ImportSourcesResponse,
  ListJobsParams,
  ListJobsResponse,
  ListProfilesResponse,
  ListRunsResponse,
  ListSourcesResponse,
  AiProviderModelsResponse,
  PathsResponse,
  RejectProfileResponse,
  RunPipelineResponse,
  ValidateConfigResponse,
  PipelinePrerequisitesResponse,
  ActivePipelineRunResponse,
  ScoringDecisionResponse,
  DefaultFilterResponse,
  ActiveFilterResponse,
  FilterVersionsResponse,
  SaveFilterResponse,
  FilterPreviewResponse,
  RefilterResponse,
} from './types.js';
import type { ConfigPatch } from '@jobhunter/core/config';
import type { ProfessionalProfile } from '@jobhunter/core/profile';
import type { JobFilterConfig } from '@jobhunter/core/filter/schema';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function notifyPipelineComplete({
  status,
  count,
}: {
  status: string;
  count: number;
}): Promise<void> {
  try {
    await invoke('notify_pipeline_complete', { status, count });
  } catch {
    // best-effort; do not surface to user (dev mode without Tauri, etc.)
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  const errBody = (await res.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  if (errBody === null) {
    // Vite dev proxy synthesizes a 502 HTML page when the sidecar is
    // down (issue #202); no parseable envelope means the response did
    // not come from the sidecar.
    if (res.status >= 500) {
      return new ApiError(
        res.status,
        'sidecar_unreachable',
        'The JobHunter sidecar is not responding.',
      );
    }
    return new ApiError(res.status, 'unknown', res.statusText);
  }
  return new ApiError(
    res.status,
    errBody.error?.code ?? 'unknown',
    errBody.error?.message ?? res.statusText,
  );
}

async function requestForm<T>(path: string, form: FormData): Promise<T> {
  const baseUrl = (await resolveSidecar()).url;
  const res = await fetch(`${baseUrl}${path}`, { method: 'POST', body: form });
  if (!res.ok) {
    throw await toApiError(res);
  }
  return res.json() as Promise<T>;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const baseUrl = (await resolveSidecar()).url;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    throw await toApiError(res);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>('GET', '/api/health'),
  paths: () => request<PathsResponse>('GET', '/api/paths'),
  getConfig: () => request<ConfigResponse>('GET', '/api/config'),
  patchConfig: (patch: ConfigPatch) => request<ConfigResponse>('PATCH', '/api/config', { patch }),
  validateConfig: () => request<ValidateConfigResponse>('POST', '/api/config/validate'),
  /**
   * Key status for one provider, or — with no argument — for the
   * provider the saved config selects (the sidecar picks it).
   */
  getApiKeyStatus: (provider?: AiProviderId) =>
    request<ApiKeyResponse>(
      'GET',
      provider === undefined ? '/api/secrets/api-key' : `/api/secrets/api-key?provider=${provider}`,
    ),
  setApiKey: (
    apiKey: string,
    options: {
      readonly provider: AiProviderId;
      readonly baseUrl?: string;
      readonly allowPlaintextFallback?: boolean;
    },
  ) =>
    request<PutApiKeyResponse>('PUT', '/api/secrets/api-key', {
      apiKey,
      provider: options.provider,
      ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
      ...(options.allowPlaintextFallback === true ? { allowPlaintextFallback: true } : {}),
    }),
  clearApiKey: (provider: AiProviderId) =>
    request<ClearApiKeyResponse>('DELETE', `/api/secrets/api-key?provider=${provider}`),
  migrateApiKey: () => request<MigrateApiKeyResponse>('POST', '/api/secrets/api-key/migrate'),
  listAiProviderModels: (target: {
    readonly provider: AiProviderId;
    readonly baseUrl?: string;
  }) => {
    const params = new URLSearchParams({ provider: target.provider });
    if (target.baseUrl !== undefined) params.set('baseUrl', target.baseUrl);
    return request<AiProviderModelsResponse>('GET', `/api/ai-provider/models?${params}`);
  },
  listProfiles: (status?: string) =>
    request<ListProfilesResponse>('GET', `/api/profile${status ? `?status=${status}` : ''}`),
  getProfile: (id: string) => request<GetProfileResponse>('GET', `/api/profile/${id}`),
  approveProfile: (id: string, warnings: string[] = []) =>
    request<ApproveProfileResponse>('POST', `/api/profile/${id}/approve`, { warnings }),
  rejectProfile: (id: string) =>
    request<RejectProfileResponse>('POST', `/api/profile/${id}/reject`),
  listSources: () => request<ListSourcesResponse>('GET', '/api/profile/sources'),
  deleteSource: (id: number) =>
    request<DeleteSourceResponse>('DELETE', `/api/profile/sources/${id}`),
  importSources: (paths: string[]) => {
    const form = new FormData();
    for (const path of paths) {
      form.append('path', path);
    }
    return requestForm<ImportSourcesResponse>('/api/profile/import', form);
  },
  extractProfile: () => request<ExtractProfileResponse>('POST', '/api/profile/extract'),
  editProfile: (id: string, profile: ProfessionalProfile) =>
    request<EditProfileResponse>('POST', `/api/profile/${id}/edit`, { profile }),
  listJobs: (params: ListJobsParams) => {
    const qs = new URLSearchParams(
      Object.entries(params)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)]),
    ).toString();
    return request<ListJobsResponse>('GET', `/api/jobs${qs ? `?${qs}` : ''}`);
  },
  getJob: (id: string) => request<GetJobResponse>('GET', `/api/jobs/${id}`),
  getJobHistory: (id: string) => request<GetJobHistoryResponse>('GET', `/api/jobs/${id}/history`),
  setJobDecision: (id: string, body: { status?: TriageStatus | null; note?: string | null }) =>
    request<SetJobDecisionResponse>('PUT', `/api/jobs/${id}/decision`, body),
  setJobDecisions: (jobIds: readonly number[], status: TriageStatus | null) =>
    request<BulkJobDecisionsResponse>('PUT', '/api/jobs/decisions', {
      jobIds: [...jobIds],
      status,
    }),
  markJobSeen: (id: string) => request<SetJobDecisionResponse>('POST', `/api/jobs/${id}/seen`),
  reevaluateJobs: (body: {
    scope: string;
    jobId?: number;
    dryRun?: boolean;
    confirmScoring?: boolean;
  }) =>
    // Reevaluation plan shape isn't yet zod-narrowed; the sidecar returns the
    // service's `plan` field directly. Kept as `unknown` until Phase E adds
    // a typed schema for reevaluation outcomes.
    request<{ schemaVersion: 1; plan: unknown }>('POST', '/api/jobs/reevaluate', body),
  listRuns: (limit = 20) => request<ListRunsResponse>('GET', `/api/runs?limit=${limit}`),
  getRun: (id: string) => request<GetRunResponse>('GET', `/api/runs/${id}`),
  runPipeline: (requireScoringConfirmation: boolean) =>
    request<RunPipelineResponse>('POST', '/api/pipeline/run', {
      requireScoringConfirmation,
    }),
  getPipelinePrerequisites: () =>
    request<PipelinePrerequisitesResponse>('GET', '/api/pipeline/prerequisites'),
  getActivePipelineRun: () => request<ActivePipelineRunResponse>('GET', '/api/pipeline/active'),
  decideScoring: (runId: string, accepted: boolean) =>
    request<ScoringDecisionResponse>('POST', `/api/pipeline/${runId}/scoring-decision`, {
      accepted,
    }),
  cancelPipeline: (runId: string) =>
    request<CancelPipelineResponse>('POST', `/api/pipeline/${runId}/cancel`),
  geoTypeahead: (q: string) =>
    request<GeoTypeaheadResponse>('GET', `/api/linkedin/geo-typeahead?q=${encodeURIComponent(q)}`),
  createDefaultFilter: () => request<DefaultFilterResponse>('POST', '/api/filters/default'),
  getActiveFilter: () => request<ActiveFilterResponse>('GET', '/api/filters/active'),
  listFilterVersions: () => request<FilterVersionsResponse>('GET', '/api/filters/versions'),
  saveActiveFilter: (config: JobFilterConfig) =>
    request<SaveFilterResponse>('PUT', '/api/filters/active', config),
  previewFilter: (config: JobFilterConfig) =>
    request<FilterPreviewResponse>('POST', '/api/filters/preview', config),
  refilterJobs: () => request<RefilterResponse>('POST', '/api/filters/refilter'),
};
