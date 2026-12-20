import { useId, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** The filter input only appears once a list is long enough to need it. */
const FILTER_THRESHOLD = 8;

export interface KeywordChipEditorProps {
  /** List name, used for the accessible labels and the announcements. */
  readonly label: string;
  readonly values: readonly string[];
  readonly onChange: (next: string[]) => void;
  readonly addPlaceholder: string;
  /** Id for the add input, so a visible label outside the editor can point at it. */
  readonly inputId?: string;
  readonly disabled?: boolean;
}

/**
 * Chip editor for one keyword list.
 *
 * Commit rules: Enter (or blur, or the Add button) commits the typed text
 * as one entry; a paste containing newlines or semicolons splits into one
 * entry per part. Commas never split, so names like "Acme, Inc." survive.
 * Entries are trimmed, and a case-insensitive duplicate is refused with an
 * announcement instead of being added or silently merged.
 *
 * Long lists get a filter input. Adding always clears it, so an entry can
 * never be added while hidden by the filter (issues #266 / #384).
 */
export function KeywordChipEditor({
  label,
  values,
  onChange,
  addPlaceholder,
  inputId,
  disabled = false,
}: KeywordChipEditorProps) {
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  // The tick alternates a trailing non-breaking space so a repeated message
  // still changes the DOM text and screen readers announce it again.
  const [announcement, setAnnouncement] = useState({ text: '', tick: false });
  const skipNextBlur = useRef(false);
  const listId = useId();
  const filterId = useId();

  const announce = (text: string): void =>
    setAnnouncement((previous) => ({ text, tick: !previous.tick }));

  const query = filter.trim().toLowerCase();
  const filtering = query !== '';
  const visible = filtering
    ? values.filter((value) => value.toLowerCase().includes(query))
    : values;

  function commitCandidates(candidates: readonly string[]): void {
    const next = [...values];
    const messages: string[] = [];

    for (const raw of candidates) {
      const value = raw.trim();
      if (value === '') continue;
      const existing = next.find((entry) => entry.toLowerCase() === value.toLowerCase());
      if (existing !== undefined) {
        messages.push(`'${value}' is already in the list as '${existing}'`);
        continue;
      }
      next.push(value);
      messages.push(`Added ${value}`);
    }

    if (next.length === values.length) {
      if (messages.length > 0) announce(messages.join('. '));
      return;
    }

    const cleared = filter !== '';
    setFilter('');
    announce(`${messages.join('. ')}${cleared ? '. Filter cleared.' : ''}`);
    onChange(next);
  }

  function commitDraft(): void {
    const value = draft;
    setDraft('');
    commitCandidates([value]);
  }

  function remove(value: string): void {
    onChange(values.filter((entry) => entry !== value));
    announce(`Removed ${value}`);
  }

  return (
    <div className="flex flex-col gap-2">
      {values.length >= FILTER_THRESHOLD && (
        <div>
          <Label htmlFor={filterId} className="sr-only">
            Filter {label}
          </Label>
          <Input
            id={filterId}
            value={filter}
            placeholder={`Filter ${label.toLowerCase()}…`}
            aria-controls={listId}
            autoComplete="off"
            disabled={disabled}
            onChange={(event) => setFilter(event.target.value)}
          />
        </div>
      )}

      {values.length === 0 ? (
        <p className="text-sm text-muted-foreground">No entries — this rule is off.</p>
      ) : (
        <>
          <ul id={listId} aria-label={label} className="flex flex-wrap gap-1.5">
            {visible.map((value) => (
              <li key={value}>
                <Badge
                  variant="outline"
                  className="h-auto max-w-full items-start whitespace-normal wrap-anywhere px-2.5 py-px text-xs"
                >
                  {value}
                  <button
                    type="button"
                    aria-label={`Remove ${value}`}
                    disabled={disabled}
                    className="ml-1.5 shrink-0 rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    onClick={() => remove(value)}
                  >
                    ✕
                  </button>
                </Badge>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {filtering
              ? `${visible.length} of ${values.length} entries`
              : `${values.length} ${values.length === 1 ? 'entry' : 'entries'}`}
          </p>
        </>
      )}

      <div className="flex items-center gap-2">
        <Input
          id={inputId}
          className="flex-1"
          value={draft}
          placeholder={addPlaceholder}
          autoComplete="off"
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commitDraft();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              skipNextBlur.current = true;
              setDraft('');
              event.currentTarget.blur();
            }
          }}
          onBlur={() => {
            if (skipNextBlur.current) {
              skipNextBlur.current = false;
              return;
            }
            commitDraft();
          }}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text');
            if (!/[\n;]/.test(text)) return;
            event.preventDefault();
            setDraft('');
            commitCandidates(text.split(/[\n;]+/));
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={commitDraft}>
          Add
        </Button>
      </div>

      <span role="status" className="sr-only">
        {announcement.text}
        {announcement.tick ? '\u00A0' : ''}
      </span>
    </div>
  );
}
