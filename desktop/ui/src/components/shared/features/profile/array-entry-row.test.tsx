// @vitest-environment happy-dom
import { useState } from 'react';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArrayEntryGroup, ArrayEntryRow } from './array-entry-row';

afterEach(cleanup);

describe('ArrayEntryRow', () => {
  it('shows title and meta, hides content until toggled, removes via trash', () => {
    const onRemove = vi.fn();
    render(
      <ArrayEntryRow
        title="Senior Engineer · Canonical"
        meta="2021-03 — Present · Berlin"
        onRemove={onRemove}
        removeLabel="Remove experience"
      >
        <input aria-label="Company" />
      </ArrayEntryRow>,
    );
    expect(screen.getByText('2021-03 — Present · Berlin')).toBeDefined();
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /senior engineer/i }));
    expect(screen.getByRole('textbox')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Remove experience' }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('opens by default when defaultOpen', () => {
    render(
      <ArrayEntryRow title="New entry" onRemove={() => {}} removeLabel="Remove" defaultOpen>
        <input aria-label="Name" />
      </ArrayEntryRow>,
    );
    expect(screen.getByRole('textbox')).toBeDefined();
  });

  it('renders the error dot and badges', () => {
    render(
      <ArrayEntryRow
        title="Broken entry"
        hasError
        badges={<span data-testid="badge">Draft</span>}
        onRemove={() => {}}
        removeLabel="Remove"
      >
        <input aria-label="Name" />
      </ArrayEntryRow>,
    );
    expect(screen.getByTestId('badge')).toBeDefined();
    expect(document.querySelector('.bg-destructive')).not.toBeNull();
  });
});

describe('ArrayEntryGroup', () => {
  const isRotated = (title: string) =>
    screen.getByRole('button', { name: title }).firstElementChild?.classList.contains('rotate-180');

  it('closes the open row when another row of the group opens', () => {
    render(
      <ArrayEntryGroup>
        <ArrayEntryRow title="First" onRemove={() => {}} removeLabel="Remove first">
          <input aria-label="First details" />
        </ArrayEntryRow>
        <ArrayEntryRow title="Second" onRemove={() => {}} removeLabel="Remove second">
          <input aria-label="Second details" />
        </ArrayEntryRow>
      </ArrayEntryGroup>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'First' }));
    expect(screen.getByRole('textbox', { name: 'First details' })).toBeDefined();
    expect(isRotated('First')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Second' }));
    expect(screen.queryByRole('textbox', { name: 'First details' })).toBeNull();
    expect(isRotated('First')).toBe(false);
    expect(screen.getByRole('textbox', { name: 'Second details' })).toBeDefined();
    expect(isRotated('Second')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Second' }));
    expect(screen.queryByRole('textbox', { name: 'Second details' })).toBeNull();
    expect(isRotated('Second')).toBe(false);
  });

  it('opens a defaultOpen row over the row that was open when it mounts', () => {
    function Group() {
      const [added, setAdded] = useState(false);
      return (
        <ArrayEntryGroup>
          <ArrayEntryRow title="Existing" onRemove={() => {}} removeLabel="Remove existing">
            <input aria-label="Existing details" />
          </ArrayEntryRow>
          {added && (
            <ArrayEntryRow title="Added" onRemove={() => {}} removeLabel="Remove added" defaultOpen>
              <input aria-label="Added details" />
            </ArrayEntryRow>
          )}
          <button onClick={() => setAdded(true)}>Add entry</button>
        </ArrayEntryGroup>
      );
    }
    render(<Group />);
    fireEvent.click(screen.getByRole('button', { name: 'Existing' }));
    expect(screen.getByRole('textbox', { name: 'Existing details' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
    expect(screen.queryByRole('textbox', { name: 'Existing details' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Added details' })).toBeDefined();
  });

  it('keeps two groups independent', () => {
    render(
      <>
        <ArrayEntryGroup>
          <ArrayEntryRow title="First" onRemove={() => {}} removeLabel="Remove first">
            <input aria-label="First details" />
          </ArrayEntryRow>
        </ArrayEntryGroup>
        <ArrayEntryGroup>
          <ArrayEntryRow title="Second" onRemove={() => {}} removeLabel="Remove second">
            <input aria-label="Second details" />
          </ArrayEntryRow>
        </ArrayEntryGroup>
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Second' }));
    expect(screen.getByRole('textbox', { name: 'First details' })).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'Second details' })).toBeDefined();
  });
});
