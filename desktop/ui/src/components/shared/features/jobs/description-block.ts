/**
 * Structure recovery for a stored job description.
 *
 * `normalizeText` already stripped HTML and collapsed whitespace, so the stored
 * description is one long line. This module puts the breaks back — and nothing
 * else. It never drops, rewrites or decodes a character: joining the blocks it
 * returns reproduces the input modulo whitespace, which is what lets the
 * `Plain text` toggle prove nothing was invented.
 */

export interface DescriptionBullet {
  /** The marker character the source used; the list supplies its own bullet. */
  readonly marker: string;
  /**
   * The verbatim source slice between this marker and the next one. Kept
   * untrimmed so `marker + text` reproduces the input exactly; the renderer
   * trims it for display.
   */
  readonly text: string;
}

export type DescriptionBlock =
  | { readonly kind: 'paragraph'; readonly text: string }
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'bullets'; readonly items: readonly DescriptionBullet[] };

const BULLET_MARKERS: ReadonlySet<string> = new Set(['•', '●', '▪', '‣', '–', '-']);

const MAX_PARAGRAPH_SENTENCES = 3;
const MAX_PARAGRAPH_CHARS = 420;

/**
 * Common posting headings. Longest first so "About the role" wins over a
 * shorter prefix. A heading only counts when it follows a sentence end, so a
 * word like "Experience" inside a sentence never becomes a heading.
 */
const HEADING_PHRASES: readonly string[] = [
  'Responsibilities',
  'Requirements',
  'Qualifications',
  'About the role',
  'About us',
  "What you'll do",
  'What we offer',
  'What you bring',
  'Your profile',
  'The role',
  'Nice to have',
  'Compensation',
  'Benefits',
  'Perks',
  'Experience',
  'Education',
  'Location',
  'Skills',
].sort((a, b) => b.length - a.length);

const SENTENCE_END = /[.!?]$/;
const LETTER = /\p{L}/u;
const WHITESPACE = /\s/;

type Piece =
  | { readonly kind: 'plain'; readonly text: string }
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'bullets'; readonly items: readonly DescriptionBullet[] };

function normaliseQuotes(value: string): string {
  return value.replace(/[’‘]/g, "'").toLowerCase();
}

/** A curated heading at the start of `text`, with the slice that follows it. */
function matchHeading(text: string): { readonly matched: string; readonly rest: string } | null {
  for (const phrase of HEADING_PHRASES) {
    if (text.length < phrase.length) continue;
    if (normaliseQuotes(text.slice(0, phrase.length)) !== normaliseQuotes(phrase)) continue;
    const after = text[phrase.length];
    // A heading is a whole phrase: the next character ends the word.
    if (after !== undefined && after !== ':' && !WHITESPACE.test(after)) continue;
    const matched = after === ':' ? text.slice(0, phrase.length + 1) : text.slice(0, phrase.length);
    return { matched, rest: text.slice(matched.length) };
  }
  return null;
}

/**
 * Indexes of every marker that starts a token and whose next non-whitespace
 * character is a letter. A hyphen inside `full-time`, an en dash in `2020–2024`
 * and a marker before a digit are all left alone.
 */
function findBulletStarts(text: string): readonly number[] {
  const starts: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const marker = text[index];
    if (marker === undefined || !BULLET_MARKERS.has(marker)) continue;
    const previous = text[index - 1];
    if (previous !== undefined && !WHITESPACE.test(previous)) continue;
    let cursor = index + 1;
    while (cursor < text.length && WHITESPACE.test(text[cursor] ?? '')) cursor += 1;
    const next = text[cursor];
    if (next === undefined || !LETTER.test(next)) continue;
    starts.push(index);
  }
  return starts;
}

function piecesOf(sentence: string, followsSentenceEnd: boolean): readonly Piece[] {
  const text = sentence.trim();
  if (text === '') return [];

  if (followsSentenceEnd) {
    const heading = matchHeading(text);
    if (heading !== null) {
      const pieces: Piece[] = [{ kind: 'heading', text: heading.matched }];
      const rest = heading.rest.trim();
      if (rest !== '') pieces.push(...piecesOf(rest, false));
      return pieces;
    }
  }

  const starts = findBulletStarts(text);
  if (starts.length === 0) return [{ kind: 'plain', text }];

  const pieces: Piece[] = [];
  const lead = text.slice(0, starts[0] ?? 0).trim();
  if (lead !== '') pieces.push({ kind: 'plain', text: lead });

  const items: DescriptionBullet[] = [];
  for (let i = 0; i < starts.length; i += 1) {
    const start = starts[i] ?? 0;
    const end = i + 1 < starts.length ? (starts[i + 1] ?? text.length) : text.length;
    items.push({ marker: text[start] ?? '', text: text.slice(start + 1, end) });
  }
  pieces.push({ kind: 'bullets', items });
  return pieces;
}

/** Split a run longer than `limit` at whitespace; an unbreakable run stays whole. */
function splitLong(text: string, limit: number): readonly string[] {
  if (text.length <= limit) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const cut = rest.lastIndexOf(' ', limit);
    if (cut <= 0) break;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut + 1);
  }
  if (rest !== '') chunks.push(rest);
  return chunks;
}

/**
 * Split a stored description into readable blocks. Pure and order-preserving:
 * bullets, curated headings and paragraph grouping only ever insert breaks.
 */
export function splitDescriptionBlocks(text: string): readonly DescriptionBlock[] {
  const sentences = text.split(/(?<=[.!?])\s+/);

  const pieces: Piece[] = [];
  for (let index = 0; index < sentences.length; index += 1) {
    const sentence = sentences[index] ?? '';
    const previous = sentences[index - 1];
    const followsSentenceEnd = previous !== undefined && SENTENCE_END.test(previous.trimEnd());
    pieces.push(...piecesOf(sentence, followsSentenceEnd));
  }

  const blocks: DescriptionBlock[] = [];
  let buffer: string[] = [];

  const flush = (): void => {
    if (buffer.length === 0) return;
    blocks.push({ kind: 'paragraph', text: buffer.join(' ') });
    buffer = [];
  };

  for (const piece of pieces) {
    if (piece.kind !== 'plain') {
      flush();
      blocks.push(piece);
      continue;
    }
    if (piece.text.length > MAX_PARAGRAPH_CHARS) {
      flush();
      for (const chunk of splitLong(piece.text, MAX_PARAGRAPH_CHARS)) {
        blocks.push({ kind: 'paragraph', text: chunk });
      }
      continue;
    }
    const joined =
      buffer.length === 0 ? piece.text.length : buffer.join(' ').length + 1 + piece.text.length;
    if (
      buffer.length > 0 &&
      (buffer.length >= MAX_PARAGRAPH_SENTENCES || joined > MAX_PARAGRAPH_CHARS)
    ) {
      flush();
    }
    buffer.push(piece.text);
  }
  flush();

  return blocks;
}
