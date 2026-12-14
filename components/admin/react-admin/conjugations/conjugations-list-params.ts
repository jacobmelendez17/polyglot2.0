import {
  CONJUGATION_COVERAGE_STATUSES,
  type ConjugationCoverageStatus,
} from "@/domains/curriculum/conjugation";
import {
  CONJUGATION_LIST_PAGE_SIZE,
  CONJUGATION_SEARCH_MAX,
} from "@/domains/admin";

import type { OffsetListCodec } from "../use-offset-list";

/**
 * The conjugation coverage list's state, and how it maps to and from the page's
 * real URL (spec 28 Unit 2). The URL is the single source of truth — a filtered
 * list is bookmarkable and survives a refresh — so nothing here lives in React
 * Admin's own router or store.
 *
 * Serialized order: `language, tense, level, coverage, search`, then `offset`.
 */

export type ConjugationListFilters = {
  /** Always present: the list is read one language at a time. */
  language: string;
  /**
   * The tense the list is about: the address's when the language offers it,
   * otherwise the language's first. Absent only when there is no language.
   */
  tense?: string;
  level?: string;
  coverage?: ConjugationCoverageStatus;
  search?: string;
};

export type ConjugationListLookups = {
  /** Each language, with the tenses Grammar Practice offers for it. */
  languages: ReadonlyArray<{
    id: string;
    tenses: ReadonlyArray<{ code: string }>;
  }>;
  /** The selected language's levels — never another language's. */
  levels: ReadonlyArray<{ id: string }>;
};

type ParamsLike = { get(name: string): string | null };

function oneOf<T extends string>(
  allowed: readonly T[],
  value: string | null | undefined,
): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** A search as the endpoint takes it: trimmed, bounded, and absent when blank. */
function searchOf(value: unknown): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return text === "" ? undefined : text.slice(0, CONJUGATION_SEARCH_MAX).trim();
}

/**
 * Reads the list's state out of a URL's search params, discarding anything it
 * cannot honour.
 *
 * - An unknown or missing `language` falls back to the first language.
 * - A `tense` the selected language does not offer falls back to the language's
 *   first, so the list always says which tense it is about.
 * - A `coverage` outside its whitelist, or a `level` that is not one of the
 *   selected language's, is dropped.
 * - `search` is trimmed and cut to the length the endpoint accepts.
 * - `offset` is rounded down to a whole page and never negative.
 */
export function parseConjugationListParams(
  params: ParamsLike,
  lookups: ConjugationListLookups,
): { filters: ConjugationListFilters; offset: number } {
  const requestedLanguage = params.get("language");
  const selected =
    lookups.languages.find((l) => l.id === requestedLanguage) ??
    lookups.languages[0];
  const language = selected?.id ?? "";

  const tense = params.get("tense");
  const level = params.get("level");

  const parsedOffset = Number.parseInt(params.get("offset") ?? "0", 10);
  const offset =
    Number.isFinite(parsedOffset) && parsedOffset > 0
      ? parsedOffset - (parsedOffset % CONJUGATION_LIST_PAGE_SIZE)
      : 0;

  return {
    filters: {
      language,
      tense: selected?.tenses.some((t) => t.code === tense)
        ? (tense as string)
        : selected?.tenses[0]?.code,
      level: lookups.levels.some((l) => l.id === level)
        ? (level as string)
        : undefined,
      coverage: oneOf(CONJUGATION_COVERAGE_STATUSES, params.get("coverage")),
      search: searchOf(params.get("search")),
    },
    offset,
  };
}

/** The canonical query string for a list state. Empty values are omitted; the order is fixed. */
export function serializeConjugationListParams(
  filters: ConjugationListFilters,
  offset?: number,
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.language) params.set("language", filters.language);
  if (filters.tense) params.set("tense", filters.tense);
  if (filters.level) params.set("level", filters.level);
  if (filters.coverage) params.set("coverage", filters.coverage);
  if (filters.search) params.set("search", filters.search);
  if (offset && offset > 0) params.set("offset", String(offset));
  return params;
}

/**
 * Applies a filter edit from the filter form to the previous filters.
 *
 * Changing **language** clears tense and level (they belong to the old one; the
 * tense then falls back to the new language's first when the address is read).
 * The tense is not always an input of the form — it is offered only when the
 * language has more than one — so an edit that does not name it keeps it. The
 * offset is never carried over: it only means something under the filters that
 * produced it.
 */
export function applyConjugationFilterChange(
  previous: ConjugationListFilters,
  requested: Record<string, unknown>,
): ConjugationListFilters {
  const language = str(requested.language) ?? previous.language;
  const languageChanged = language !== previous.language;

  return {
    language,
    tense: languageChanged
      ? undefined
      : (str(requested.tense) ?? previous.tense),
    level: languageChanged ? undefined : str(requested.level),
    coverage: oneOf(CONJUGATION_COVERAGE_STATUSES, str(requested.coverage)),
    search: searchOf(requested.search),
  };
}

/** Whether any filter that narrows the list is in effect — which decides between "nothing yet" and "nothing matches". */
export function hasActiveConjugationFilters(
  filters: ConjugationListFilters,
): boolean {
  return Boolean(filters.level || filters.coverage || filters.search);
}

export function conjugationListCodec(
  lookups: ConjugationListLookups,
): OffsetListCodec<ConjugationListFilters> {
  return {
    parse: (params) => parseConjugationListParams(params, lookups),
    serialize: serializeConjugationListParams,
    applyChange: applyConjugationFilterChange,
  };
}
