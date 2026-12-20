import type { JobFilterConfig } from '@jobhunter/core/filter/schema';
import { SENIORITY_LEVELS, type SeniorityLevel } from '@jobhunter/core/profile/schema';
import { Button } from '@/components/ui/button';
import {
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { SectionDivider } from '@/components/shared/features/settings/search-config/section';
import { KeywordChipEditor } from './keyword-chip-editor';
import { humanizeSeniority } from './filter-summary';

const NO_CAP = 'none';

const LANGUAGE_RULE_LABEL = "Reject jobs that explicitly require a language you don't accept";

export interface RulesSectionProps {
  readonly draft: JobFilterConfig;
  readonly onChange: (next: JobFilterConfig) => void;
  readonly onResetToDefault: () => void;
  /** True when the draft already equals the accept-all default. */
  readonly resetDisabled: boolean;
  readonly disabled?: boolean;
}

export function RulesSection({
  draft,
  onChange,
  onResetToDefault,
  resetDisabled,
  disabled = false,
}: RulesSectionProps) {
  const update = (patch: Partial<JobFilterConfig>): void => onChange({ ...draft, ...patch });

  return (
    <>
      <CardHeader>
        <CardTitle>Rules</CardTitle>
        <CardDescription>
          Every rule is applied to each job in a fixed order. Nothing is saved until you press Save
          filters.
        </CardDescription>
        <CardAction>
          <Button
            variant="ghost"
            size="sm"
            disabled={resetDisabled || disabled}
            onClick={onResetToDefault}
          >
            Reset to default
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <KeywordField
          id="filters-excluded-companies"
          label="Excluded companies"
          description="Jobs from these companies are dropped before anything else."
          placeholder="Add a company and press Enter…"
          values={draft.excludedCompanies}
          disabled={disabled}
          onChange={(values) => update({ excludedCompanies: values })}
        />

        <SectionDivider />

        <KeywordField
          id="filters-title-excluded"
          label="Title — excluded keywords"
          description="A job is rejected when its title contains any of these."
          placeholder="Add a title keyword to exclude and press Enter…"
          values={draft.title.excludedKeywords}
          disabled={disabled}
          onChange={(values) => update({ title: { ...draft.title, excludedKeywords: values } })}
        />
        <KeywordField
          id="filters-title-required"
          label="Title — required any keywords"
          description="When this list is not empty, a title must match at least one — otherwise the job is rejected."
          placeholder="Add a title keyword to require and press Enter…"
          values={draft.title.requiredAnyKeywords}
          disabled={disabled}
          onChange={(values) => update({ title: { ...draft.title, requiredAnyKeywords: values } })}
        />

        <SectionDivider />

        <KeywordField
          id="filters-description-excluded"
          label="Description — excluded keywords"
          description="A job is rejected when its description contains any of these."
          placeholder="Add a description keyword to exclude and press Enter…"
          values={draft.description.excludedKeywords}
          disabled={disabled}
          onChange={(values) =>
            update({ description: { ...draft.description, excludedKeywords: values } })
          }
        />
        <KeywordField
          id="filters-description-required"
          label="Description — required any keywords"
          description="When this list is not empty, a description must match at least one — otherwise the job is rejected."
          placeholder="Add a description keyword to require and press Enter…"
          values={draft.description.requiredAnyKeywords}
          disabled={disabled}
          onChange={(values) =>
            update({ description: { ...draft.description, requiredAnyKeywords: values } })
          }
        />

        <SectionDivider />

        <div className="flex flex-col gap-2">
          <Label htmlFor="filters-seniority">Maximum seniority</Label>
          <Select
            value={draft.seniority.maximum ?? NO_CAP}
            onValueChange={(value) =>
              update({
                seniority: { maximum: value === NO_CAP ? null : (value as SeniorityLevel) },
              })
            }
          >
            <SelectTrigger id="filters-seniority" className="w-full" disabled={disabled}>
              <SelectValue placeholder="No cap" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CAP}>No cap</SelectItem>
              {SENIORITY_LEVELS.map((level) => (
                <SelectItem key={level} value={level}>
                  {humanizeSeniority(level)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Jobs detected above this level are rejected. Titles without a seniority signal are never
            rejected.
          </p>
        </div>

        <SectionDivider />

        <KeywordField
          id="filters-accepted-languages"
          label="Accepted languages"
          description="Languages you can work in — enter them in lowercase (english, dutch) so they match what job descriptions ask for."
          placeholder="Add a language and press Enter…"
          values={draft.languages.accepted}
          disabled={disabled}
          onChange={(values) => update({ languages: { ...draft.languages, accepted: values } })}
        />

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Switch
              aria-label={LANGUAGE_RULE_LABEL}
              checked={draft.languages.rejectWhenExplicitlyRequiresOtherLanguage}
              disabled={disabled || draft.languages.accepted.length === 0}
              onCheckedChange={(checked) =>
                update({
                  languages: {
                    ...draft.languages,
                    rejectWhenExplicitlyRequiresOtherLanguage: checked,
                  },
                })
              }
            />
            <span className="text-sm font-medium">{LANGUAGE_RULE_LABEL}</span>
          </div>
          {draft.languages.accepted.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Add at least one accepted language to turn this on.
            </p>
          )}
        </div>
      </CardContent>
    </>
  );
}

function KeywordField({
  id,
  label,
  description,
  placeholder,
  values,
  disabled,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly placeholder: string;
  readonly values: readonly string[];
  readonly disabled: boolean;
  readonly onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <p className="text-xs text-muted-foreground">{description}</p>
      <KeywordChipEditor
        inputId={id}
        label={label}
        values={values}
        onChange={onChange}
        addPlaceholder={placeholder}
        disabled={disabled}
      />
    </div>
  );
}
