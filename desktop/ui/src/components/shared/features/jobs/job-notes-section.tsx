import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatRelativeAge } from './relative-age';

/** The API rejects a longer note; the textarea caps at the same length. */
const MAX_NOTE_LENGTH = 2000;

export interface JobNotesSectionProps {
  readonly note: string | null;
  readonly updatedAt: string | null;
  readonly pending: boolean;
  readonly onSave: (note: string | null) => void;
}

/**
 * The job's free-text note. Notes are never autosaved: the pair of buttons is
 * disabled until the text actually differs from what is stored, so a stray
 * keystroke cannot write.
 */
export function JobNotesSection({ note, updatedAt, pending, onSave }: JobNotesSectionProps) {
  const stored = note ?? '';
  const [draft, setDraft] = useState(stored);

  useEffect(() => {
    setDraft(stored);
  }, [stored]);

  const dirty = draft !== stored;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Notes</h2>
      <Textarea
        aria-label="Notes"
        maxLength={MAX_NOTE_LENGTH}
        rows={5}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="e.g. Who to call, and what to ask…"
      />
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          disabled={!dirty || pending}
          onClick={() => onSave(draft.trim() === '' ? null : draft.trim())}
        >
          Save note
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!dirty || pending}
          onClick={() => setDraft(stored)}
        >
          Discard
        </Button>
        {note !== null && updatedAt !== null && (
          <p className="text-xs text-muted-foreground">{`Saved ${formatRelativeAge(updatedAt)}`}</p>
        )}
      </div>
    </section>
  );
}
