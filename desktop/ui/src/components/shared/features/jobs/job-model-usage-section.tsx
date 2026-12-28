import type { GetJobHistoryResponse, GetJobResponse } from '@/lib/types';
import { CollapsibleSection } from './collapsible-section';

export interface JobModelUsageSectionProps {
  readonly score: GetJobResponse['currentScore'];
  readonly history: GetJobHistoryResponse | undefined;
}

function Field({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{value}</dd>
    </div>
  );
}

/**
 * What the current score cost: the model and reasoning effort it ran with, the
 * prompt and rubric versions, and the token usage recorded for that request.
 * The usage lives on the AI-request metadata, so it arrives with the history.
 */
export function JobModelUsageSection({ score, history }: JobModelUsageSectionProps) {
  if (!score.success || score.overallScore === null) return null;

  const active = history?.scoreResults.find((row) => row.active);
  const usage = active?.usage ?? null;

  return (
    <CollapsibleSection title="Model & usage">
      <div className="flex flex-col gap-3 pt-3">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Model" value={score.model ?? 'Not recorded'} />
          <Field label="Reasoning effort" value={score.reasoningEffort ?? 'Not recorded'} />
          <Field label="Prompt version" value={score.promptVersion ?? 'Not recorded'} />
          <Field label="Rubric version" value={score.rubricVersion ?? 'Not recorded'} />
        </dl>

        {usage === null ? (
          <p className="text-sm text-muted-foreground">Usage was not recorded</p>
        ) : (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Prompt tokens" value={usage.promptTokens.toLocaleString('en-US')} />
            <Field
              label="Completion tokens"
              value={usage.completionTokens.toLocaleString('en-US')}
            />
          </dl>
        )}
      </div>
    </CollapsibleSection>
  );
}
