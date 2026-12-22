/**
 * Typed triage errors.
 *
 * Mirrors `src/inspection/errors.ts`: one base class plus the two failure
 * classes this module raises. The exit codes drive the sidecar's HTTP mapping
 * (`desktop/sidecar/src/errors.ts`): `InvalidUsage` (2) → 400 and
 * `MissingRequired` (3) → 404.
 */

import {
  ApplicationError,
  type ApplicationErrorMetadata,
  ExitCode,
  type ExitCodeValue,
} from '../errors/application-error.js';

export class TriageError extends ApplicationError {
  constructor(
    code: string,
    message: string,
    exitCode: ExitCodeValue = ExitCode.Fatal,
    metadata: ApplicationErrorMetadata = {},
    cause?: Error,
  ) {
    super(code, message, exitCode, metadata, cause);
  }
}

/** A malformed identifier or an unreadable request body. Maps to HTTP 400. */
export class TriageValidationError extends TriageError {
  constructor(
    code: string,
    message: string,
    metadata: ApplicationErrorMetadata = {},
    cause?: Error,
  ) {
    super(code, message, ExitCode.InvalidUsage, metadata, cause);
  }
}

/** A well-formed identifier that matches no job. Maps to HTTP 404. */
export class TriageNotFoundError extends TriageError {
  constructor(
    code: string,
    message: string,
    metadata: ApplicationErrorMetadata = {},
    cause?: Error,
  ) {
    super(code, message, ExitCode.MissingRequired, metadata, cause);
  }
}
