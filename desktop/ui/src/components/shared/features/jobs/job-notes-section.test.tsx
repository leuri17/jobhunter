// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatRelativeAge } from './relative-age';
import { JobNotesSection } from './job-notes-section';

afterEach(cleanup);

const THREE_DAYS_AGO = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();

function renderNotes(
  options: { note?: string | null; updatedAt?: string | null; pending?: boolean } = {},
) {
  const onSave = vi.fn();
  render(
    <JobNotesSection
      note={options.note ?? null}
      updatedAt={options.updatedAt ?? null}
      pending={options.pending ?? false}
      onSave={onSave}
    />,
  );
  return { onSave, textarea: screen.getByRole('textbox', { name: 'Notes' }) };
}

describe('JobNotesSection', () => {
  it('renders a labelled textarea capped at 2000 characters', () => {
    const { textarea } = renderNotes();

    expect(textarea).toHaveProperty('maxLength', 2000);
  });

  it('shows the stored note', () => {
    const { textarea } = renderNotes({ note: 'call back' });

    expect(textarea).toHaveProperty('value', 'call back');
  });

  it('hints with an example that ends in an ellipsis', () => {
    const { textarea } = renderNotes();

    const placeholder = textarea.getAttribute('placeholder') ?? '';
    expect(placeholder).toContain('e.g.');
    expect(placeholder.endsWith('…')).toBe(true);
  });

  it('keeps Save note and Discard disabled until the text differs', () => {
    const { textarea } = renderNotes({ note: 'call back' });

    expect(screen.getByRole('button', { name: 'Save note' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveProperty('disabled', true);

    fireEvent.change(textarea, { target: { value: 'call back tomorrow' } });

    expect(screen.getByRole('button', { name: 'Save note' })).toHaveProperty('disabled', false);
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveProperty('disabled', false);
  });

  it('saves the trimmed text', () => {
    const { onSave, textarea } = renderNotes({ note: null });

    fireEvent.change(textarea, { target: { value: '  call back  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));

    expect(onSave).toHaveBeenCalledWith('call back');
  });

  it('clears the note when the saved text is empty', () => {
    const { onSave, textarea } = renderNotes({ note: 'call back' });

    fireEvent.change(textarea, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));

    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('restores the stored note on Discard', () => {
    const { onSave, textarea } = renderNotes({ note: 'call back' });

    fireEvent.change(textarea, { target: { value: 'something else' } });
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(textarea).toHaveProperty('value', 'call back');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows when the note was last saved', () => {
    renderNotes({ note: 'call back', updatedAt: THREE_DAYS_AGO });

    expect(screen.getByText(`Saved ${formatRelativeAge(THREE_DAYS_AGO)}`)).toBeDefined();
  });

  it('shows no saved line for a job that was triaged but never noted', () => {
    // `decision.updatedAt` moves on every decision write, so a job with no note
    // must not claim its note was just saved.
    renderNotes({ note: null, updatedAt: THREE_DAYS_AGO });

    expect(screen.queryByText(/^Saved /)).toBeNull();
  });

  it('shows no saved line when the job has never been written to', () => {
    renderNotes({ note: null, updatedAt: null });

    expect(screen.queryByText(/^Saved /)).toBeNull();
  });

  it('never saves on its own', () => {
    const { onSave, textarea } = renderNotes({ note: null });

    fireEvent.change(textarea, { target: { value: 'a' } });
    fireEvent.change(textarea, { target: { value: 'ab' } });
    fireEvent.change(textarea, { target: { value: 'abc' } });

    expect(onSave).not.toHaveBeenCalled();
  });

  it('disables both buttons while a write is pending', () => {
    const { textarea } = renderNotes({ note: null, pending: true });

    fireEvent.change(textarea, { target: { value: 'call back' } });

    expect(screen.getByRole('button', { name: 'Save note' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveProperty('disabled', true);
  });
});
