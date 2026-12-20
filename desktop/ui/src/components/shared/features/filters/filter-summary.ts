import type { JobFilterConfig } from '@jobhunter/core/filter/schema';
import type { SeniorityLevel } from '@jobhunter/core/profile/schema';

export interface ConfigSummaryLine {
  readonly label: string;
  readonly text: string;
}

/** `intern` → `Intern`, for standalone labels such as select options. */
export function humanizeSeniority(level: SeniorityLevel): string {
  return level.charAt(0).toUpperCase() + level.slice(1);
}

/** `sha256:4b91f…90de`, matching the Profile page's fingerprint display. */
export function shortHash(hash: string): string {
  return `sha256:${hash.slice(0, 6)}…${hash.slice(-4)}`;
}

export function summarizeConfig(config: JobFilterConfig): readonly ConfigSummaryLine[] {
  return [
    { label: 'Excluded companies', text: companyText(config.excludedCompanies.length) },
    {
      label: 'Title',
      text: keywordText(
        config.title.excludedKeywords.length,
        config.title.requiredAnyKeywords.length,
        'No title rules',
      ),
    },
    {
      label: 'Description',
      text: keywordText(
        config.description.excludedKeywords.length,
        config.description.requiredAnyKeywords.length,
        'No description rules',
      ),
    },
    {
      label: 'Seniority',
      text: config.seniority.maximum === null ? 'No cap' : `Up to ${config.seniority.maximum}`,
    },
    { label: 'Languages', text: languageText(config.languages) },
  ];
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function companyText(count: number): string {
  if (count === 0) return 'No companies excluded';
  return count === 1 ? '1 company excluded' : `${plural(count, 'company')} excluded`;
}

function keywordText(excluded: number, required: number, emptyText: string): string {
  const parts: string[] = [];
  if (excluded > 0) parts.push(`Excludes ${plural(excluded, 'keyword')}`);
  if (required > 0) parts.push(`Requires any of ${plural(required, 'keyword')}`);
  return parts.length === 0 ? emptyText : parts.join(' · ');
}

function languageText(languages: JobFilterConfig['languages']): string {
  const { accepted, rejectWhenExplicitlyRequiresOtherLanguage: reject } = languages;
  if (accepted.length === 0) {
    return reject ? 'Rejects every job that explicitly requires a language' : 'Language rule off';
  }
  const accepts = `Accepts ${accepted.join(', ')}`;
  return reject ? `${accepts} · Rejects jobs that explicitly require another language` : accepts;
}
