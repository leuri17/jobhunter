import { ScoreBadge, ScoreMeter } from '@/components/shared/ui/score-badge';
import type { GetJobResponse } from '@/lib/types';

export interface JobScoreSectionProps {
  readonly score: GetJobResponse['currentScore'];
}

function LabelledList({
  label,
  items,
}: {
  readonly label: string;
  readonly items: readonly string[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">{label}</h3>
      <ul aria-label={label} className="list-disc pl-5 text-sm text-muted-foreground">
        {items.map((item, index) => (
          <li key={`${item}-${index}`}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** A current, successful score exists — the only case the section renders for. */
export function hasCurrentScore(score: GetJobResponse['currentScore']): boolean {
  return score.success && score.overallScore !== null;
}

/**
 * The score layer. It exists only when a current score does: a missing score is
 * a normal state, so the section is absent rather than empty.
 */
export function JobScoreSection({ score }: JobScoreSectionProps) {
  const overallScore = score.overallScore;
  if (!score.success || overallScore === null) return null;

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Score</h2>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <ScoreBadge value={overallScore} display={score.displayScore ?? String(overallScore)} />
        {score.recommendationSummary !== null && (
          <p className="text-sm">{score.recommendationSummary}</p>
        )}
        {score.inferredSeniority !== null && (
          <p className="text-sm text-muted-foreground">
            Inferred seniority: <span className="text-foreground">{score.inferredSeniority}</span>
          </p>
        )}
      </div>

      {score.categoryScores.length > 0 && (
        <div className="flex flex-col gap-4">
          {score.categoryScores.map((category, index) => (
            <div key={`${category.category}-${index}`} data-testid="score-meter">
              <ScoreMeter
                label={category.category}
                score={category.score}
                explanation={category.explanation}
              />
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3">
        <LabelledList label="Matches" items={score.matches} />
        <LabelledList label="Gaps" items={score.gaps} />
        <LabelledList label="Concerns" items={score.concerns} />
      </div>
    </section>
  );
}
