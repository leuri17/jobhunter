// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_JOB_FILTER_CONFIG } from '@jobhunter/core/filter/schema';
import { ActiveConfigCard } from './active-config-card';

afterEach(cleanup);

const FILTER = {
  id: 12,
  schemaVersion: 1,
  contentHash: '4b91f00000000000000000000000000000000000000000000000000000090de',
  createdAt: '2026-12-19T09:00:00.000Z',
  config: { ...DEFAULT_JOB_FILTER_CONFIG, excludedCompanies: ['Acme Corp'] },
};

describe('ActiveConfigCard', () => {
  it('shows the active version, its creation date and a short hash', () => {
    render(<ActiveConfigCard filter={FILTER} dirty={false} />);

    expect(screen.getByText('ACTIVE · ver_12')).toBeTruthy();
    expect(screen.getByText('ver_12')).toBeTruthy();
    expect(screen.getByText('sha256:4b91f0…90de')).toBeTruthy();
    expect(screen.getByText(new Date('2026-12-19T09:00:00.000Z').toLocaleString())).toBeTruthy();
  });

  it('marks an unsaved draft', () => {
    render(<ActiveConfigCard filter={FILTER} dirty />);

    expect(screen.getByText('UNSAVED DRAFT')).toBeTruthy();
  });

  it('hides the draft badge when the editor is clean', () => {
    render(<ActiveConfigCard filter={FILTER} dirty={false} />);

    expect(screen.queryByText('UNSAVED DRAFT')).toBeNull();
  });

  it('summarizes every rule family', () => {
    render(<ActiveConfigCard filter={FILTER} dirty={false} />);

    expect(screen.getByText('Excluded companies')).toBeTruthy();
    expect(screen.getByText('1 company excluded')).toBeTruthy();
    expect(screen.getByText('No title rules')).toBeTruthy();
    expect(screen.getByText('No description rules')).toBeTruthy();
    expect(screen.getByText('No cap')).toBeTruthy();
    expect(screen.getByText('Language rule off')).toBeTruthy();
  });
});
