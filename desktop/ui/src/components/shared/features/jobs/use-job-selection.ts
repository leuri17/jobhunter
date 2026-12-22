import { useCallback, useRef, useState } from 'react';

import type { JobRowView } from './job-row-view-model';

/**
 * The rows the user picked for a bulk action.
 *
 * The selection is keyed by the job's internal id, so it survives a refetch
 * of the same page. Shift-clicking a row picks the range between the last
 * click and this one.
 */
export interface JobSelection {
  readonly selectedIds: ReadonlySet<number>;
  readonly selectedCount: number;
  readonly isSelected: (internalId: number) => boolean;
  readonly toggle: (row: JobRowView, index: number, shiftKey: boolean) => void;
  readonly toggleAll: () => void;
  readonly clear: () => void;
}

export function useJobSelection(rows: readonly JobRowView[]): JobSelection {
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(() => new Set());
  const lastIndex = useRef<number | null>(null);

  const isSelected = useCallback(
    (internalId: number) => selectedIds.has(internalId),
    [selectedIds],
  );

  const toggle = useCallback(
    (row: JobRowView, index: number, shiftKey: boolean) => {
      // The anchor is read before the state update: the updater runs during
      // the next render, by which time the anchor has already moved on.
      const last = lastIndex.current;
      lastIndex.current = index;
      setSelectedIds((current) => {
        const next = new Set(current);
        if (shiftKey && last !== null) {
          const [from, to] = last < index ? [last, index] : [index, last];
          for (let i = from; i <= to; i += 1) {
            const ranged = rows[i];
            if (ranged !== undefined) next.add(ranged.internalId);
          }
        } else if (next.has(row.internalId)) {
          next.delete(row.internalId);
        } else {
          next.add(row.internalId);
        }
        return next;
      });
    },
    [rows],
  );

  const toggleAll = useCallback(() => {
    setSelectedIds((current) => {
      const allSelected = rows.length > 0 && rows.every((row) => current.has(row.internalId));
      return allSelected ? new Set<number>() : new Set(rows.map((row) => row.internalId));
    });
  }, [rows]);

  const clear = useCallback(() => {
    lastIndex.current = null;
    setSelectedIds((current) => (current.size === 0 ? current : new Set<number>()));
  }, []);

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    isSelected,
    toggle,
    toggleAll,
    clear,
  };
}
