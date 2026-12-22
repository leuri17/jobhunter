/**
 * Public barrel for `src/triage/`.
 *
 * The desktop UI declares its own `TriageStatus` union in `lib/types.ts`
 * rather than importing this barrel, so the UI stays decoupled from the core
 * module surface.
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
