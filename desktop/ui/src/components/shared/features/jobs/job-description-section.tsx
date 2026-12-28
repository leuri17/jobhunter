import { useMemo, useState } from 'react';
import { ExternalLinkIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { openExternal } from '@/lib/open-external';
import { splitDescriptionBlocks } from './description-block';

export interface JobDescriptionSectionProps {
  readonly text: string | null;
  /** The way out when nothing was extracted — the job can still be read on LinkedIn. */
  readonly linkedinUrl: string;
}

/**
 * The stored description, rendered as text nodes only.
 *
 * `normalizeText` already stripped the HTML and collapsed the whitespace, so
 * the stored value is one long line. The split view puts the breaks back —
 * bullets, common posting headings, sentence grouping — and the `Plain text`
 * toggle shows the unsplit string, which is what proves nothing was invented.
 */
export function JobDescriptionSection({ text, linkedinUrl }: JobDescriptionSectionProps) {
  const [plain, setPlain] = useState(false);
  const blocks = useMemo(() => (text === null ? [] : splitDescriptionBlocks(text)), [text]);

  if (text === null || text.trim() === '') {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Description</h2>
        <p className="text-sm text-muted-foreground">No description was extracted for this job.</p>
        <div>
          <Button
            onClick={() => {
              void openExternal(linkedinUrl).catch(() => {
                toast.add({ type: 'error', title: "Couldn't open the job on LinkedIn." });
              });
            }}
          >
            <ExternalLinkIcon data-icon="inline-start" aria-hidden />
            Open on LinkedIn
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Description</h2>
        <Button variant="ghost" size="sm" onClick={() => setPlain((current) => !current)}>
          {plain ? 'Split into sections' : 'Plain text'}
        </Button>
      </div>

      {plain ? (
        <p
          data-slot="description-plain"
          className="max-w-prose text-sm leading-relaxed whitespace-pre-wrap"
        >
          {text}
        </p>
      ) : (
        <div
          data-slot="description-body"
          className="flex max-w-prose flex-col gap-3 text-sm leading-relaxed"
        >
          {blocks.map((block, index) => {
            if (block.kind === 'heading') {
              return (
                <p key={index} className="font-medium">
                  {block.text}
                </p>
              );
            }
            if (block.kind === 'bullets') {
              return (
                <ul key={index} className="list-disc pl-5">
                  {block.items.map((item, itemIndex) => (
                    <li key={itemIndex}>{item.text.trim()}</li>
                  ))}
                </ul>
              );
            }
            return <p key={index}>{block.text}</p>;
          })}
        </div>
      )}
    </section>
  );
}
