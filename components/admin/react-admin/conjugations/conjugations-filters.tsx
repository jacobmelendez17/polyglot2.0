"use client";

import {
  FilterForm,
  SelectInput,
  TextInput,
  required,
  useListContext,
} from "react-admin";

import { COVERAGE_LABELS, COVERAGE_ORDER } from "./conjugation-labels";

export type ConjugationFilterLookups = {
  languages: {
    id: string;
    name: string;
    tenses: { code: string; label: string }[];
  }[];
  /** The selected language's levels. */
  levels: { id: string; levelNumber: number }[];
};

/** Every filter is always shown, never hidden behind an "add filter" menu: this is a small, fixed set an editor scans at a glance. */
const SHARED = { alwaysOn: true, helperText: false, size: "small" } as const;

/** Full width on a phone, a fixed width beside its neighbours from `sm` up. */
const width = (sm: number) => ({ sx: { width: { xs: "100%", sm } } }) as const;

/**
 * The coverage list's filters, as React Admin filter inputs (spec 28 Unit 2): a
 * search by verb or meaning, level, and where the conjugation stands — plus a
 * language switch and a tense switch when there is more than one of either.
 *
 * `FilterForm` reads and writes the surrounding `ListContext`: its values come
 * from the URL (see `useConjugationsList`) and an edit goes back out through
 * `setFilters`, which navigates and returns to the first page. A language switch
 * clears level and tense (enforced in `applyConjugationFilterChange`, not here).
 */
export function ConjugationsFilters({
  languages,
  levels,
}: ConjugationFilterLookups) {
  const { filterValues } = useListContext();
  const tenses =
    languages.find((language) => language.id === filterValues.language)
      ?.tenses ?? [];

  return (
    // `FilterForm` forwards unknown props into react-hook-form's options, not
    // onto the <form>, so the landmark is a wrapper, not an `aria-label`.
    <div role="search" aria-label="Filter conjugations">
      <FilterForm
        filters={[
          <TextInput
            key="search"
            source="search"
            label="Search verbs"
            type="search"
            resettable
            {...SHARED}
            {...width(220)}
          />,
          // Required, so there is no "all languages" option; offered only when
          // there is a choice to make.
          ...(languages.length > 1
            ? [
                <SelectInput
                  key="language"
                  source="language"
                  label="Language"
                  choices={languages}
                  validate={required()}
                  {...SHARED}
                  {...width(150)}
                />,
              ]
            : []),
          ...(tenses.length > 1
            ? [
                <SelectInput
                  key="tense"
                  source="tense"
                  label="Tense"
                  choices={tenses.map((tense) => ({
                    id: tense.code,
                    name: tense.label,
                  }))}
                  validate={required()}
                  {...SHARED}
                  {...width(190)}
                />,
              ]
            : []),
          <SelectInput
            key="level"
            source="level"
            label="Level"
            choices={levels.map((level) => ({
              id: level.id,
              name: `Level ${level.levelNumber}`,
            }))}
            emptyText="All levels"
            {...SHARED}
            {...width(130)}
          />,
          <SelectInput
            key="coverage"
            source="coverage"
            label="Status"
            choices={COVERAGE_ORDER.map((id) => ({
              id,
              name: COVERAGE_LABELS[id],
            }))}
            emptyText="All statuses"
            {...SHARED}
            {...width(170)}
          />,
        ]}
      />
    </div>
  );
}
