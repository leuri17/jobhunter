// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { openExternal } from '@/lib/open-external';
import { toast } from '@/components/ui/toast';
import { formatRelativeAge } from './relative-age';
import { jobPayload } from './job-test-fixtures';
import { JobDetailHeader } from './job-detail-header';
import type { GetJobResponse } from '@/lib/types';

vi.mock('@/lib/open-external', () => ({ openExternal: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ toast: { add: vi.fn() } }));

afterEach(cleanup);

const FIRST_SEEN = '2026-12-10T09:00:00.000Z';
const LAST_SEEN = '2026-12-20T09:00:00.000Z';
const LINKEDIN_URL = 'https://www.linkedin.com/jobs/view/li_7';

function payload(overrides: Partial<GetJobResponse> = {}): GetJobResponse {
  const base = jobPayload(7, null);
  return {
    ...base,
    title: 'Senior Frontend Engineer',
    company: 'Canonical Corp',
    location: 'Berlin',
    linkedinUrl: LINKEDIN_URL,
    timestamps: {
      ...base.timestamps,
      firstDiscoveredAt: FIRST_SEEN,
      lastRediscoveryAt: LAST_SEEN,
    },
    ...overrides,
  };
}

function renderHeader(overrides: Partial<GetJobResponse> = {}, reevaluate?: React.ReactNode) {
  const headingRef = createRef<HTMLHeadingElement>();
  render(
    <JobDetailHeader
      payload={payload(overrides)}
      headingRef={headingRef}
      reevaluate={reevaluate}
    />,
  );
  return { headingRef };
}

describe('JobDetailHeader', () => {
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.mocked(openExternal).mockReset();
    vi.mocked(openExternal).mockResolvedValue(undefined);
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders the title as the page heading and a focus target', () => {
    const { headingRef } = renderHeader();

    const heading = screen.getByRole('heading', { level: 1, name: 'Senior Frontend Engineer' });
    expect(heading).toHaveProperty('tabIndex', -1);
    expect(headingRef.current).toBe(heading);
  });

  it('names an untitled job', () => {
    renderHeader({ title: null });

    expect(screen.getByRole('heading', { level: 1, name: 'Untitled job' })).toBeDefined();
  });

  it('shows the company, the location and both discovery times', () => {
    renderHeader();

    expect(
      screen.getByText(
        `Canonical Corp · Berlin · first seen ${formatRelativeAge(FIRST_SEEN)} · last seen ${formatRelativeAge(LAST_SEEN)}`,
      ),
    ).toBeDefined();
  });

  it('omits a missing company or location instead of showing a placeholder', () => {
    renderHeader({ company: null, location: null });

    const meta = screen.getByText(/first seen/);
    expect(meta.textContent).not.toContain('unknown');
    expect(meta.textContent).not.toContain('—');
    expect(meta.textContent?.startsWith('first seen')).toBe(true);
  });

  it('flags a partial extraction and names what is missing', () => {
    renderHeader({
      extractionStatus: 'partial',
      description: null,
      location: null,
    });

    expect(screen.getByText('Partial extraction')).toBeDefined();
    expect(screen.getByText('Missing: location, description')).toBeDefined();
  });

  it('shows no partial badge for a complete extraction', () => {
    renderHeader({ extractionStatus: 'complete', description: 'Build things.' });

    expect(screen.queryByText('Partial extraction')).toBeNull();
  });

  it('reports a failed scoring attempt in the meta line', () => {
    renderHeader({
      currentScore: {
        ...payload().currentScore,
        success: false,
        errorCode: 'scoring_provider_error',
      },
    });

    expect(screen.getByText('Last scoring attempt failed (scoring_provider_error)')).toBeDefined();
  });

  it('says nothing about scoring when there is no score and no failure', () => {
    renderHeader();

    expect(screen.queryByText(/scoring attempt failed/)).toBeNull();
  });

  it('opens the LinkedIn URL through the opener', async () => {
    renderHeader();

    fireEvent.click(screen.getByRole('button', { name: 'Open on LinkedIn' }));

    await waitFor(() => expect(openExternal).toHaveBeenCalledWith(LINKEDIN_URL));
  });

  it('toasts when the opener fails', async () => {
    vi.mocked(openExternal).mockRejectedValue(new Error('not allowed'));
    renderHeader();

    fireEvent.click(screen.getByRole('button', { name: 'Open on LinkedIn' }));

    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'error', title: "Couldn't open the job on LinkedIn." }),
      ),
    );
  });

  it('copies the LinkedIn link and announces it', async () => {
    renderHeader();

    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(LINKEDIN_URL));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Link copied'));
  });

  it('toasts when the clipboard write fails', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    renderHeader();

    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));

    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'error', title: "Couldn't copy the link." }),
      ),
    );
  });

  it('renders the re-evaluate slot the page fills in', () => {
    renderHeader({}, <button type="button">Re-evaluate</button>);

    expect(screen.getByRole('button', { name: 'Re-evaluate' })).toBeDefined();
  });

  describe('long and unbroken text', () => {
    it('lets a long unbroken title wrap instead of overflowing', () => {
      renderHeader({ title: 'A'.repeat(300) });

      expect(screen.getByRole('heading', { level: 1 }).className).toContain('break-words');
    });

    it('lets a long unbroken company wrap in the meta line', () => {
      renderHeader({ company: 'B'.repeat(300) });

      expect(screen.getByText(/first seen/).className).toContain('break-words');
    });

    it('lets a long error code wrap in the failed-scoring line', () => {
      renderHeader({
        currentScore: {
          ...payload().currentScore,
          success: false,
          errorCode: 'C'.repeat(300),
        },
      });

      expect(screen.getByText(/Last scoring attempt failed/).className).toContain('break-words');
    });
  });
});
