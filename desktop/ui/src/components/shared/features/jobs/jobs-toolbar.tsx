import { XIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  JOB_LIST_STATES,
  JOB_PROBLEM_STATES,
  JOB_SORT_LABELS,
  JOB_SORTS,
  JOB_STATE_LABELS,
  JOB_TRIAGE_FILTERS,
  JOB_TRIAGE_LABELS,
  isProblemState,
  type JobSort,
  type JobState,
  type JobTriageFilter,
  type ResolvedJobsSearch,
} from './jobs-search-schema';

interface JobsToolbarProps {
  readonly search: ResolvedJobsSearch;
  /** The keyboard shortcut `/` focuses this field. */
  readonly searchInputRef?: RefObject<HTMLInputElement | null>;
  readonly onState: (state: JobState) => void;
  readonly onQuery: (query: string) => void;
  readonly onSort: (sort: JobSort) => void;
  readonly onTriage: (triage: JobTriageFilter | undefined) => void;
  readonly onMinScore: (minScore: number | undefined) => void;
  readonly onClearRun: () => void;
}

/**
 * The list's controls: which jobs are listed, how they are searched, sorted
 * and filtered. Every control writes to the URL.
 */
export function JobsToolbar({
  search,
  searchInputRef,
  onState,
  onQuery,
  onSort,
  onTriage,
  onMinScore,
  onClearRun,
}: JobsToolbarProps) {
  // The search field keeps the raw text while the URL keeps the trimmed
  // value: a controlled field fed by the parsed URL would drop the space
  // the user just typed and move the caret.
  const [draft, setDraft] = useState(search.q ?? '');
  const lastWritten = useRef<string | undefined>(undefined);

  useEffect(() => {
    // Adopt a value that came from the URL (a shared link, the back button,
    // "Clear filters") — never overwrite what the user is typing.
    if (search.q === lastWritten.current) return;
    setDraft(search.q ?? '');
    lastWritten.current = search.q;
  }, [search.q]);

  const handleQuery = (value: string) => {
    setDraft(value);
    const trimmed = value.trim();
    lastWritten.current = trimmed.length === 0 ? undefined : trimmed;
    onQuery(trimmed);
  };

  return (
    <div className="flex flex-col gap-3">
      <Tabs
        value={isProblemState(search.state) ? 'problems' : 'jobs'}
        onValueChange={(value: string) => {
          onState(value === 'problems' ? 'partial' : 'accepted');
        }}
      >
        <TabsList variant="line">
          <TabsTrigger value="jobs">Jobs</TabsTrigger>
          <TabsTrigger value="problems">Problems</TabsTrigger>
        </TabsList>
        <TabsContent value="jobs">
          <div
            className="flex flex-wrap items-center gap-2 pt-3"
            role="group"
            aria-label="Job state"
          >
            {JOB_LIST_STATES.map((state) => (
              <Button
                key={state}
                type="button"
                size="sm"
                variant={search.state === state ? 'default' : 'outline'}
                aria-pressed={search.state === state}
                onClick={() => onState(state)}
              >
                {JOB_STATE_LABELS[state]}
              </Button>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="problems">
          <div
            className="flex flex-wrap items-center gap-2 pt-3"
            role="group"
            aria-label="Problem state"
          >
            {JOB_PROBLEM_STATES.map((state) => (
              <Button
                key={state}
                type="button"
                size="sm"
                variant={search.state === state ? 'default' : 'outline'}
                aria-pressed={search.state === state}
                onClick={() => onState(state)}
              >
                {JOB_STATE_LABELS[state]}
              </Button>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          ref={searchInputRef}
          name="job-search"
          autoComplete="off"
          value={draft}
          placeholder="Search title, company, location…"
          aria-label="Search jobs"
          className="max-w-xs"
          onChange={(event) => handleQuery(event.target.value)}
        />

        <Select
          value={search.triage ?? null}
          onValueChange={(next: string | null) =>
            onTriage(next === null ? undefined : (next as JobTriageFilter))
          }
        >
          <SelectTrigger className="w-44" aria-label="Triage filter">
            <SelectValue placeholder="Every triage state" />
          </SelectTrigger>
          <SelectContent>
            {JOB_TRIAGE_FILTERS.map((triage) => (
              <SelectItem key={triage} value={triage}>
                {JOB_TRIAGE_LABELS[triage]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={search.sort}
          onValueChange={(next: string | null) => {
            if (next !== null) onSort(next as JobSort);
          }}
        >
          <SelectTrigger className="w-44" aria-label="Sort">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {JOB_SORTS.map((sort) => (
              <SelectItem key={sort} value={sort}>
                {JOB_SORT_LABELS[sort]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {search.state === 'scored' && (
          <Input
            name="job-min-score"
            type="number"
            min={0}
            max={100}
            inputMode="numeric"
            value={search.minScore ?? ''}
            placeholder="Min score"
            aria-label="Minimum score"
            className="w-28"
            onChange={(event) => {
              const value = event.target.value;
              onMinScore(value === '' ? undefined : Number(value));
            }}
          />
        )}

        {search.run !== undefined && (
          <Badge variant="outline" className="gap-1 text-[11px]">
            Run {search.run}
            <button
              type="button"
              aria-label="Clear the run filter"
              className="rounded-sm hover:bg-muted"
              onClick={onClearRun}
            >
              <XIcon className="size-3" aria-hidden />
            </button>
          </Badge>
        )}
      </div>
    </div>
  );
}
