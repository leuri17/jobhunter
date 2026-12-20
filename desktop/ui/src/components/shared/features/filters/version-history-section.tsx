import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { FilterConfigVersionEntry } from '@/lib/types';
import { shortHash, summarizeConfig } from './filter-summary';

export interface VersionHistorySectionProps {
  readonly versions: readonly FilterConfigVersionEntry[];
  /** True while the editor holds unsaved edits that loading would discard. */
  readonly draftDirty: boolean;
  readonly onLoad: (version: FilterConfigVersionEntry) => void;
}

export function VersionHistorySection({
  versions,
  draftDirty,
  onLoad,
}: VersionHistorySectionProps) {
  const [pending, setPending] = useState<FilterConfigVersionEntry | null>(null);

  function requestLoad(version: FilterConfigVersionEntry): void {
    if (draftDirty) {
      setPending(version);
      return;
    }
    onLoad(version);
  }

  return (
    <>
      <CardHeader>
        <CardTitle>Version history</CardTitle>
        <CardDescription>
          Every filter version, newest first. Saving activates a new version and invalidates the
          filter results of the previous one.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {versions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No filter versions yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Version</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Summary</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {versions.map((version) => (
                <TableRow key={version.id} className={version.active ? 'bg-emerald-500/5' : ''}>
                  <TableCell className="font-mono text-xs" title={version.contentHash}>
                    ver_{version.id}
                    <span className="block text-[11px] text-muted-foreground">
                      {shortHash(version.contentHash)}
                    </span>
                  </TableCell>
                  <TableCell>
                    {version.active && (
                      <span className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                        <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
                        Active
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(version.createdAt).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {version.config === null ? (
                      '—'
                    ) : (
                      <ul className="flex flex-col gap-0.5">
                        {summarizeConfig(version.config).map((line) => (
                          <li key={line.label}>{line.text}</li>
                        ))}
                      </ul>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={version.invalid}
                      onClick={() => requestLoad(version)}
                    >
                      Load into editor
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Replace your unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {`Loading ver_${pending?.id ?? ''} discards the edits you haven't saved.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pending !== null) onLoad(pending);
                setPending(null);
              }}
            >
              Load version
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
