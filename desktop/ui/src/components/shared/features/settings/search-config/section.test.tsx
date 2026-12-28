// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionDivider } from './section';

afterEach(cleanup);

describe('SectionDivider', () => {
  it('keeps the settings layout padding by default', () => {
    const { container } = render(<SectionDivider />);

    expect(container.firstElementChild?.className).toContain('px-4');
    expect(container.firstElementChild?.className).toContain('my-6');
  });

  it('merges a caller className so a page can drop the inset', () => {
    const { container } = render(<SectionDivider className="px-0" />);

    expect(container.firstElementChild?.className).toContain('px-0');
  });

  it('renders a separator', () => {
    const { container } = render(<SectionDivider />);

    expect(container.querySelector('[data-slot="separator"]')).not.toBeNull();
  });
});
