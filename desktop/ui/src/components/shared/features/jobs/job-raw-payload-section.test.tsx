// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { jobPayload } from './job-test-fixtures';
import { JobRawPayloadSection } from './job-raw-payload-section';

afterEach(cleanup);

describe('JobRawPayloadSection', () => {
  it('starts collapsed', () => {
    render(<JobRawPayloadSection payload={jobPayload(7, null)} />);

    expect(screen.getByRole('button', { name: 'Raw payload' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
  });

  it('shows the payload as indented JSON', () => {
    const payload = jobPayload(7, 'saved');
    const { container } = render(<JobRawPayloadSection payload={payload} />);

    fireEvent.click(screen.getByRole('button', { name: 'Raw payload' }));

    const pre = container.querySelector('pre');
    expect(pre?.textContent).toBe(JSON.stringify(payload, null, 2));
  });

  it('does not truncate the payload', () => {
    const payload = { ...jobPayload(7, null), description: 'D'.repeat(4000) };
    const { container } = render(<JobRawPayloadSection payload={payload} />);

    fireEvent.click(screen.getByRole('button', { name: 'Raw payload' }));

    expect(container.querySelector('pre')?.textContent).toContain('D'.repeat(4000));
    expect(container.querySelector('pre')?.textContent).not.toContain('…');
  });

  it('is a secondary debug view, not a code editor', () => {
    const { container } = render(<JobRawPayloadSection payload={jobPayload(7, null)} />);

    fireEvent.click(screen.getByRole('button', { name: 'Raw payload' }));

    expect(container.querySelector('textarea')).toBeNull();
    expect(container.querySelector('pre')).not.toBeNull();
  });
});
