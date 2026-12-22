// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TriageStatus } from '@/lib/types';
import { JobTriageControls } from './job-triage-controls';

afterEach(cleanup);

const LABELS = ['Saved', 'Applied', 'Hidden', 'Clear'] as const;

function renderControls(status: TriageStatus | null = null, pending = false) {
  const onSetStatus = vi.fn();
  render(<JobTriageControls status={status} pending={pending} onSetStatus={onSetStatus} />);
  return { onSetStatus };
}

function button(label: string): HTMLElement {
  return screen.getByRole('button', { name: label });
}

describe('JobTriageControls', () => {
  it('offers the four documented choices in a named group', () => {
    renderControls();

    const group = screen.getByRole('group', { name: 'Triage status' });
    for (const label of LABELS) {
      expect(within(group).getByRole('button', { name: label })).toBeDefined();
    }
  });

  it('marks the current status as pressed and nothing else', () => {
    renderControls('applied');

    expect(button('Applied').getAttribute('aria-pressed')).toBe('true');
    expect(button('Saved').getAttribute('aria-pressed')).toBe('false');
    expect(button('Hidden').getAttribute('aria-pressed')).toBe('false');
    expect(button('Clear').getAttribute('aria-pressed')).toBe('false');
  });

  it('marks nothing as pressed when the job has no decision', () => {
    renderControls(null);

    for (const label of LABELS) {
      expect(button(label).getAttribute('aria-pressed')).toBe('false');
    }
  });

  it('applies a status and clears one', () => {
    const { onSetStatus } = renderControls(null);

    fireEvent.click(button('Saved'));
    fireEvent.click(button('Applied'));
    fireEvent.click(button('Hidden'));
    fireEvent.click(button('Clear'));

    expect(onSetStatus.mock.calls).toEqual([['saved'], ['applied'], ['hidden'], [null]]);
  });

  it('clears the status when the pressed choice is clicked again', () => {
    const { onSetStatus } = renderControls('saved');

    fireEvent.click(button('Saved'));

    expect(onSetStatus).toHaveBeenCalledWith(null);
  });

  it('disables every choice while a write is pending', () => {
    renderControls('saved', true);

    for (const label of LABELS) {
      expect(button(label)).toHaveProperty('disabled', true);
    }
  });
});
