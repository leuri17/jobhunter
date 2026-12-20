// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_JOB_FILTER_CONFIG } from '@jobhunter/core/filter/schema';
import { VersionHistorySection } from './version-history-section';

afterEach(cleanup);

const ACTIVE = {
  id: 12,
  schemaVersion: 1,
  contentHash: '4b91f00000000000000000000000000000000000000000000000000000090de',
  createdAt: '2026-12-19T09:00:00.000Z',
  active: true,
  config: { ...DEFAULT_JOB_FILTER_CONFIG, excludedCompanies: ['Acme Corp'] },
  invalid: false,
};

const OLDER = {
  ...ACTIVE,
  id: 11,
  contentHash: '1111110000000000000000000000000000000000000000000000000000002222',
  createdAt: '2026-12-18T09:00:00.000Z',
  active: false,
  config: DEFAULT_JOB_FILTER_CONFIG,
};

describe('VersionHistorySection', () => {
  it('lists every version with its state and summary', () => {
    render(
      <VersionHistorySection versions={[ACTIVE, OLDER]} draftDirty={false} onLoad={vi.fn()} />,
    );

    expect(screen.getByText('ver_12')).toBeTruthy();
    expect(screen.getByText('ver_11')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('1 company excluded')).toBeTruthy();
    expect(screen.getByText('No companies excluded')).toBeTruthy();
  });

  it('loads a version into the editor when the draft is clean', () => {
    const onLoad = vi.fn();
    render(<VersionHistorySection versions={[ACTIVE, OLDER]} draftDirty={false} onLoad={onLoad} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Load into editor' })[1]!);

    expect(onLoad).toHaveBeenCalledWith(OLDER);
  });

  it('confirms before replacing unsaved edits', () => {
    const onLoad = vi.fn();
    render(<VersionHistorySection versions={[ACTIVE, OLDER]} draftDirty onLoad={onLoad} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Load into editor' })[1]!);
    expect(screen.getByText('Replace your unsaved changes?')).toBeTruthy();
    expect(onLoad).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Load version' }));

    expect(onLoad).toHaveBeenCalledWith(OLDER);
  });

  it('disables loading a corrupt version', () => {
    render(
      <VersionHistorySection
        versions={[{ ...OLDER, config: null, invalid: true }]}
        draftDirty={false}
        onLoad={vi.fn()}
      />,
    );

    expect(
      (screen.getByRole('button', { name: 'Load into editor' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('explains an empty history', () => {
    render(<VersionHistorySection versions={[]} draftDirty={false} onLoad={vi.fn()} />);

    expect(screen.getByText('No filter versions yet.')).toBeTruthy();
  });
});
