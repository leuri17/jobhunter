import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  createRepositories,
  type DatabaseConnection,
  type Repositories,
} from '../../src/persistence/index.js';
import { jobs } from '../../src/persistence/schema.js';
import { JobDecisionService } from '../../src/triage/service.js';
import { TriageNotFoundError, TriageValidationError } from '../../src/triage/errors.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');
const NOW = new Date('2026-12-20T10:00:00.000Z');
const LATER = new Date('2026-12-20T11:00:00.000Z');

function insertJob(repositories: Repositories, sourceJobId: string): number {
  const rows = repositories.db
    .insert(jobs)
    .values({
      sourceJobId,
      extractionStatus: 'complete',
      firstDiscoveryTimestamp: '2026-12-20T09:00:00.000Z',
      lastRediscoveryTimestamp: '2026-12-20T09:00:00.000Z',
      createdTimestamp: '2026-12-20T09:00:00.000Z',
      updatedTimestamp: '2026-12-20T09:00:00.000Z',
    })
    .returning({ id: jobs.id })
    .all();
  const row = rows[0];
  if (row === undefined) throw new Error('insertJob: no row returned');
  return row.id;
}

describe('JobDecisionService', () => {
  let directory: string;
  let connection: DatabaseConnection;
  let repositories: Repositories;
  let service: JobDecisionService;
  let clock: Date;
  let jobId: number;
  let otherJobId: number;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'jobhunter-triage-'));
    connection = createDatabaseConnection(join(directory, 'jobhunter.sqlite'));
    runMigrations(connection, { migrationsFolder: join(REPO_ROOT, 'drizzle') });
    repositories = createRepositories(connection);
    clock = NOW;
    service = new JobDecisionService({ repositories, now: () => clock });
    jobId = insertJob(repositories, '4100000001');
    otherJobId = insertJob(repositories, '4100000002');
  });

  afterEach(() => {
    connection.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('sets a status and marks the job seen', async () => {
    const decision = await service.setDecision(`job_${jobId}`, { status: 'saved' });
    expect(decision).toEqual({
      jobId,
      status: 'saved',
      note: null,
      seenAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
  });

  it('accepts the LinkedIn source id as the identifier', async () => {
    const decision = await service.setDecision('4100000001', { status: 'applied' });
    expect(decision.jobId).toBe(jobId);
  });

  it('saving a note keeps the status and marks the job seen', async () => {
    await service.setDecision(`job_${jobId}`, { status: 'saved' });
    const decision = await service.setDecision(`job_${jobId}`, { note: 'call back' });
    expect(decision.status).toBe('saved');
    expect(decision.note).toBe('call back');
    expect(decision.seenAt).toBe(NOW.toISOString());
  });

  it('clears the status with an explicit null and keeps the row', async () => {
    await service.setDecision(`job_${jobId}`, { status: 'hidden', note: 'not for me' });
    const decision = await service.setDecision(`job_${jobId}`, { status: null });
    expect(decision.status).toBeNull();
    expect(decision.note).toBe('not for me');
  });

  it('keeps the first seenAt when a later decision arrives', async () => {
    await service.setDecision(`job_${jobId}`, { status: 'saved' });
    clock = LATER;
    const decision = await service.setDecision(`job_${jobId}`, { status: 'applied' });
    expect(decision.seenAt).toBe(NOW.toISOString());
    expect(decision.updatedAt).toBe(LATER.toISOString());
  });

  it.each([
    ['an empty body', {}],
    ['an unknown status', { status: 'bogus' }],
    ['an over-long note', { note: 'x'.repeat(2001) }],
    ['an unknown key', { status: 'saved', junk: 1 }],
    ['a body that is not an object', 'saved'],
  ])('rejects %s and writes nothing', async (_label, body) => {
    await expect(service.setDecision(`job_${jobId}`, body)).rejects.toMatchObject({
      code: 'triage_invalid_input',
    });
    expect(await service.getDecision(`job_${jobId}`)).toBeNull();
  });

  it.each([
    ['an empty note', ''],
    ['a whitespace-only note', '   \n\t '],
  ])('stores %s as null', async (_label, note) => {
    await service.setDecision(`job_${jobId}`, { status: 'saved', note: 'call back' });
    const decision = await service.setDecision(`job_${jobId}`, { note });
    expect(decision.note).toBeNull();
    expect(decision.status).toBe('saved');
  });

  it('rejects a malformed identifier with a validation error', async () => {
    await expect(service.setDecision('not-a-job', { status: 'saved' })).rejects.toBeInstanceOf(
      TriageValidationError,
    );
    await expect(service.setDecision('not-a-job', { status: 'saved' })).rejects.toMatchObject({
      code: 'triage_invalid_identifier',
    });
  });

  it('rejects an unknown job with a not-found error and writes nothing', async () => {
    await expect(service.setDecision('job_999999', { status: 'saved' })).rejects.toBeInstanceOf(
      TriageNotFoundError,
    );
    expect(await repositories.jobDecisions.findByJobIds([jobId])).toEqual([]);
  });

  it('bulkSetStatus updates every id and marks them seen', async () => {
    const result = await service.bulkSetStatus({ jobIds: [jobId, otherJobId], status: 'hidden' });
    expect(result).toEqual({ updated: 2 });
    const rows = await repositories.jobDecisions.findByJobIds([jobId, otherJobId]);
    expect(rows.map((r) => r.status)).toEqual(['hidden', 'hidden']);
    expect(rows.every((r) => r.seenAt === NOW.toISOString())).toBe(true);
  });

  it('bulkSetStatus keeps the first seenAt on a later run', async () => {
    await service.bulkSetStatus({ jobIds: [jobId], status: 'hidden' });
    clock = LATER;
    await service.bulkSetStatus({ jobIds: [jobId], status: 'saved' });
    const decision = await service.getDecision(`job_${jobId}`);
    expect(decision?.status).toBe('saved');
    expect(decision?.seenAt).toBe(NOW.toISOString());
  });

  it('counts distinct jobs when an id is repeated', async () => {
    const result = await service.bulkSetStatus({ jobIds: [jobId, jobId], status: 'hidden' });
    expect(result).toEqual({ updated: 1 });
  });

  it('bulkSetStatus clears a status and keeps the jobs seen', async () => {
    await service.bulkSetStatus({ jobIds: [jobId, otherJobId], status: 'hidden' });
    const result = await service.bulkSetStatus({ jobIds: [jobId, otherJobId], status: null });
    expect(result).toEqual({ updated: 2 });
    const rows = await repositories.jobDecisions.findByJobIds([jobId, otherJobId]);
    expect(rows.map((r) => r.status)).toEqual([null, null]);
    expect(rows.every((r) => r.seenAt === NOW.toISOString())).toBe(true);
  });

  it('bulkSetStatus writes nothing when one id is unknown', async () => {
    await expect(
      service.bulkSetStatus({ jobIds: [jobId, 999999], status: 'hidden' }),
    ).rejects.toMatchObject({ code: 'triage_job_not_found' });
    expect(await repositories.jobDecisions.findByJobIds([jobId])).toEqual([]);
  });

  it.each([
    ['an empty id list', { jobIds: [], status: 'saved' }],
    [
      'more than 200 ids',
      { jobIds: Array.from({ length: 201 }, (_, i) => i + 1), status: 'saved' },
    ],
    ['a missing status', { jobIds: [1] }],
  ])('bulkSetStatus rejects %s', async (_label, body) => {
    await expect(service.bulkSetStatus(body)).rejects.toMatchObject({
      code: 'triage_invalid_input',
    });
  });

  it('markSeen is idempotent', async () => {
    const first = await service.markSeen(`job_${jobId}`);
    clock = LATER;
    const second = await service.markSeen(`job_${jobId}`);
    expect(first.seenAt).toBe(NOW.toISOString());
    expect(second.seenAt).toBe(NOW.toISOString());
    expect(second.updatedAt).toBe(NOW.toISOString());
  });

  it('getDecision returns null when nothing was decided', async () => {
    expect(await service.getDecision(`job_${jobId}`)).toBeNull();
  });
});
