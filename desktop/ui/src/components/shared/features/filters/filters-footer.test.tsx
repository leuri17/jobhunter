// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FiltersFooter } from './filters-footer';

afterEach(cleanup);

function renderFooter(overrides: Partial<Parameters<typeof FiltersFooter>[0]> = {}) {
  const onDiscard = vi.fn();
  const onSave = vi.fn();
  render(
    <FiltersFooter
      isDirty={false}
      invalid={false}
      isSubmitting={false}
      refiltering={false}
      onDiscard={onDiscard}
      onSave={onSave}
      {...overrides}
    />,
  );
  return { onDiscard, onSave };
}

describe('FiltersFooter', () => {
  it('reports a clean editor and disables saving', () => {
    renderFooter();

    expect(screen.getByText('Filters are up to date.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Discard changes' })).toBeNull();
    expect(
      (screen.getByRole('button', { name: 'Save filters' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('offers discard and save for unsaved changes', () => {
    const { onDiscard, onSave } = renderFooter({ isDirty: true });

    expect(screen.getByText('Unsaved changes — saving creates a new filter version.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save filters' }));

    expect(onDiscard).toHaveBeenCalled();
    expect(onSave).toHaveBeenCalled();
  });

  it('blocks saving an invalid draft', () => {
    renderFooter({ isDirty: true, invalid: true });

    expect(screen.getByText('Some rules need attention before saving')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Save filters' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('shows the saving state', () => {
    renderFooter({ isDirty: true, isSubmitting: true });

    expect(screen.getByText('Saving filters…')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('shows the re-filtering state', () => {
    renderFooter({ refiltering: true });

    expect(screen.getByText('Re-filtering jobs…')).toBeTruthy();
  });
});
