import { z } from 'zod';

export const TriageStatusSchema = z.enum(['saved', 'applied', 'hidden']);
export type TriageStatus = z.infer<typeof TriageStatusSchema>;

export const MAX_NOTE_LENGTH = 2000;
export const MAX_BULK_JOB_IDS = 200;

export const SetJobDecisionInputSchema = z
  .object({
    status: TriageStatusSchema.nullable().optional(),
    note: z.string().max(MAX_NOTE_LENGTH).nullable().optional(),
  })
  .strict()
  .refine((value) => value.status !== undefined || value.note !== undefined, {
    message: 'Provide a status or a note.',
  });

export const BulkJobDecisionsInputSchema = z
  .object({
    jobIds: z.array(z.number().int().positive()).min(1).max(MAX_BULK_JOB_IDS),
    status: TriageStatusSchema.nullable(),
  })
  .strict();
