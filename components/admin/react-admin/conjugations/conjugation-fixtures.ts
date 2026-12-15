import type {
  AdminConjugationCounts,
  AdminConjugationEditor,
  AdminConjugationPage,
  AdminConjugationRow,
} from "@/domains/admin";

/**
 * Fixtures for the conjugation screens' tests: one verb (`hablar`) and the
 * es-MX chart, shaped exactly as the endpoint answers (the contract's own types,
 * so a fixture that drifts from the contract fails to compile).
 */

export const VERB_ID = "0d6c6fb8-2d7c-4a08-9d3b-7b2bd2a3f0a1";
export const LANGUAGE_ID = "11111111-1111-4111-8111-111111111111";
export const TENSE = {
  code: "present_indicative",
  label: "Present indicative",
};

export const SUBJECTS = [
  { code: "yo", label: "yo" },
  { code: "nosotros", label: "nosotros / nosotras" },
  { code: "tu", label: "tú" },
  { code: "ustedes", label: "ustedes" },
  { code: "el", label: "él / ella / usted" },
  { code: "ellos", label: "ellos / ellas" },
];

/** What the regular rules produce for `hablar`. */
export const HABLAR_RULES: Record<string, string> = {
  yo: "hablo",
  nosotros: "hablamos",
  tu: "hablas",
  ustedes: "hablan",
  el: "habla",
  ellos: "hablan",
};

type Content = AdminConjugationEditor["content"];

export function formsOf(
  forms: Record<string, string>,
  {
    origin = "authored",
    variations = {},
  }: {
    origin?: "generated" | "authored";
    variations?: Record<string, string[]>;
  } = {},
): Content["forms"] {
  return SUBJECTS.filter((subject) => forms[subject.code] !== undefined).map(
    (subject) => ({
      subjectCode: subject.code,
      form: forms[subject.code]!,
      acceptedVariations: variations[subject.code] ?? [],
      origin,
    }),
  );
}

/** A verb nothing has been saved for. */
export function newEditor(
  overrides: Partial<AdminConjugationEditor> = {},
): AdminConjugationEditor {
  return {
    id: VERB_ID,
    verb: {
      languageId: LANGUAGE_ID,
      languageCode: "es-MX",
      term: "hablar",
      meaning: "to speak",
      levelNumber: 2,
      status: "published",
    },
    tense: TENSE,
    subjects: SUBJECTS,
    record: null,
    content: { classification: null, explanation: null, forms: [] },
    live: null,
    generation: { status: "available", forms: HABLAR_RULES },
    readiness: { ready: false, issues: [] },
    ...overrides,
  };
}

/** Saved from the rules, never published: ready for an Admin. */
export function pendingEditor(
  overrides: Partial<AdminConjugationEditor> = {},
): AdminConjugationEditor {
  return newEditor({
    record: { status: "pending", version: 1, hasDraft: false },
    content: {
      classification: "regular",
      explanation: null,
      forms: formsOf(HABLAR_RULES, { origin: "generated" }),
    },
    readiness: { ready: true, issues: [] },
    ...overrides,
  });
}

/** Live, with nothing waiting. */
export function liveEditor(
  overrides: Partial<AdminConjugationEditor> = {},
): AdminConjugationEditor {
  return pendingEditor({
    record: { status: "published", version: 2, hasDraft: false },
    readiness: { ready: false, issues: [] },
    ...overrides,
  });
}

/** Live, with an unpublished edit that changes `yo` and the classification. */
export function draftEditor(
  overrides: Partial<AdminConjugationEditor> = {},
): AdminConjugationEditor {
  const live = {
    classification: "regular" as const,
    explanation: null,
    forms: formsOf(HABLAR_RULES, { origin: "generated" }),
  };
  return liveEditor({
    record: { status: "published", version: 3, hasDraft: true },
    content: {
      classification: "irregular",
      explanation: "A note.",
      forms: formsOf({ ...HABLAR_RULES, yo: "hablé" }),
    },
    live,
    readiness: { ready: true, issues: [] },
    ...overrides,
  });
}

export function archivedEditor(
  overrides: Partial<AdminConjugationEditor> = {},
): AdminConjugationEditor {
  return pendingEditor({
    record: { status: "archived", version: 4, hasDraft: false },
    readiness: { ready: false, issues: [] },
    ...overrides,
  });
}

/* -------------------------------------------------------------------------- */
/* The coverage list                                                          */
/* -------------------------------------------------------------------------- */

export const COUNTS: AdminConjugationCounts = {
  missing: 4,
  pending: 2,
  published: 10,
  changes_pending: 1,
  archived: 3,
};

export function verbRow(
  n: number,
  overrides: Partial<AdminConjugationRow> = {},
): AdminConjugationRow {
  return {
    id: `90000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    term: `verbo ${n}`,
    meaning: `to verb ${n}`,
    levelNumber: 1,
    coverage: "published",
    classification: "regular",
    formCount: 6,
    ...overrides,
  };
}

export function coveragePage(
  items: AdminConjugationRow[],
  extra: Partial<AdminConjugationPage> = {},
): AdminConjugationPage {
  return {
    items,
    total: items.length,
    counts: COUNTS,
    tense: TENSE,
    tenses: [TENSE],
    subjectCount: 6,
    ...extra,
  };
}
