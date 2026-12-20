// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NormalizationNotice } from './normalization-notice';

afterEach(cleanup);

describe('NormalizationNotice', () => {
  it('renders nothing when saving would change nothing', () => {
    const { container } = render(<NormalizationNotice changes={[]} />);

    expect(container.firstChild).toBeNull();
  });

  it('lists dropped, trimmed and re-sorted entries', () => {
    render(
      <NormalizationNotice
        changes={[
          {
            list: 'Excluded companies',
            before: 4,
            after: 2,
            dropped: [
              { entry: 'acme', duplicateOf: 'Acme' },
              { entry: '   ', duplicateOf: null },
            ],
            trimmed: ['  Globex  '],
            reordered: true,
          },
        ]}
      />,
    );

    expect(screen.getByText('Saving will tidy these lists')).toBeTruthy();
    const item = screen.getByRole('listitem').textContent ?? '';
    expect(item).toContain('Excluded companies: 4 entries → 2 saved.');
    expect(item).toContain("Dropped: 'acme' (duplicate of 'Acme'), an empty entry.");
    expect(item).toContain("Trimmed: '  Globex  '.");
    expect(item).toContain('Sorted alphabetically.');
  });
});
