import { ApplicationError, ExitCode } from '@jobhunter/core/errors';

// Nginx convention: 499 Client Closed Request = the client disconnected
// before the server finished. Used for `ExitCode.UserCancellation` (130),
// which would otherwise map to HTTP 130 (informational, unparseable by
// most clients).
const CLIENT_CLOSED_REQUEST = 499;

interface ClientError {
  readonly statusCode: number;
  readonly code: 'invalid_json_body' | 'empty_json_body' | 'invalid_request';
  readonly message: string;
  /** What the stderr line names: the error's own code, or its status when it has none. */
  readonly reportedAs: string | number;
}

/**
 * Classify a client error: anything but an `ApplicationError` that carries
 * a 4xx `statusCode`, the way Fastify's body parser reports a body it
 * cannot hand to a handler. Answered with the fixed copy returned here,
 * never with the error's own message.
 */
function clientErrorFor(error: unknown): ClientError | undefined {
  if (error instanceof ApplicationError || typeof error !== 'object' || error === null) {
    return undefined;
  }
  const statusCode = 'statusCode' in error ? error.statusCode : undefined;
  if (typeof statusCode !== 'number' || statusCode < 400 || statusCode > 499) {
    return undefined;
  }
  const ownCode = 'code' in error && typeof error.code === 'string' ? error.code : undefined;
  const reportedAs = ownCode ?? statusCode;
  switch (ownCode) {
    case 'FST_ERR_CTP_INVALID_JSON_BODY':
      return {
        statusCode: 400,
        code: 'invalid_json_body',
        message: 'Request body is not valid JSON.',
        reportedAs,
      };
    case 'FST_ERR_CTP_EMPTY_JSON_BODY':
      return {
        statusCode: 400,
        code: 'empty_json_body',
        message: 'Request body is empty.',
        reportedAs,
      };
    default:
      return {
        statusCode,
        code: 'invalid_request',
        message: 'The request could not be read.',
        reportedAs,
      };
  }
}

export function statusFor(error: unknown): number {
  if (error instanceof ApplicationError) {
    switch (error.exitCode) {
      case 2:
        return 400;
      case 3:
        return 404;
      case 4:
        return 409;
      case 5:
        return 502;
      case ExitCode.UserCancellation:
        return CLIENT_CLOSED_REQUEST;
      default:
        return error.exitCode >= 100 && error.exitCode < 600 ? error.exitCode : 500;
    }
  }
  return clientErrorFor(error)?.statusCode ?? 500;
}

export function envelopeFor(error: unknown): Record<string, unknown> {
  if (error instanceof ApplicationError) {
    return {
      schemaVersion: 1,
      error: {
        code: error.code,
        message: error.message,
        details: error.metadata ?? null,
      },
    };
  }
  const clientError = clientErrorFor(error);
  if (clientError !== undefined) {
    process.stderr.write(
      `sidecar: client_error (${clientError.reportedAs}): ${clientError.message}\n`,
    );
    return {
      schemaVersion: 1,
      error: { code: clientError.code, message: clientError.message, details: null },
    };
  }
  // Non-`ApplicationError`: never leak raw message text to the client.
  // Log the full error server-side for diagnostics; return a generic
  // envelope to the caller.
  process.stderr.write(`sidecar: internal_error (non-ApplicationError): ${String(error)}\n`);
  if (error instanceof Error && error.stack !== undefined) {
    process.stderr.write(`${error.stack}\n`);
  }
  return {
    schemaVersion: 1,
    error: { code: 'internal_error', message: 'Internal server error', details: null },
  };
}
