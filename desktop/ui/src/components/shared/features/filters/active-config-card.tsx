import { Badge } from '@/components/ui/badge';
import {
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import type { FilterConfigSnapshot } from '@/lib/types';
import { shortHash, summarizeConfig } from './filter-summary';

export interface ActiveConfigCardProps {
  readonly filter: FilterConfigSnapshot;
  /** True while the editor holds changes that are not saved yet. */
  readonly dirty: boolean;
}

export function ActiveConfigCard({ filter, dirty }: ActiveConfigCardProps) {
  return (
    <>
      <CardHeader>
        <CardTitle>Active configuration</CardTitle>
        <CardDescription>The rules the pipeline applies to every discovered job.</CardDescription>
        <CardAction>
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="border-emerald-500/30 bg-emerald-500/10 font-mono text-[11px] tracking-wide text-emerald-400"
            >
              ACTIVE · ver_{filter.id}
            </Badge>
            {dirty && (
              <Badge
                variant="outline"
                className="border-amber-500/30 bg-amber-500/10 font-mono text-[11px] tracking-wide text-amber-400"
              >
                UNSAVED DRAFT
              </Badge>
            )}
          </div>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-3 divide-x divide-border rounded-lg border bg-card/50 p-3.5">
          <div className="px-4 first:pl-0">
            <p className="text-[11px] font-medium tracking-wider uppercase text-muted-foreground">
              Version
            </p>
            <p className="text-sm font-medium">ver_{filter.id}</p>
          </div>
          <div className="px-4">
            <p className="text-[11px] font-medium tracking-wider uppercase text-muted-foreground">
              Created
            </p>
            <p className="text-xs">{new Date(filter.createdAt).toLocaleString()}</p>
          </div>
          <div className="px-4 last:pr-0">
            <p className="text-[11px] font-medium tracking-wider uppercase text-muted-foreground">
              Fingerprint
            </p>
            <p className="font-mono text-xs" title={filter.contentHash}>
              {shortHash(filter.contentHash)}
            </p>
          </div>
        </div>
        <dl className="flex flex-col gap-1.5">
          {summarizeConfig(filter.config).map((line) => (
            <div key={line.label} className="flex items-baseline gap-3 text-xs">
              <dt className="w-40 shrink-0 text-muted-foreground">{line.label}</dt>
              <dd>{line.text}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </>
  );
}
