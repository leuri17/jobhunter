import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { z } from 'zod';

import { aiProviderRequestMetadata } from '../schema.js';
import { jsonColumn } from './codecs.js';
import type { RepositoryContext } from './types.js';

const unknownJson = jsonColumn<unknown>(z.unknown());

type AiProviderOperationType = 'profile_extraction' | 'job_scoring';
type AiProviderEntityRefType = 'profile_version' | 'score_result';

interface AiProviderRequestMetadataRow {
  readonly id: number;
  readonly operationType: AiProviderOperationType;
  readonly relatedEntityType: AiProviderEntityRefType | null;
  readonly relatedEntityId: number | null;
  readonly inputHashes: readonly unknown[];
  readonly promptVersion: string;
  readonly structuredOutputSchemaVersion: number;
  readonly model: string;
  readonly reasoningEffort: string;
  readonly configJson: unknown;
  readonly tokenUsage: unknown | null;
  readonly validatedOutput: unknown | null;
  readonly attemptCount: number;
  readonly startTimestamp: string;
  readonly endTimestamp: string | null;
  readonly success: boolean;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

interface AiProviderRequestMetadataInsert {
  readonly operationType: AiProviderOperationType;
  readonly relatedEntityType?: AiProviderEntityRefType | null;
  readonly relatedEntityId?: number | null;
  readonly inputHashes: readonly unknown[];
  readonly promptVersion: string;
  readonly structuredOutputSchemaVersion: number;
  readonly model: string;
  readonly reasoningEffort: string;
  readonly configJson: unknown;
  readonly tokenUsage?: unknown | null;
  readonly validatedOutput?: unknown | null;
  readonly attemptCount: number;
  readonly startTimestamp: string;
  readonly endTimestamp?: string | null;
  readonly success: boolean;
  readonly errorCode?: string | null;
  readonly errorMessage?: string | null;
}

function rowFromRecord(
  record: typeof aiProviderRequestMetadata.$inferSelect,
): AiProviderRequestMetadataRow {
  return {
    id: record.id,
    operationType: record.operationType,
    relatedEntityType: record.relatedEntityType,
    relatedEntityId: record.relatedEntityId,
    inputHashes: unknownJson.decodeRequired(record.inputHashesJson) as readonly unknown[],
    promptVersion: record.promptVersion,
    structuredOutputSchemaVersion: record.structuredOutputSchemaVersion,
    model: record.model,
    reasoningEffort: record.reasoningEffort,
    configJson: unknownJson.decodeRequired(record.configJson),
    tokenUsage: unknownJson.decode(record.tokenUsageJson),
    validatedOutput: unknownJson.decode(record.validatedOutputJson),
    attemptCount: record.attemptCount,
    startTimestamp: record.startTimestamp,
    endTimestamp: record.endTimestamp,
    success: record.success,
    errorCode: record.errorCode,
    errorMessage: record.errorMessage,
  };
}

export class AiProviderRequestMetadataRepository {
  constructor(private readonly ctx: RepositoryContext) {}

  async insert(input: AiProviderRequestMetadataInsert): Promise<number> {
    const result = this.ctx.db
      .insert(aiProviderRequestMetadata)
      .values({
        operationType: input.operationType,
        relatedEntityType: input.relatedEntityType ?? null,
        relatedEntityId: input.relatedEntityId ?? null,
        inputHashesJson: unknownJson.encode(input.inputHashes),
        promptVersion: input.promptVersion,
        structuredOutputSchemaVersion: input.structuredOutputSchemaVersion,
        model: input.model,
        reasoningEffort: input.reasoningEffort,
        configJson: unknownJson.encode(input.configJson),
        tokenUsageJson:
          input.tokenUsage === undefined || input.tokenUsage === null
            ? null
            : unknownJson.encode(input.tokenUsage),
        validatedOutputJson:
          input.validatedOutput === undefined || input.validatedOutput === null
            ? null
            : unknownJson.encode(input.validatedOutput),
        attemptCount: input.attemptCount,
        startTimestamp: input.startTimestamp,
        endTimestamp: input.endTimestamp ?? null,
        success: input.success,
        errorCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ?? null,
      })
      .returning({ id: aiProviderRequestMetadata.id })
      .all();
    const row = result[0];
    if (row === undefined) throw new Error('insert returned no rows');
    return row.id;
  }

  async findById(id: number): Promise<AiProviderRequestMetadataRow | null> {
    const rows = this.ctx.db
      .select()
      .from(aiProviderRequestMetadata)
      .where(eq(aiProviderRequestMetadata.id, id))
      .all();
    const row = rows[0];
    return row === undefined ? null : rowFromRecord(row);
  }

  async listByOperation(
    operationType: AiProviderOperationType,
    opts?: { sinceTimestamp?: string; limit?: number },
  ): Promise<readonly AiProviderRequestMetadataRow[]> {
    const base = this.ctx.db.select().from(aiProviderRequestMetadata);
    const filtered =
      opts?.sinceTimestamp === undefined
        ? base.where(eq(aiProviderRequestMetadata.operationType, operationType))
        : base.where(
            and(
              eq(aiProviderRequestMetadata.operationType, operationType),
              gte(aiProviderRequestMetadata.startTimestamp, opts.sinceTimestamp),
            ),
          );
    const ordered = filtered.orderBy(desc(aiProviderRequestMetadata.startTimestamp));
    const limited = opts?.limit === undefined ? ordered : ordered.limit(opts.limit);
    const rows = limited.all();
    return rows.map(rowFromRecord);
  }

  async listByRelatedEntity(
    entityType: AiProviderEntityRefType,
    entityId: number,
  ): Promise<readonly AiProviderRequestMetadataRow[]> {
    const rows = this.ctx.db
      .select()
      .from(aiProviderRequestMetadata)
      .where(
        and(
          eq(aiProviderRequestMetadata.relatedEntityType, entityType),
          eq(aiProviderRequestMetadata.relatedEntityId, entityId),
        ),
      )
      .orderBy(desc(aiProviderRequestMetadata.startTimestamp))
      .all();
    return rows.map(rowFromRecord);
  }

  /**
   * Batch lookup: every metadata row for the supplied entity ids, newest
   * `startTimestamp` first. Returns an empty array without a DB round-trip
   * when `entityIds` is empty (Drizzle's `inArray` rejects empty inputs), and
   * never matches a row whose `relatedEntityId` is `null`.
   */
  async listByRelatedEntities(
    entityType: AiProviderEntityRefType,
    entityIds: readonly number[],
  ): Promise<readonly AiProviderRequestMetadataRow[]> {
    if (entityIds.length === 0) return [];
    const rows = this.ctx.db
      .select()
      .from(aiProviderRequestMetadata)
      .where(
        and(
          eq(aiProviderRequestMetadata.relatedEntityType, entityType),
          inArray(aiProviderRequestMetadata.relatedEntityId, [...entityIds]),
        ),
      )
      .orderBy(desc(aiProviderRequestMetadata.startTimestamp))
      .all();
    return rows.map(rowFromRecord);
  }
}
