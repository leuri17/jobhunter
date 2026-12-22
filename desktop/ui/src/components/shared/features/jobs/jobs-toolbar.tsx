import { useEffect, useState, type RefObject } from 'react';
import { XIcon } from 'lucide-react';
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
  JOB_SORTS,
  JOB_STATE_LABELS,
  JOB_TRIAGE_FILTERS,
  JOBS_TAB_STATES,
  PROBLEMS_TAB_STATES,
  tabForState,
  type JobSort,
  type JobState,
  type JobTriageFilter,
  type JobsSearch,
  type JobsSearchPatch,
  type JobsTab,
} from './jobs-search-schema';

const ANY_TRIAGE = 'any';

const SORT_LABELS: Readonly<Record<JobSort, string>> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  score: 'Highest score',
  company: 'Company',
};

const TRIAGE_LABELS: Readonly<Record<JobTriageFilter, string>> = {
  saved: 'Saved',
  applied: 'Applied',
  hidden: 'Hidden',
  new: 'New',
};

export interface NavigateOptions {
  readonly replace?: boolean;
}

export interface JobsToolbarProps {
  readonly search: JobsSearch;
  readonly onNavigate: (patch: JobsSearchPatch, options?: NavigateOptions) => void;
  readonly searchInputRef: RefObject<HTMLInputElement | null>;
  /** Escape in the search box returns focus to the list. */
  readonly onSearchEscape?: () => void;
}

function StateChips({
  states,
  active,
  label,
  onSelect,
}: {
  readonly states: readonly JobState[];
  readonly active: JobState;
  readonly label: string;
  readonly onSelect: (state: JobState) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {states.map((state) => (
        <Button
          key={state}
          variant={state === active ? 'secondary' : 'ghost'}
          size="sm"
          aria-pressed={state === active}
          onClick={() => onSelect(state)}
        >
          {JOB_STATE_LABELS[state]}
        </Button>
      ))}
    </div>
  );
}

export function JobsToolbar({
  search,
  onNavigate,
  searchInputRef,
  onSearchEscape,
}: JobsToolbarProps) {
  // The box keeps what the user typed — a trailing space must survive — while
  // the URL only ever carries the trimmed value.
  const [rawQuery, setRawQuery] = useState(search.q ?? '');
  const urlQuery = search.q ?? '';

  useEffect(() => {
    setRawQuery((current) => (current.trim() === urlQuery ? current : urlQuery));
  }, [urlQuery]);

  const tab = tabForState(search.state);

  function selectState(state: JobState): void {
    onNavigate({ state, page: 1 });
  }

  function selectTab(value: string): void {
    const next = value as JobsTab;
    if (next === tab) return;
    selectState(next === 'problems' ? 'partial' : 'accepted');
  }

  return (
    <div className="flex flex-col gap-3">
      <Tabs value={tab} onValueChange={selectTab}>
        <TabsList variant="line">
          <TabsTrigger value="jobs">Jobs</TabsTrigger>
          <TabsTrigger value="problems">Problems</TabsTrigger>
        </TabsList>
        <TabsContent value="jobs">
          {tab === 'jobs' && (
            <StateChips
              states={JOBS_TAB_STATES}
              active={search.state}
              label="Job state"
              onSelect={selectState}
            />
          )}
        </TabsContent>
        <TabsContent value="problems">
          {tab === 'problems' && (
            <StateChips
              states={PROBLEMS_TAB_STATES}
              active={search.state}
              label="Problem state"
              onSelect={selectState}
            />
          )}
        </TabsContent>
      </Tabs>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          ref={searchInputRef}
          type="search"
          name="q"
          autoComplete="off"
          aria-label="Search jobs"
          placeholder="Search title, company, location…"
          className="w-64"
          value={rawQuery}
          onChange={(event) => {
            const raw = event.target.value;
            setRawQuery(raw);
            const trimmed = raw.trim();
            onNavigate(
              { q: trimmed.length === 0 ? undefined : trimmed, page: 1 },
              { replace: true },
            );
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            setRawQuery('');
            onNavigate({ q: undefined, page: 1 }, { replace: true });
            onSearchEscape?.();
          }}
        />

        <Select
          value={search.triage ?? ANY_TRIAGE}
          onValueChange={(value) =>
            onNavigate({
              triage: value === ANY_TRIAGE ? undefined : (value as JobTriageFilter),
              page: 1,
            })
          }
        >
          <SelectTrigger aria-label="Triage filter" size="sm">
            <SelectValue>
              {search.triage === undefined ? 'All triage states' : TRIAGE_LABELS[search.triage]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY_TRIAGE}>All triage states</SelectItem>
            {JOB_TRIAGE_FILTERS.map((triage) => (
              <SelectItem key={triage} value={triage}>
                {TRIAGE_LABELS[triage]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={search.sort}
          onValueChange={(value) => onNavigate({ sort: value as JobSort, page: 1 })}
        >
          <SelectTrigger aria-label="Sort" size="sm">
            <SelectValue>{SORT_LABELS[search.sort]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {JOB_SORTS.map((sort) => (
              <SelectItem key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {search.state === 'scored' && (
          <Input
            type="number"
            name="minScore"
            autoComplete="off"
            aria-label="Minimum score"
            placeholder="Minimum score, e.g. 70…"
            className="w-36"
            min={0}
            max={100}
            value={search.minScore ?? ''}
            onChange={(event) => {
              const raw = event.target.value;
              const parsed = raw === '' ? Number.NaN : Number(raw);
              onNavigate(
                { minScore: Number.isFinite(parsed) ? parsed : undefined, page: 1 },
                { replace: true },
              );
            }}
          />
        )}

        {search.run !== undefined && (
          <Button
            variant="outline"
            size="sm"
            aria-label={`Remove ${search.run}`}
            onClick={() => onNavigate({ run: undefined, page: 1 })}
          >
            {search.run}
            <XIcon className="size-3" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
