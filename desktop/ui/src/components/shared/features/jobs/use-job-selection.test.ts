// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useJobSelection } from './use-job-selection';
import type { JobRowView } from './job-row-view-model';

function job(internalId: number, title: string): JobRowView {
  return {
    kind: 'job',
    id: `job_${internalId}`,
    internalId,
    title,
    company: 'Acme',
    location: 'Rotterdam',
    discoveredAt: '2026-12-19T12:00:00.000Z',
    age: '1 day ago',
    decision: { status: null, seen: false, hasNote: false },
    score: null,
    displayScore: null,
    verdict: 'accepted',
    rejectionReasons: [],
  };
}

const ROWS = [job(1, 'One'), job(2, 'Two'), job(3, 'Three')];

describe('useJobSelection', () => {
  it('picks and unpicks a row', () => {
    const { result } = renderHook(() => useJobSelection(ROWS));
    act(() => result.current.toggle(ROWS[0]!, 0, false));
    expect(result.current.selectedCount).toBe(1);
    expect(result.current.isSelected(1)).toBe(true);

    act(() => result.current.toggle(ROWS[0]!, 0, false));
    expect(result.current.selectedCount).toBe(0);
  });

  it('picks the range between the last click and a shift-clicked row', () => {
    const { result } = renderHook(() => useJobSelection(ROWS));
    act(() => result.current.toggle(ROWS[0]!, 0, false));
    act(() => result.current.toggle(ROWS[2]!, 2, true));
    expect(result.current.selectedIds.size).toBe(3);
  });

  it('selects and clears the whole page', () => {
    const { result } = renderHook(() => useJobSelection(ROWS));
    act(() => result.current.toggleAll());
    expect(result.current.selectedCount).toBe(3);
    act(() => result.current.toggleAll());
    expect(result.current.selectedCount).toBe(0);

    act(() => result.current.toggle(ROWS[1]!, 1, false));
    act(() => result.current.clear());
    expect(result.current.selectedCount).toBe(0);
  });
});
