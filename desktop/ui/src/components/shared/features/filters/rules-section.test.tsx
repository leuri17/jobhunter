// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_JOB_FILTER_CONFIG, type JobFilterConfig } from '@jobhunter/core/filter/schema';
import { RulesSection } from './rules-section';

afterEach(cleanup);

const PLACEHOLDERS = [
  'Add a company and press Enter…',
  'Add a title keyword to exclude and press Enter…',
  'Add a title keyword to require and press Enter…',
  'Add a description keyword to exclude and press Enter…',
  'Add a description keyword to require and press Enter…',
  'Add a language and press Enter…',
];

const LANGUAGE_RULE_LABEL = "Reject jobs that explicitly require a language you don't accept";

function renderSection(draft: JobFilterConfig = DEFAULT_JOB_FILTER_CONFIG, resetDisabled = false) {
  const onChange = vi.fn();
  const onResetToDefault = vi.fn();
  render(
    <RulesSection
      draft={draft}
      onChange={onChange}
      onResetToDefault={onResetToDefault}
      resetDisabled={resetDisabled}
    />,
  );
  return { onChange, onResetToDefault };
}

describe('RulesSection', () => {
  it('renders an editor for every keyword list', () => {
    renderSection();

    for (const placeholder of PLACEHOLDERS) {
      expect(screen.getByPlaceholderText(placeholder)).toBeTruthy();
    }
    expect(screen.getByText('Excluded companies')).toBeTruthy();
    expect(screen.getByText('Title — excluded keywords')).toBeTruthy();
    expect(screen.getByText('Description — required any keywords')).toBeTruthy();
    expect(screen.getByText('Accepted languages')).toBeTruthy();
  });

  it('offers the seniority cap and the language rule', () => {
    renderSection();

    expect(screen.getByText('Maximum seniority')).toBeTruthy();
    expect(
      screen.getByText(
        'Jobs detected above this level are rejected. Titles without a seniority signal are never rejected.',
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText(LANGUAGE_RULE_LABEL)).toBeTruthy();
  });

  it('reports an edited list through onChange', () => {
    const { onChange } = renderSection();

    const input = screen.getByPlaceholderText('Add a company and press Enter…');
    fireEvent.change(input, { target: { value: 'Acme Corp' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_JOB_FILTER_CONFIG,
      excludedCompanies: ['Acme Corp'],
    });
  });

  it('disables the language rule until a language is accepted', () => {
    const { onChange } = renderSection();

    fireEvent.click(screen.getByLabelText(LANGUAGE_RULE_LABEL));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('Add at least one accepted language to turn this on.')).toBeTruthy();
  });

  it('enables the language rule once a language is accepted', () => {
    const draft: JobFilterConfig = {
      ...DEFAULT_JOB_FILTER_CONFIG,
      languages: { accepted: ['English'], rejectWhenExplicitlyRequiresOtherLanguage: false },
    };
    const { onChange } = renderSection(draft);

    fireEvent.click(screen.getByLabelText(LANGUAGE_RULE_LABEL));

    expect(onChange).toHaveBeenCalledWith({
      ...draft,
      languages: { accepted: ['English'], rejectWhenExplicitlyRequiresOtherLanguage: true },
    });
  });

  it('resets to the default on request', () => {
    const { onResetToDefault } = renderSection();

    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }));

    expect(onResetToDefault).toHaveBeenCalled();
  });

  it('disables reset when the draft already equals the default', () => {
    renderSection(DEFAULT_JOB_FILTER_CONFIG, true);

    expect(
      (screen.getByRole('button', { name: 'Reset to default' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
