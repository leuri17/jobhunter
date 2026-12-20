import { eq, inArray } from 'drizzle-orm';

import { jobDecisions } from '../schema.js';
import type { DrizzleTransaction } from '../transactions.js';
import type { RepositoryContext } from './types.js';

export type TriageStatus = 'saved' | 'applied' | 'hidden';

export interface JobDecisionRow {
  readonly id: number;
  readonly jobId: number;
  readonly status: TriageStatus | null;
  readonly note: string | null;
  readonly seenAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface JobDecisionPatch {
  readonly status?: TriageStatus | null;
  readonly note?: string | null;
  readonly seenAt?: string;
}

function rowFromRecord(record: typeof jobDecisions.$inferSelect): JobDecisionRow {
  return {
    id: record.id,
    jobId: record.jobId,
    status: record.status,
    note: record.note,
    seenAt: record.seenAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function upsertInTx(
  tx: DrizzleTransaction,
  jobId: number,
  patch: JobDecisionPatch,
  now: string,
): JobDecisionRow {
  const existing = tx.select().from(jobDecisions).where(eq(jobDecisions.jobId, jobId)).all()[0];
  if (existing === undefined) {
    const inserted = tx
      .insert(jobDecisions)
      .values({
        jobId,
        status: patch.status ?? null,
        note: patch.note ?? null,
        seenAt: patch.seenAt ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .all()[0];
    if (inserted === undefined) throw new Error('jobDecisions.upsert: insert returned no rows');
    return rowFromRecord(inserted);
  }
  const update: Record<string, unknown> = { updatedAt: now };
  if (patch.status !== undefined) update['status'] = patch.status;
  if (patch.note !== undefined) update['note'] = patch.note;
  // `seenAt` is first-seen: a later write never moves it.
  if (patch.seenAt !== undefined && existing.seenAt === null) update['seenAt'] = patch.seenAt;
  const updated = tx
    .update(jobDecisions)
    .set(update)
    .where(eq(jobDecisions.id, existing.id))
    .returning()
    .all()[0];
  if (updated === undefined) throw new Error('jobDecisions.upsert: update returned no rows');
  return rowFromRecord(updated);
}

export class JobDecisionRepository {
  constructor(private readonly ctx: RepositoryContext) {}

  async findByJobId(jobId: number): Promise<JobDecisionRow | null> {
    const row = this.ctx.db
      .select()
      .from(jobDecisions)
      .where(eq(jobDecisions.jobId, jobId))
      .all()[0];
    return row === undefined ? null : rowFromRecord(row);
  }

  async findByJobIds(jobIds: readonly number[]): Promise<readonly JobDecisionRow[]> {
    if (jobIds.length === 0) return [];
    const rows = this.ctx.db
      .select()
      .from(jobDecisions)
      .where(inArray(jobDecisions.jobId, [...jobIds]))
      .all();
    return rows.map(rowFromRecord);
  }

  async upsert(jobId: number, patch: JobDecisionPatch, now: string): Promise<JobDecisionRow> {
    return this.ctx.db.transaction((tx) => upsertInTx(tx, jobId, patch, now));
  }

  async markSeen(jobId: number, now: string): Promise<JobDecisionRow> {
    return this.ctx.db.transaction((tx) => {
      const existing = tx.select().from(jobDecisions).where(eq(jobDecisions.jobId, jobId)).all()[0];
      if (existing !== undefined && existing.seenAt !== null) return rowFromRecord(existing);
      return upsertInTx(tx, jobId, { seenAt: now }, now);
    });
  }

  async bulkSetStatus(
    jobIds: readonly number[],
    status: TriageStatus | null,
    now: string,
  ): Promise<number> {
    const ids = [...new Set(jobIds)];
    return this.ctx.db.transaction((tx) => {
      for (const jobId of ids) {
        upsertInTx(tx, jobId, { status, seenAt: now }, now);
      }
      return ids.length;
    });
  }
}
