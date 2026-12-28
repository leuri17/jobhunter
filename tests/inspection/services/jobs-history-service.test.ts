import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { JobsHistoryService } from '../../../src/inspection/services/jobs-history-service.js';
import { InspectionNotFoundError } from '../../../src/inspection/errors.js';
import {
  buildInspectionHarness,
  FIXTURE_TS,
  seedJob,
  seedPipelineRun,
  seedProfileAndFilter,
  type InspectionHarness,
} from './helpers/inspection-harness.js';

const OLDER_TS = '2026-08-19T10:00:00.000Z';
const NEWER_TS = '2026-08-21T10:00:00.000Z';

describe('JobsHistoryService', () => {
  let harness: InspectionHarness;
  let service: JobsHistoryService;
  let profileVersionId: number;
  let filterConfigVersionId: number;
  let runId: number;
  let searchId: number;
  let jobInternalId: number;

  beforeEach(async () => {
    harness = buildInspectionHarness();
    service = new JobsHistoryService(harness.repositories);
    const seeded = await seedProfileAndFilter(harness.repositories);
    profileVersionId = seeded.profileVersionId;
    filterConfigVersionId = seeded.filterConfigVersionId;

    const run = await seedPipelineRun(harness.repositories, {
      searches: [{ searchQuery: 'engineer', locationName: 'Rotterdam', geoId: '1' }],
      profileVersionId,
      filterConfigVersionId,
      startTimestamp: FIXTURE_TS,
    });
    runId = run.runId;
    searchId = run.searchIds[0]!;

    const job = await seedJob(harness.repositories, {
      sourceJobId: '4242',
      runId,
      searchId,
      extractionStatus: 'complete',
      title: 'Senior Engineer',
      company: 'Acme',
      location: 'Rotterdam',
      description: 'Build distributed systems.',
    });
    jobInternalId = job.jobId;
  });

  afterEach(() => {
    harness.cleanup();
  });

  async function insertFilterResult(options: {
    readonly timestamp: string;
    readonly outcome: 'accepted' | 'rejected' | 'error';
    readonly rejectionReasons?: readonly unknown[];
  }): Promise<number> {
    return harness.repositories.filterResults.activateResult({
      jobId: jobInternalId,
      pipelineRunId: runId,
      filterConfigVersionId,
      filterConfigHash: 'filter-content-hash',
      profileVersionId,
      profileHash: 'profile-content-hash',
      filterImplementationVersion: 'filter-impl-1',
      fingerprint: `fp-${options.timestamp}`,
      timestamp: options.timestamp,
      overallOutcome: options.outcome,
      rulesEvaluated: [],
      rulesPassed: [],
      rulesFailed: [],
      rejectionReasons: options.rejectionReasons ?? null,
    });
  }

  async function insertScoreResult(options: {
    readonly timestamp: string;
    readonly overallScore: number;
    readonly success?: boolean;
    readonly errorCode?: string | null;
  }): Promise<number> {
    return harness.repositories.scoreResults.activateResult({
      jobId: jobInternalId,
      pipelineRunId: runId,
      filterResultId: null,
      fingerprint: `score-fp-${options.timestamp}`,
      timestamp: options.timestamp,
      promptVersion: 'prompt-v1',
      rubricVersion: 'rubric-v1',
      model: 'gpt-5.6-sol',
      reasoningEffort: 'medium',
      scorerImplementationVersion: 'scorer-impl-1',
      categoryScores: [],
      overallScore: options.overallScore,
      success: options.success ?? true,
      errorCode: options.errorCode ?? null,
    });
  }

  async function insertUsage(
    scoreResultId: number,
    startTimestamp: string,
    tokenUsage: unknown,
  ): Promise<void> {
    await harness.repositories.aiProviderMetadata.insert({
      operationType: 'job_scoring',
      relatedEntityType: 'score_result',
      relatedEntityId: scoreResultId,
      inputHashes: [],
      promptVersion: 'prompt-v1',
      structuredOutputSchemaVersion: 1,
      model: 'gpt-5.6-sol',
      reasoningEffort: 'medium',
      configJson: {},
      tokenUsage,
      attemptCount: 1,
      startTimestamp,
      success: true,
    });
  }

  it('answers newest first and flags the active row', async () => {
    await insertFilterResult({ timestamp: OLDER_TS, outcome: 'rejected' });
    await insertFilterResult({ timestamp: NEWER_TS, outcome: 'accepted' });
    await insertScoreResult({ timestamp: OLDER_TS, overallScore: 60 });
    await insertScoreResult({ timestamp: NEWER_TS, overallScore: 85 });

    const payload = await service.show(`job_${jobInternalId}`);

    expect(payload.filterResults.map((row) => row.timestamp)).toEqual([NEWER_TS, OLDER_TS]);
    expect(payload.filterResults.map((row) => row.active)).toEqual([true, false]);
    expect(payload.filterResults[0]?.outcome).toBe('accepted');
    expect(payload.filterResults[0]?.configVersionId).toBe(filterConfigVersionId);
    expect(payload.scoreResults.map((row) => row.timestamp)).toEqual([NEWER_TS, OLDER_TS]);
    expect(payload.scoreResults.map((row) => row.active)).toEqual([true, false]);
    expect(payload.scoreResults[0]?.overallScore).toBe(85);
    expect(payload.scoreResults[0]?.model).toBe('gpt-5.6-sol');
    expect(payload.scoreResults[0]?.reasoningEffort).toBe('medium');
    expect(payload.scoreResults[0]?.success).toBe(true);
    expect(payload.scoreResults[0]?.errorCode).toBeNull();
  });

  it('projects rejection reasons as strings', async () => {
    await insertFilterResult({
      timestamp: NEWER_TS,
      outcome: 'rejected',
      rejectionReasons: ['excluded_company:Globex', 42],
    });

    const payload = await service.show(`job_${jobInternalId}`);

    expect(payload.filterResults[0]?.rejectionReasons).toEqual(['excluded_company:Globex', '42']);
  });

  it('carries a failed score attempt with its error code', async () => {
    await insertScoreResult({
      timestamp: NEWER_TS,
      overallScore: 0,
      success: false,
      errorCode: 'scoring_provider_error',
    });

    const payload = await service.show(`job_${jobInternalId}`);

    expect(payload.scoreResults[0]?.success).toBe(false);
    expect(payload.scoreResults[0]?.errorCode).toBe('scoring_provider_error');
  });

  it('joins token usage from the score result metadata row', async () => {
    const withUsage = await insertScoreResult({ timestamp: OLDER_TS, overallScore: 60 });
    await insertScoreResult({ timestamp: NEWER_TS, overallScore: 85 });
    await insertUsage(withUsage, NEWER_TS, { promptTokens: 4120, completionTokens: 380 });

    const payload = await service.show(`job_${jobInternalId}`);

    expect(payload.scoreResults.find((row) => row.id === withUsage)?.usage).toEqual({
      promptTokens: 4120,
      completionTokens: 380,
    });
    expect(payload.scoreResults.find((row) => row.active)?.usage).toBeNull();
  });

  it('answers null usage when the stored token usage is not a token pair', async () => {
    const scoreResultId = await insertScoreResult({ timestamp: NEWER_TS, overallScore: 85 });
    await insertUsage(scoreResultId, NEWER_TS, { promptTokens: 'lots' });

    const payload = await service.show(`job_${jobInternalId}`);

    expect(payload.scoreResults[0]?.usage).toBeNull();
  });

  it('keeps the newest metadata row when a score result has several', async () => {
    const scoreResultId = await insertScoreResult({ timestamp: NEWER_TS, overallScore: 85 });
    await insertUsage(scoreResultId, OLDER_TS, { promptTokens: 1, completionTokens: 1 });
    await insertUsage(scoreResultId, NEWER_TS, { promptTokens: 4120, completionTokens: 380 });

    const payload = await service.show(`job_${jobInternalId}`);

    expect(payload.scoreResults[0]?.usage).toEqual({
      promptTokens: 4120,
      completionTokens: 380,
    });
  });

  it('answers empty arrays for a job with no history', async () => {
    const payload = await service.show(`job_${jobInternalId}`);

    expect(payload).toEqual({ filterResults: [], scoreResults: [] });
  });

  it('resolves the numeric sourceJobId form', async () => {
    await insertFilterResult({ timestamp: NEWER_TS, outcome: 'accepted' });

    const payload = await service.show('4242');

    expect(payload.filterResults).toHaveLength(1);
  });

  it('throws InspectionNotFoundError("jobs_show_invalid_identifier") for an invalid identifier', async () => {
    await expect(service.show('not_a_valid_id')).rejects.toBeInstanceOf(InspectionNotFoundError);
    await expect(service.show('not_a_valid_id')).rejects.toMatchObject({
      code: 'jobs_show_invalid_identifier',
    });
  });

  it('throws InspectionNotFoundError("jobs_show_not_found") for an unknown job id', async () => {
    await expect(service.show('job_9999')).rejects.toBeInstanceOf(InspectionNotFoundError);
    await expect(service.show('job_9999')).rejects.toMatchObject({
      code: 'jobs_show_not_found',
    });
  });
});
