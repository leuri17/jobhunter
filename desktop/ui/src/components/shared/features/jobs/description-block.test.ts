import { describe, expect, it } from 'vitest';
import { splitDescriptionBlocks, type DescriptionBlock } from './description-block';

function rebuild(blocks: readonly DescriptionBlock[]): string {
  return blocks
    .map((block) =>
      block.kind === 'bullets'
        ? block.items.map((item) => `${item.marker}${item.text}`).join(' ')
        : block.text,
    )
    .join(' ');
}

const collapse = (value: string): string => value.replace(/\s+/g, ' ').trim();

function paragraphText(block: DescriptionBlock): string {
  if (block.kind !== 'paragraph') throw new Error(`expected a paragraph block, got ${block.kind}`);
  return block.text;
}

/** Every fixture must survive a split unchanged apart from inserted breaks. */
const INVARIANT_FIXTURES: readonly string[] = [
  'Intro sentence. • First item • Second item',
  'We build things. Responsibilities Own the roadmap.',
  'We build things. Onboarding Own the roadmap.',
  'We offer full-time work and 2020–2024 growth. Apply now.',
  'Costs -5 percent more. • First item',
  '•First item •Second item',
  'Some intro • item one',
  'A. B. C. D.',
  'x'.repeat(500),
  '<script>alert(1)</script> &amp; <b>bold</b> and a full-time role.',
  '',
  '   ',
];

describe('splitDescriptionBlocks', () => {
  it('splits a bulleted sentence into a paragraph and a bullets block', () => {
    const blocks = splitDescriptionBlocks('Intro sentence. • First item • Second item');

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({ kind: 'paragraph', text: 'Intro sentence.' });
    const bullets = blocks[1];
    expect(bullets?.kind).toBe('bullets');
    if (bullets?.kind !== 'bullets') return;
    expect(bullets.items.map((item) => item.marker)).toEqual(['•', '•']);
    expect(bullets.items.map((item) => item.text.trim())).toEqual(['First item', 'Second item']);
  });

  it('keeps the leading text of a sentence that turns into bullets', () => {
    const blocks = splitDescriptionBlocks('Some intro • item one');

    expect(blocks[0]).toEqual({ kind: 'paragraph', text: 'Some intro' });
    expect(blocks[1]?.kind).toBe('bullets');
  });

  it('accepts every documented marker, including one with no space after it', () => {
    for (const marker of ['•', '●', '▪', '‣', '–', '-']) {
      const blocks = splitDescriptionBlocks(`${marker}First item ${marker}Second item`);
      const bullets = blocks[0];
      expect(bullets?.kind).toBe('bullets');
      if (bullets?.kind !== 'bullets') continue;
      expect(bullets.items.map((item) => item.marker)).toEqual([marker, marker]);
      expect(bullets.items.map((item) => item.text.trim())).toEqual(['First item', 'Second item']);
    }

    expect(splitDescriptionBlocks('•First item')[0]?.kind).toBe('bullets');
  });

  it('does not treat a hyphen inside a word or an en dash in a range as a bullet', () => {
    const text = 'We offer full-time work and 2020–2024 growth. Apply now.';

    expect(splitDescriptionBlocks(text)).toEqual([{ kind: 'paragraph', text }]);
  });

  it('does not treat a marker followed by a digit as a bullet', () => {
    const text = 'Costs -5 percent more. • First item';

    const blocks = splitDescriptionBlocks(text);
    expect(blocks[0]).toEqual({ kind: 'paragraph', text: 'Costs -5 percent more.' });
    expect(blocks[1]?.kind).toBe('bullets');
  });

  it('splits before a curated heading that follows a sentence end', () => {
    const blocks = splitDescriptionBlocks('We build things. Responsibilities Own the roadmap.');

    expect(blocks).toEqual([
      { kind: 'paragraph', text: 'We build things.' },
      { kind: 'heading', text: 'Responsibilities' },
      { kind: 'paragraph', text: 'Own the roadmap.' },
    ]);
  });

  it('keeps a heading that does not follow a sentence end inside its paragraph', () => {
    const text = 'Responsibilities Own the roadmap.';

    expect(splitDescriptionBlocks(text)).toEqual([{ kind: 'paragraph', text }]);
  });

  it('leaves an unrecognised heading verbatim', () => {
    const text = 'We build things. Onboarding Own the roadmap.';

    expect(splitDescriptionBlocks(text)).toEqual([{ kind: 'paragraph', text }]);
  });

  it('groups sentences into paragraphs of at most three', () => {
    const blocks = splitDescriptionBlocks('A. B. C. D.');

    expect(blocks).toEqual([
      { kind: 'paragraph', text: 'A. B. C.' },
      { kind: 'paragraph', text: 'D.' },
    ]);
  });

  it('splits a run longer than 420 characters at a whitespace boundary', () => {
    const text = `${'word '.repeat(100).trim()}.`;
    const blocks = splitDescriptionBlocks(text);

    expect(blocks.length).toBeGreaterThan(1);
    for (const block of blocks) {
      expect(paragraphText(block).length).toBeLessThanOrEqual(420);
    }
  });

  it('returns a two-sentence text verbatim as one paragraph', () => {
    const text = 'We build things. We ship fast.';

    expect(splitDescriptionBlocks(text)).toEqual([{ kind: 'paragraph', text }]);
  });

  it('returns nothing for empty or whitespace-only input', () => {
    expect(splitDescriptionBlocks('')).toEqual([]);
    expect(splitDescriptionBlocks('   ')).toEqual([]);
  });

  it('only ever inserts breaks', () => {
    for (const text of INVARIANT_FIXTURES) {
      expect(collapse(rebuild(splitDescriptionBlocks(text)))).toBe(collapse(text));
    }
  });

  it('never drops or rewrites markup-looking text', () => {
    const text = '<script>alert(1)</script> &amp; <b>bold</b> and a full-time role.';
    const blocks = splitDescriptionBlocks(text);

    expect(JSON.stringify(blocks)).toContain('<script>alert(1)</script>');
    expect(collapse(rebuild(blocks))).toBe(text);
  });

  it('does not mutate its input', () => {
    const text = 'Intro. • One • Two';
    const copy = `${text}`;

    splitDescriptionBlocks(text);

    expect(text).toBe(copy);
  });
});
