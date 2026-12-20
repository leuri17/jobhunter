// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KeywordChipEditor } from './keyword-chip-editor';

afterEach(cleanup);

function renderEditor(values: string[] = [], onChange: (next: string[]) => void = vi.fn()) {
  render(
    <KeywordChipEditor
      label="Excluded companies"
      values={values}
      onChange={onChange}
      addPlaceholder="Add a company and press Enter…"
    />,
  );
  return {
    onChange,
    input: screen.getByPlaceholderText('Add a company and press Enter…'),
    status: screen.getByRole('status'),
  };
}

function paste(input: HTMLElement, text: string): void {
  fireEvent.paste(input, { clipboardData: { getData: () => text } });
}

const EIGHT = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];

describe('KeywordChipEditor', () => {
  it('commits the typed entry on Enter and clears the input', () => {
    const { onChange, input, status } = renderEditor(['Acme']);

    fireEvent.change(input, { target: { value: '  Globex  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith(['Acme', 'Globex']);
    expect((input as HTMLInputElement).value).toBe('');
    expect(status.textContent).toContain('Added Globex');
  });

  it('ignores empty input', () => {
    const { onChange, input } = renderEditor();

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('commits the pending entry on blur', () => {
    const { onChange, input } = renderEditor();

    fireEvent.change(input, { target: { value: 'Initech' } });
    fireEvent.blur(input);

    expect(onChange).toHaveBeenCalledWith(['Initech']);
  });

  it('clears the pending entry on Escape', () => {
    const { onChange, input } = renderEditor();

    fireEvent.change(input, { target: { value: 'Initech' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect((input as HTMLInputElement).value).toBe('');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('splits a pasted list on newlines and semicolons', () => {
    const { onChange, input } = renderEditor([]);

    paste(input, 'Acme\nGlobex;Initech');

    expect(onChange).toHaveBeenCalledWith(['Acme', 'Globex', 'Initech']);
  });

  it('never splits on commas', () => {
    const { onChange, input } = renderEditor([]);

    paste(input, 'Acme, Inc.');

    expect(onChange).not.toHaveBeenCalled();
  });

  it('rejects a case-insensitive duplicate and says so', () => {
    const { onChange, input, status } = renderEditor(['React']);

    fireEvent.change(input, { target: { value: 'react' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).not.toHaveBeenCalled();
    expect(status.textContent).toContain("'react' is already in the list as 'React'");
  });

  it('changes the announcement so a repeated message is announced again', () => {
    const { input, status } = renderEditor(['React']);

    fireEvent.change(input, { target: { value: 'react' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    const first = status.textContent;

    fireEvent.change(input, { target: { value: 'react' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(status.textContent).not.toBe(first);
    expect(status.textContent).toContain("'react' is already in the list as 'React'");
  });

  it('removes a chip through its labelled button', () => {
    const { onChange, status } = renderEditor(['Acme', 'Globex']);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Acme' }));

    expect(onChange).toHaveBeenCalledWith(['Globex']);
    expect(status.textContent).toContain('Removed Acme');
  });

  it('shows an empty state when the list is empty', () => {
    renderEditor([]);

    expect(screen.getByText('No entries — this rule is off.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('hides the filter input below eight entries', () => {
    renderEditor(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7']);

    expect(screen.queryByLabelText('Filter Excluded companies')).toBeNull();
  });

  it('filters the chips once the list reaches eight entries', () => {
    renderEditor(EIGHT);

    const filter = screen.getByLabelText('Filter Excluded companies');
    fireEvent.change(filter, { target: { value: 'a1' } });

    expect(screen.getByText('a1')).toBeTruthy();
    expect(screen.queryByText('a2')).toBeNull();
    expect(screen.getByText('1 of 8 entries')).toBeTruthy();
  });

  it('reveals a new entry added while a filter matches nothing (#266 / #384)', () => {
    const onChange = vi.fn();
    renderEditor(EIGHT, onChange);
    const filter = screen.getByLabelText('Filter Excluded companies');
    fireEvent.change(filter, { target: { value: 'zzz' } });
    expect(screen.queryByText('a1')).toBeNull();

    const input = screen.getByPlaceholderText('Add a company and press Enter…');
    fireEvent.change(input, { target: { value: 'NewCo' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith([...EIGHT, 'NewCo']);
    expect((filter as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('status').textContent).toContain('Added NewCo. Filter cleared.');
  });

  it('reveals entries added by a paste while a filter is active (#266 / #384)', () => {
    const onChange = vi.fn();
    renderEditor(EIGHT, onChange);
    const filter = screen.getByLabelText('Filter Excluded companies');
    fireEvent.change(filter, { target: { value: 'zzz' } });

    paste(screen.getByPlaceholderText('Add a company and press Enter…'), 'NewCo\nOtherCo');

    expect(onChange).toHaveBeenCalledWith([...EIGHT, 'NewCo', 'OtherCo']);
    expect((filter as HTMLInputElement).value).toBe('');
  });

  it('adds through the Add button', () => {
    const { onChange, input } = renderEditor([]);

    fireEvent.change(input, { target: { value: 'Acme' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(onChange).toHaveBeenCalledWith(['Acme']);
  });

  it('disables the controls when disabled', () => {
    render(
      <KeywordChipEditor
        label="Excluded companies"
        values={['Acme']}
        onChange={vi.fn()}
        addPlaceholder="Add a company and press Enter…"
        disabled
      />,
    );

    expect(
      (screen.getByPlaceholderText('Add a company and press Enter…') as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Remove Acme' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
