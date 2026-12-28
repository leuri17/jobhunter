// @vitest-environment happy-dom
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useProfileForm } from './profile-form-validator';
import { SkillsSection } from './skills-section';
import { LanguagesSection } from './languages-section';
import { makeProfile } from './test-fixtures';
import type { Language, ProfessionalProfile, Skill } from '@/lib/types';

afterEach(cleanup);

function makeSkill(name: string, category: Skill['category']): Skill {
  return {
    id: crypto.randomUUID(),
    name,
    normalizedName: name.toLowerCase(),
    category,
    proficiency: null,
    yearsOfExperience: null,
    lastUsedAt: null,
    evidence: [],
  };
}

function makeLanguage(name: string): Language {
  return {
    id: crypto.randomUUID(),
    name,
    normalizedName: name.toLowerCase(),
    level: null,
    sourceReferences: [],
  };
}

interface HarnessProps {
  profile: ProfessionalProfile;
  onChange: (profile: ProfessionalProfile) => void;
}

function Harness({ profile, onChange }: HarnessProps) {
  const form = useProfileForm({ defaultValues: profile, onSubmit: () => {} });
  return (
    <form.Subscribe selector={(s) => s.values}>
      {(values) => {
        onChange(values as ProfessionalProfile);
        return (
          <>
            <SkillsSection form={form} />
            <LanguagesSection form={form} />
          </>
        );
      }}
    </form.Subscribe>
  );
}

describe('SkillsSection', () => {
  it('filters skills by name client-side and updates the count', async () => {
    const profile = makeProfile();
    profile.skills = [
      makeSkill('React', 'framework'),
      makeSkill('PostgreSQL', 'database'),
      makeSkill('Rust', 'programming_language'),
    ];
    render(<Harness profile={profile} onChange={() => {}} />);
    expect(screen.getByText('3 skills')).toBeDefined();
    fireEvent.change(screen.getByPlaceholderText('Filter skills…'), {
      target: { value: 'react' },
    });
    await waitFor(() => {
      expect(screen.getByText('1 skill')).toBeDefined();
    });
    expect(screen.queryByText('PostgreSQL')).toBeNull();
  });

  it('new skill entries default to category other', async () => {
    let latest: ProfessionalProfile | null = null;
    render(<Harness profile={makeProfile()} onChange={(p) => (latest = p)} />);
    fireEvent.click(screen.getByText('Add skill'));
    await waitFor(() => {
      expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0);
      expect(latest?.skills[0]?.category).toBe('other');
    });
  });

  it('clears the filter when adding a skill', async () => {
    render(<Harness profile={makeProfile()} onChange={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Filter skills…'), {
      target: { value: 'zzz' },
    });
    fireEvent.click(screen.getByText('Add skill'));
    await waitFor(() => {
      expect(screen.getByText('1 skill')).toBeDefined();
    });
    expect(screen.getByLabelText('Category')).toBeDefined();
    expect((screen.getByPlaceholderText('Filter skills…') as HTMLInputElement).value).toBe('');
  });
});

describe('LanguagesSection', () => {
  it('shows the label for a language level, not its raw value', () => {
    const profile = makeProfile();
    profile.languages = [{ ...makeLanguage('English'), level: 'native' }];
    render(<Harness profile={profile} onChange={() => {}} />);

    expect(screen.getByText('Native')).toBeDefined();
    expect(screen.queryByText('native')).toBeNull();
  });

  it('adds a language entry', async () => {
    let latest: ProfessionalProfile | null = null;
    render(<Harness profile={makeProfile()} onChange={(p) => (latest = p)} />);
    fireEvent.click(screen.getByText('Add language'));
    await waitFor(() => {
      expect(latest?.languages.length).toBe(1);
    });
  });

  it('clears the filter when adding a language', async () => {
    render(<Harness profile={makeProfile()} onChange={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Filter languages…'), {
      target: { value: 'zzz' },
    });
    fireEvent.click(screen.getByText('Add language'));
    await waitFor(() => {
      expect(screen.getByText('1 language')).toBeDefined();
    });
    expect(screen.getByLabelText('Language')).toBeDefined();
    expect((screen.getByPlaceholderText('Filter languages…') as HTMLInputElement).value).toBe('');
  });
});

describe('section counters', () => {
  it('renders the count in the section header, not beside the filter input', () => {
    const profile = makeProfile();
    profile.skills = [makeSkill('React', 'framework'), makeSkill('PostgreSQL', 'database')];
    profile.languages = [makeLanguage('English'), makeLanguage('French'), makeLanguage('German')];
    render(<Harness profile={profile} onChange={() => {}} />);

    const skillsHeader = screen.getByText('Skills').closest('[data-slot="card-header"]');
    expect(skillsHeader?.contains(screen.getByText('2 skills'))).toBe(true);
    expect(skillsHeader?.contains(screen.getByPlaceholderText('Filter skills…'))).toBe(false);

    const languagesHeader = screen.getByText('Languages').closest('[data-slot="card-header"]');
    expect(languagesHeader?.contains(screen.getByText('3 languages'))).toBe(true);
    expect(languagesHeader?.contains(screen.getByPlaceholderText('Filter languages…'))).toBe(false);
  });
});
