// Centralized types for the desktop UI's API client.
//
// Re-exports zod-derived types and inspection/profile/config payloads
// from `@jobhunter/core/*` so Phase E pages can consume typed response
// payloads without depending on each core barrel directly.

import type { AiProviderId, OperationalConfig } from '@jobhunter/core/config';
import type {
  ProfileApprovalSummary,
  ProfileExtractionStatus,
  ProfileListEntry,
  ProfileRejectionResult,
  ProfileShowPayload,
  ProfileSourceRow,
  ProfileStatus,
  ProfileConflictRow,
  ProfileWarningRow,
  ProfessionalProfile,
  Certification,
  Education,
  Language,
  Project,
  Skill,
  WorkExperience,
} from '@jobhunter/core/profile';
import type {
  JobHistoryFilterResult,
  JobHistoryPayload,
  JobHistoryScoreResult,
  JobHistoryTokenUsage,
  JobListDecision,
  JobListRow,
  JobListSort,
  JobListState,
  JobListTriageFilter,
  JobShowDecision,
  JobShowPayload,
  JobShowRuleEvaluation,
  RunListRow,
  RunShowPayload,
} from '@jobhunter/core/inspection';
import type {
  FilterConfigSnapshot,
  FilterConfigVersionEntry,
  FilterPreviewResult,
  RefilterResult,
} from '@jobhunter/core/filter';

// Re-export the inferred types under their original names for callers that
// import directly from `./types`.
export type {
  JobHistoryFilterResult,
  JobHistoryPayload,
  JobHistoryScoreResult,
  JobHistoryTokenUsage,
  JobListDecision,
  JobListRow,
  JobListSort,
  JobListState,
  JobListTriageFilter,
  JobShowDecision,
  JobShowPayload,
  JobShowRuleEvaluation,
  RunListRow,
  RunShowPayload,
  OperationalConfig,
  ProfileApprovalSummary,
  ProfileListEntry,
  ProfileRejectionResult,
  ProfileShowPayload,
  ProfileSourceRow,
  ProfileStatus,
  ProfileConflictRow,
  ProfileWarningRow,
  ProfessionalProfile,
  Certification,
  Education,
  Language,
  Project,
  Skill,
  WorkExperience,
};

// --- API response shapes (mirror desktop/sidecar/src/routes/* handlers) ---

export interface HealthResponse {
  readonly schemaVersion: 1;
  readonly status: 'ok';
}

export interface PathsResponse {
  readonly schemaVersion: 1;
  readonly paths: Record<string, string>;
}

export interface ConfigResponse {
  readonly schemaVersion: 1;
  readonly config: OperationalConfig;
}

export interface ValidateConfigResponse {
  readonly schemaVersion: 1;
  readonly valid: true;
}

/** Where the sidecar persists the AiProvider API key (issue #211). */
export type SecretsBackend = 'keychain' | 'file';

/**
 * Why the backend fell back to the file store. Present only on
 * `file`; the UI matches on these stable tokens, never on messages.
 */
export type SecretsBackendReason = 'bridge_not_configured' | 'keychain_unavailable';

/** Backend fields carried by every /api/secrets/api-key response. */
interface SecretsBackendFields {
  readonly backend: SecretsBackend;
  readonly backendReason?: SecretsBackendReason;
}

/**
 * The API key itself is never returned. `masked` is enough for the UI
 * to show that a key exists without ever holding the real value.
 * Every response names the `provider` it answered for (#359) — the
 * requested one, or the saved config's when none was requested.
 * GET additionally reports whether a pre-keychain secrets file still
 * exists on disk so the UI can offer migration.
 */
export interface ApiKeyResponse extends SecretsBackendFields {
  readonly schemaVersion: 1;
  readonly configured: boolean;
  readonly source: 'stored' | 'environment' | 'none';
  readonly provider: AiProviderId;
  readonly masked: string;
  readonly legacyFilePresent: boolean;
}

/**
 * PUT /api/secrets/api-key response. Validation failures reject with
 * real HTTP error statuses (401 rejected / 503 unverifiable) and arrive
 * as a thrown `ApiError`, so `validated` is the only 200 shape.
 */
export interface PutApiKeyResponse extends SecretsBackendFields {
  readonly schemaVersion: 1;
  readonly status: 'validated';
  readonly configured: boolean;
  readonly source: 'stored' | 'none';
  readonly provider: AiProviderId;
  readonly masked: string;
}

/**
 * GET /api/ai-provider/models response. `configured: false` with an empty
 * list is the no-list outcome (no key for a provider whose catalog is
 * not public), not a failure — the UI keeps free-text entry. Real
 * failures (401 rejected / 503 unverifiable) reject as `ApiError`.
 */
export interface AiProviderModelsResponse {
  readonly schemaVersion: 1;
  readonly configured: boolean;
  readonly models: readonly string[];
}

/** DELETE /api/secrets/api-key response. */
export interface ClearApiKeyResponse extends SecretsBackendFields {
  readonly schemaVersion: 1;
  readonly configured: false;
  readonly source: 'none';
  readonly provider: AiProviderId;
  readonly masked: '';
}

/**
 * POST /api/secrets/api-key/migrate response. `migrated: false` is a
 * 200 outcome, not a failure: there was nothing to move, or no
 * keychain backend is in play. Real failures (409 shadowed, 500
 * verification, 503 backend) reject as `ApiError`.
 */
export type MigrateApiKeyResponse =
  | {
      readonly schemaVersion: 1;
      readonly migrated: true;
      readonly source: 'stored';
      readonly backend: 'keychain';
      readonly masked: string;
    }
  | {
      readonly schemaVersion: 1;
      readonly migrated: false;
      readonly reason: 'nothing_to_migrate' | 'no_keychain_backend';
    };

