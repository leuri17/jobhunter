import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Domain-boundary guard for `src/triage/`.
 *
 * AGENTS.md §5: domain code must not depend on Drizzle, AiProvider or runtime
 * Pino. `src/triage/` may import `src/persistence/repositories/` (the seam for
 * repository I/O) and `src/persistence/identifiers.js`, and nothing else from
 * the infrastructure layer. Mirrors `tests/inspection/boundaries.test.ts`.
 */

const TRIAGE_DIR = join(process.cwd(), 'src', 'triage');

/** Regex that matches `process.exit(` but NOT `process.exitCode`. */
const PROCESS_EXIT_RE = /\bprocess\.exit\s*\(/;

/**
 * Regex that matches a RUNTIME import of a banned package. `import type ...
 * from ...` is intentionally NOT matched because TypeScript erases the import.
 */
const RUNTIME_IMPORT_RE = (moduleName: string): RegExp => {
  const escaped = moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^import\\s+(?!type\\s).*from\\s+['"]${escaped}(?:/[^'"]*)?['"]`, 'm');
};

interface BannedImport {
  readonly moduleName: string;
  readonly pattern: RegExp;
}

const BANNED: readonly BannedImport[] = [
  { moduleName: 'drizzle-orm', pattern: RUNTIME_IMPORT_RE('drizzle-orm') },
  { moduleName: 'openai', pattern: RUNTIME_IMPORT_RE('openai') },
  { moduleName: 'pino', pattern: RUNTIME_IMPORT_RE('pino') },
  { moduleName: 'playwright', pattern: RUNTIME_IMPORT_RE('playwright') },
];

function listFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  const out: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...listFiles(full));
      continue;
    }
    if (entry.endsWith('.ts')) out.push(full);
  }
  return out;
}

function relativeFromCwd(absolute: string): string {
  const cwd = process.cwd();
  const sep = process.platform === 'win32' ? '\\' : '/';
  const prefix = `${cwd}${sep}`;
  if (absolute.startsWith(prefix)) {
    return absolute.slice(prefix.length).split(sep).join('/');
  }
  return absolute;
}

describe('src/triage domain-boundary guard', () => {
  const files = listFiles(TRIAGE_DIR);

  it('exists as a directory with at least one module', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const absolute of files) {
    const rel = relativeFromCwd(absolute);
    const source = readFileSync(absolute, 'utf8');

    it(`${rel} does not import any banned package`, () => {
      for (const banned of BANNED) {
        expect(
          banned.pattern.test(source),
          `${rel} must not runtime-import ${banned.moduleName}`,
        ).toBe(false);
      }
    });

    it(`${rel} does not call process.exit()`, () => {
      expect(PROCESS_EXIT_RE.test(source), `${rel} must not call process.exit()`).toBe(false);
    });
  }
});
