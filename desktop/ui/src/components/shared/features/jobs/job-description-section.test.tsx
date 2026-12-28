// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openExternal } from '@/lib/open-external';
import { JobDescriptionSection } from './job-description-section';

vi.mock('@/lib/open-external', () => ({ openExternal: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ toast: { add: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const LINKEDIN_URL = 'https://www.linkedin.com/jobs/view/li_7';

const MARKUP_LOOKING = '<script>alert(1)</script> &amp; <b>bold</b> and a full-time role.';

describe('JobDescriptionSection', () => {
  it('renders text nodes only, never markup', () => {
    const { container } = render(
      <JobDescriptionSection text={MARKUP_LOOKING} linkedinUrl={LINKEDIN_URL} />,
    );

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain('<script>alert(1)</script>');
    expect(container.textContent).toContain('&amp;');
  });

  it('renders bullets inside a real list with no marker character in the text', () => {
    const { container } = render(
      <JobDescriptionSection
        text="Intro sentence. • First item • Second item"
        linkedinUrl={LINKEDIN_URL}
      />,
    );

    const list = container.querySelector('ul');
    expect(list).not.toBeNull();
    const items = [...(list?.querySelectorAll('li') ?? [])];
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.textContent)).toEqual(['First item', 'Second item']);
    expect(container.textContent).not.toContain('•');
  });

  it('renders a recognised heading as a label, not as a section heading', () => {
    const { container } = render(
      <JobDescriptionSection
        text="We build things. Responsibilities Own the roadmap."
        linkedinUrl={LINKEDIN_URL}
      />,
    );

    expect(screen.getByText('Responsibilities')).toBeDefined();
    const body = container.querySelector('[data-slot="description-body"]');
    expect(body?.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(0);
  });

  it('keeps the reading measure and line height the spec asks for', () => {
    const { container } = render(
      <JobDescriptionSection text="One sentence." linkedinUrl={LINKEDIN_URL} />,
    );

    const body = container.querySelector('[data-slot="description-body"]');
    expect(body?.className).toContain('max-w-prose');
    expect(body?.className).toContain('text-sm');
    expect(body?.className).toContain('leading-relaxed');
  });

  it('shows the unsplit string behind a Plain text toggle', () => {
    const { container } = render(
      <JobDescriptionSection
        text="Intro sentence. • First item • Second item"
        linkedinUrl={LINKEDIN_URL}
      />,
    );

    expect(container.querySelector('ul')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Plain text' }));

    const plain = container.querySelector('[data-slot="description-plain"]');
    expect(plain?.className).toContain('whitespace-pre-wrap');
    expect(plain?.textContent).toBe('Intro sentence. • First item • Second item');
    expect(container.querySelector('ul')).toBeNull();
  });

  it('goes back to the split view from the plain view', () => {
    const { container } = render(
      <JobDescriptionSection
        text="Intro sentence. • First item • Second item"
        linkedinUrl={LINKEDIN_URL}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Plain text' }));
    fireEvent.click(screen.getByRole('button', { name: 'Split into sections' }));

    expect(container.querySelector('ul')).not.toBeNull();
  });

  it('says so when no description was extracted', () => {
    render(<JobDescriptionSection text={null} linkedinUrl={LINKEDIN_URL} />);

    expect(screen.getByText('No description was extracted for this job.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Plain text' })).toBeNull();
  });

  it('offers the way out to LinkedIn when no description was extracted', async () => {
    render(<JobDescriptionSection text={null} linkedinUrl={LINKEDIN_URL} />);

    fireEvent.click(screen.getByRole('button', { name: 'Open on LinkedIn' }));

    await waitFor(() => expect(openExternal).toHaveBeenCalledWith(LINKEDIN_URL));
  });

  it('offers no LinkedIn action when there is a description to read', () => {
    render(<JobDescriptionSection text="One sentence." linkedinUrl={LINKEDIN_URL} />);

    expect(screen.queryByRole('button', { name: 'Open on LinkedIn' })).toBeNull();
  });

  it('treats an empty description as no description', () => {
    render(<JobDescriptionSection text="" linkedinUrl={LINKEDIN_URL} />);

    expect(screen.getByText('No description was extracted for this job.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Open on LinkedIn' })).toBeDefined();
  });
});
