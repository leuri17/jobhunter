import type { ReactNode } from 'react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';

/** Skeleton rows at the row height, inside the same table shell so nothing jumps. */
export function ListSkeleton({ rows }: { readonly rows: number }) {
  return (
    <Table>
      <TableBody>
        {Array.from({ length: rows }, (_, index) => (
          <TableRow key={index} data-testid="list-skeleton-row">
            <TableCell className="py-2.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-3 w-1/3" />
            </TableCell>
            <TableCell className="w-[180px] py-2.5">
              <Skeleton className="h-5 w-20" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

interface EmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly actions?: ReactNode;
}

export function EmptyState({ title, description, actions }: EmptyStateProps) {
  return (
    <div className="py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      {actions !== undefined && <div className="mt-4 flex justify-center gap-2">{actions}</div>}
    </div>
  );
}

interface ListErrorStateProps {
  readonly title: string;
  readonly description: string;
  readonly onRetry: () => void;
}

/** Ambient load failure: a banner with a retry, never a dialog. */
export function ListErrorState({ title, description, onRetry }: ListErrorStateProps) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
      <AlertAction>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </AlertAction>
    </Alert>
  );
}
