/**
 * Public barrel for `src/triage/`.
 *
 * The desktop UI must not import this barrel: the service pulls the
 * persistence repositories, which are not browser-safe. The UI declares the
 * three-value status union locally in `desktop/ui/src/lib/types.ts`.
 */

export {
  BulkJobDecisionsInputSchema,
  MAX_BULK_JOB_IDS,
  MAX_NOTE_LENGTH,
  SetJobDecisionInputSchema,
  TriageStatusSchema,
  type TriageStatus,
} from './schema.js';
export { TriageError, TriageNotFoundError, TriageValidationError } from './errors.js';
export { JobDecisionService, type JobDecision, type JobDecisionServiceOptions } from './service.js';
