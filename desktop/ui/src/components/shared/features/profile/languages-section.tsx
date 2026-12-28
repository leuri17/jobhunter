import { useState } from 'react';
import { LANGUAGE_LEVELS } from '@jobhunter/core/profile/schema';
import { Button } from '@/components/ui/button';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Language, ProfessionalProfile } from '@/lib/types';
import { ArrayEntryGroup, ArrayEntryRow } from './array-entry-row';
import type { ProfileFormApi } from './profile-form-validator';

const LEVEL_LABELS: Record<Exclude<Language['level'], null>, string> = {
  basic: 'Basic',
  conversational: 'Conversational',
  professional: 'Professional',
  fluent: 'Fluent',
  native: 'Native',
};

export function emptyLanguage(): Language {
  return {
    id: crypto.randomUUID(),
    name: '',
    normalizedName: '',
    level: null,
    sourceReferences: [],
  };
}

export function LanguagesSection({ form }: { form: ProfileFormApi }) {
  const [filter, setFilter] = useState('');

  const query = filter.trim().toLowerCase();

  return (
    <form.Subscribe selector={(s) => s.values}>
      {(values) => {
        const profile = values as ProfessionalProfile;
        const visibleIndices = profile.languages
          .map((_, index) => index)
          .filter((index) => {
            if (query === '') {
              return true;
            }
            const language = profile.languages[index];
            if (!language) {
              return false;
            }
            return language.name.toLowerCase().includes(query);
          });
        const visibleCount = visibleIndices.length;

        return (
          <>
            <CardHeader>
              <div className="flex items-baseline gap-2">
                <CardTitle>Languages</CardTitle>
                <span className="text-sm text-muted-foreground">
                  {visibleCount === 1 ? '1 language' : `${visibleCount} languages`}
                </span>
              </div>
              <CardDescription>Languages extracted from your sources.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <LanguagesSectionBody
                form={form}
                profile={profile}
                filter={filter}
                setFilter={setFilter}
                visibleIndices={visibleIndices}
              />
            </CardContent>
          </>
        );
      }}
    </form.Subscribe>
  );
}

function LanguagesSectionBody({
  form,
  profile,
  filter,
  setFilter,
  visibleIndices,
}: {
  form: ProfileFormApi;
  profile: ProfessionalProfile;
  filter: string;
  setFilter: (value: string) => void;
  visibleIndices: number[];
}) {
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);

  return (
    <>
      <Input
        placeholder="Filter languages…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />

      <form.Field name="languages" mode="array">
        {(field) => (
          <div className="flex flex-col gap-3">
            {profile.languages.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No languages yet. Add an entry or run extraction.
              </p>
            ) : (
              <ArrayEntryGroup>
                {visibleIndices.map((actualIndex) => {
                  const languageId = profile.languages[actualIndex]?.id ?? String(actualIndex);
                  return (
                    <form.Field key={languageId} name={`languages[${actualIndex}]`}>
                      {(entry) => {
                        const language = entry.state.value;
                        return (
                          <ArrayEntryRow
                            title={language.name || 'New language'}
                            meta={language.level ? LEVEL_LABELS[language.level] : '—'}
                            hasError={entry.state.meta.isTouched && !entry.state.meta.isValid}
                            onRemove={() => field.removeValue(actualIndex)}
                            removeLabel={`Remove ${language.name || 'language'}`}
                            defaultOpen={language.id === lastAddedId}
                          >
                            <form.Field name={`languages[${actualIndex}].name`}>
                              {(leaf) => (
                                <div className="sm:col-span-6">
                                  <Field>
                                    <Label htmlFor={leaf.name}>Language</Label>
                                    <Input
                                      id={leaf.name}
                                      value={leaf.state.value}
                                      autoFocus={language.id === lastAddedId}
                                      onChange={(e) => leaf.handleChange(e.target.value)}
                                      onBlur={leaf.handleBlur}
                                    />
                                    <FieldError errors={leaf.state.meta.errors} />
                                  </Field>
                                </div>
                              )}
                            </form.Field>

                            <form.Field name={`languages[${actualIndex}].level`}>
                              {(leaf) => (
                                <div className="sm:col-span-6">
                                  <Field>
                                    <Label htmlFor={leaf.name}>Level</Label>
                                    <Select
                                      value={leaf.state.value ?? ''}
                                      onValueChange={(value) =>
                                        leaf.handleChange(
                                          value === '' ? null : (value as Language['level']),
                                        )
                                      }
                                    >
                                      <SelectTrigger id={leaf.name} className="w-full">
                                        <SelectValue placeholder="Level" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="">—</SelectItem>
                                        {LANGUAGE_LEVELS.map((level) => (
                                          <SelectItem key={level} value={level}>
                                            {LEVEL_LABELS[level]}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <FieldError errors={leaf.state.meta.errors} />
                                  </Field>
                                </div>
                              )}
                            </form.Field>
                          </ArrayEntryRow>
                        );
                      }}
                    </form.Field>
                  );
                })}
              </ArrayEntryGroup>
            )}

            <Button
              type="button"
              variant="outline"
              className="w-full border-dashed"
              onClick={() => {
                const next = emptyLanguage();
                field.pushValue(next);
                setLastAddedId(next.id);
                setFilter('');
              }}
            >
              Add language
            </Button>
          </div>
        )}
      </form.Field>
    </>
  );
}
