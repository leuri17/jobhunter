import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../../src/persistence/migrations.js';
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from '../../../src/persistence/connection.js';
import { jobs, jobDecisions } from '../../../src/persistence/schema.js';
import { JobDecisionRepository } from '../../../src/persistence/repositories/job-decisions.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const NOW = '2026-12-20T10:00:00.000Z';
const LATER = '2026-12-20T11:00:00.000Z';

function ctxFrom(c: DatabaseConnection) {
  return { db: c.db };
}

function insertJob(connection: DatabaseConnection, sourceJobId: string): number {
  const rows = connection.db
    .insert(jobs)
    .values({
      sourceJobId,
      extractionStatus: 'complete',
      firstDiscoveryTimestamp: NOW,
      lastRediscoveryTimestamp: NOW,
      createdTimestamp: NOW,
      updatedTimestamp: NOW,
    })
    .returning({ id: jobs.id })
    .all();
  const row = rows[0];
  if (row === undefined) throw new Error('insertJob: no row returned');
  return row.id;
}

describe('JobDecisionRepository', () => {
  let directory: string;
  let connection: DatabaseConnection;
  let repo: JobDecisionRepository;
  let jobId: number;
  let otherJobId: number;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'jobhunter-job-decisions-'));
    connection = createDatabaseConnection(join(directory, 'jobhunter.sqlite'));
    runMigrations(connection, { migrationsFolder: join(REPO_ROOT, 'drizzle') });
    repo = new JobDecisionRepository(ctxFrom(connection));
    jobId = insertJob(connection, '4100000001');
    otherJobId = insertJob(connection, '4100000002');
  });

  afterEach(() => {
    connection.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('upsert creates a row with createdAt and updatedAt from the supplied clock', async () => {
    const row = await repo.upsert(jobId, { status: 'saved', seenAt: NOW }, NOW);
    expect(row.jobId).toBe(jobId);
    expect(row.status).toBe('saved');
    expect(row.note).toBeNull();
    expect(row.seenAt).toBe(NOW);
    expect(row.createdAt).toBe(NOW);
    expect(row.updatedAt).toBe(NOW);
  });

  it('upsert only writes the keys present in the patch', async () => {
    await repo.upsert(jobId, { status: 'saved', note: 'call back', seenAt: NOW }, NOW);
    const row = await repo.upsert(jobId, { note: 'call back Tuesday' }, LATER);
    expect(row.status).toBe('saved');
    expect(row.note).toBe('call back Tuesday');
    expect(row.seenAt).toBe(NOW);
    expect(row.createdAt).toBe(NOW);
    expect(row.updatedAt).toBe(LATER);
  });

  it('upsert with status null clears the status and keeps the row', async () => {
    await repo.upsert(jobId, { status: 'hidden', seenAt: NOW }, NOW);
    const row = await repo.upsert(jobId, { status: null }, LATER);
    expect(row.status).toBeNull();
    expect(await repo.findByJobId(jobId)).not.toBeNull();
  });

  it('keeps the first seenAt when a later decision write arrives', async () => {
    await repo.upsert(jobId, { status: 'saved', seenAt: NOW }, NOW);
    const row = await repo.upsert(jobId, { status: 'applied', seenAt: LATER }, LATER);
    expect(row.seenAt).toBe(NOW);
    expect(row.updatedAt).toBe(LATER);
  });

  it('rejects a second decision row for the same job', () => {
    const values = {
      jobId,
      status: 'saved' as const,
      createdAt: NOW,
      updatedAt: NOW,
    };
    connection.db.insert(jobDecisions).values(values).run();
    expect(() => connection.db.insert(jobDecisions).values(values).run()).toThrow();
  });

  it('rejects a decision for a job that does not exist', async () => {
    await expect(repo.upsert(999999, { status: 'saved' }, NOW)).rejects.toThrow();
  });

  it('findByJobIds returns the known rows and [] for an empty input', async () => {
    await repo.upsert(jobId, { status: 'saved' }, NOW);
    const rows = await repo.findByJobIds([jobId, otherJobId]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.jobId).toBe(jobId);
    expect(await repo.findByJobIds([])).toEqual([]);
  });

  it('markSeen inserts once and never moves seenAt or updatedAt afterwards', async () => {
    const first = await repo.markSeen(jobId, NOW);
    const second = await repo.markSeen(jobId, LATER);
    expect(first.seenAt).toBe(NOW);
    expect(second.seenAt).toBe(NOW);
    expect(second.updatedAt).toBe(NOW);
  });

  it('bulkSetStatus writes every id, marks them seen, and returns the count', async () => {
    const updated = await repo.bulkSetStatus([jobId, otherJobId], 'hidden', NOW);
    expect(updated).toBe(2);
    const rows = await repo.findByJobIds([jobId, otherJobId]);
    expect(rows.map((r) => r.status)).toEqual(['hidden', 'hidden']);
    expect(rows.every((r) => r.seenAt === NOW)).toBe(true);
  });

  it('bulkSetStatus keeps the first seenAt on a later run', async () => {
    await repo.bulkSetStatus([jobId], 'hidden', NOW);
    await repo.bulkSetStatus([jobId], 'saved', LATER);
    const row = await repo.findByJobId(jobId);
    expect(row?.status).toBe('saved');
    expect(row?.seenAt).toBe(NOW);
    expect(row?.updatedAt).toBe(LATER);
  });

  it('bulkSetStatus counts distinct jobs', async () => {
    const updated = await repo.bulkSetStatus([jobId, jobId], 'hidden', NOW);
    expect(updated).toBe(1);
  });

  it('bulkSetStatus clears a status with null and keeps the rows', async () => {
    await repo.bulkSetStatus([jobId], 'hidden', NOW);
    const updated = await repo.bulkSetStatus([jobId], null, LATER);
    expect(updated).toBe(1);
    const row = await repo.findByJobId(jobId);
    expect(row?.status).toBeNull();
    expect(row?.seenAt).toBe(NOW);
  });
});