export interface ListProfilesResponse {
  readonly schemaVersion: 1;
  readonly profiles: readonly ProfileListEntry[];
}

export interface GetProfileResponse extends ProfileShowPayload {
  readonly schemaVersion: 1;
}

export interface ApproveProfileResponse extends ProfileApprovalSummary {
  readonly schemaVersion: 1;
}

export interface RejectProfileResponse extends ProfileRejectionResult {
  readonly schemaVersion: 1;
}

export interface ListSourcesResponse {
  readonly schemaVersion: 1;
  readonly sources: readonly ProfileSourceRow[];
}

export interface DeleteSourceResponse {
  readonly schemaVersion: 1;
  readonly removed: true;
}

export interface ImportSourcesResponse {
  readonly schemaVersion: 1;
  readonly status: string;
  readonly counts: { total: number; extracted: number; failed: number; reused: number };
  readonly sources: readonly {
    id: number;
    path: string;
    sourceType: string;
    sha256: string;
  }[];
  readonly failedSourcePaths: readonly string[];
}

export interface ExtractProfileResponse {
  readonly schemaVersion: 1;
  readonly status: ProfileExtractionStatus;
}

export interface EditProfileResponse {
  readonly schemaVersion: 1;
  readonly profileVersionId: number;
  readonly status: 'draft';
  readonly derived: boolean;
}

import type { ReevaluationPlan } from '@jobhunter/core/reevaluation';

export interface ReevaluateJobsResponse {
  readonly schemaVersion: 1;
  readonly plan: ReevaluationPlan;
}

/** Query parameters of `GET /api/jobs`. */
export interface ListJobsParams {
  readonly state: JobListState;
  readonly limit?: number;
  readonly page?: number;
  readonly q?: string;
  readonly sort?: JobListSort;
  readonly run?: string;
  readonly triage?: JobListTriageFilter;
  readonly minScore?: number;
  readonly company?: string;
  readonly location?: string;
}

export interface ListJobsResponse {
  readonly schemaVersion: 1;
  readonly state: JobListState;
  readonly limit: number;
  readonly offset: number;
  readonly total: number;
  readonly returned: number;
  readonly jobs: readonly JobListRow[];
}

export interface GetJobResponse extends JobShowPayload {
  readonly schemaVersion: 1;
}

export interface GetJobHistoryResponse extends JobHistoryPayload {
  readonly schemaVersion: 1;
}

/**
 * The user's own status for a job. Declared locally so the UI stays decoupled
 * from the `@jobhunter/core/triage` barrel.
 */
export type TriageStatus = 'saved' | 'applied' | 'hidden';

export interface JobDecision {
  readonly jobId: number;
  readonly status: TriageStatus | null;
  readonly note: string | null;
  readonly seenAt: string | null;
  readonly updatedAt: string;
}

export interface SetJobDecisionResponse {
  readonly schemaVersion: 1;
  readonly decision: JobDecision;
}

export interface BulkJobDecisionsResponse {
  readonly schemaVersion: 1;
  readonly updated: number;
}

export interface ListRunsResponse {
  readonly schemaVersion: 1;
  readonly limit: number;
  readonly returned: number;
  readonly runs: readonly RunListRow[];
}

export interface GetRunResponse extends RunShowPayload {
  readonly schemaVersion: 1;
}

export interface RunPipelineResponse {
  readonly schemaVersion: 1;
  readonly runId: string;
}

export interface CancelPipelineResponse {
  readonly schemaVersion: 1;
  readonly status: 'cancelling';
}

export interface PipelinePrerequisiteRef {
  readonly id: number;
  readonly contentHash: string;
}

export interface PipelinePrerequisitesResponse {
  readonly schemaVersion: 1;
  readonly aiProviderKeyConfigured: boolean;
  readonly activeProfile: PipelinePrerequisiteRef | null;
  readonly activeFilter: PipelinePrerequisiteRef | null;
  readonly configHash: string;
}

export interface ActivePipelineRunResponse {
  readonly schemaVersion: 1;
  readonly runId: string | null;
  readonly status: 'running' | 'cancelled' | 'done' | 'failed' | null;
}

export interface ScoringDecisionResponse {
  readonly schemaVersion: 1;
  readonly status: 'decided';
  readonly accepted: boolean;
}

export interface DefaultFilterResponse {
  readonly schemaVersion: 1;
  readonly filter: { readonly id: number; readonly contentHash: string };
  readonly created: boolean;
}

export type { FilterConfigSnapshot, FilterConfigVersionEntry, FilterPreviewResult, RefilterResult };

export interface ActiveFilterResponse {
  readonly schemaVersion: 1;
  readonly filter: FilterConfigSnapshot | null;
}

export interface FilterVersionsResponse {
  readonly schemaVersion: 1;
  readonly versions: readonly FilterConfigVersionEntry[];
}

export interface SaveFilterResponse {
  readonly schemaVersion: 1;
  readonly filter: FilterConfigSnapshot;
  readonly invalidatedFilterResults: number;
  readonly unchanged: boolean;
}

export interface FilterPreviewResponse {
  readonly schemaVersion: 1;
  readonly preview: FilterPreviewResult;
}

export interface RefilterResponse {
  readonly schemaVersion: 1;
  readonly refilter: RefilterResult;
}

export type { PipelineProgressEvent, PipelineRunCounters } from '@jobhunter/core/pipeline';

export interface GeoHit {
  readonly id: string;
  readonly type: 'GEO';
  readonly displayName: string;
  readonly trackingId?: string;
}

export interface GeoTypeaheadResponse {
  readonly schemaVersion: 1;
  readonly hits: readonly GeoHit[];
}
