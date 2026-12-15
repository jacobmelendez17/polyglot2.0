import type {
  AdminConjugationLessonEditor,
  AdminConjugationLessonList,
} from "@/domains/admin";

/**
 * Fixtures for the lesson screens' tests, shaped exactly as the endpoints
 * answer (the contract's own types, so a fixture that drifts from the contract
 * fails to compile): the shared `-AR` lesson, and `tener`'s own.
 */

export const LANGUAGE_ID = "11111111-1111-4111-8111-111111111111";
export const TENER_ID = "0d6c6fb8-2d7c-4a08-9d3b-7b2bd2a3f0a1";
export const TENSE = {
  code: "present_indicative",
  label: "Present indicative",
};

type Content = AdminConjugationLessonEditor["content"];

export const EMPTY_CONTENT: Content = {
  tenseUsage: null,
  explanation: null,
  examples: [],
  commonMistakes: [],
  usageNotes: [],
  stemChanges: null,
  spellingChanges: null,
  irregularEndings: null,
  similarPatterns: null,
};

export function content(overrides: Partial<Content> = {}): Content {
  return { ...EMPTY_CONTENT, ...overrides };
}

/** A shared lesson written in full: everything publishing needs. */
export const WRITTEN_SHARED: Content = content({
  tenseUsage: "Use the present for what is true now or happens regularly.",
  explanation: "Drop -ar and add the ending for the subject.",
  examples: [
    { sentence: "Yo hablo español.", translation: "I speak Spanish." },
  ],
  commonMistakes: ["Forgetting the -s on tú forms."],
  usageNotes: ["Subject pronouns are often left out."],
});

/** An irregular lesson written in full. */
export const WRITTEN_IRREGULAR: Content = content({
  explanation: "Tener changes its stem in some forms and has an irregular yo.",
  stemChanges: "e → ie in tú, él and ustedes.",
  examples: [
    { sentence: "Tengo dos hermanos.", translation: "I have two siblings." },
  ],
});

const AR_ENDINGS = [
  { subjectCode: "yo", subjectLabel: "yo", ending: "o" },
  {
    subjectCode: "nosotros",
    subjectLabel: "nosotros / nosotras",
    ending: "amos",
  },
  { subjectCode: "tu", subjectLabel: "tú", ending: "as" },
  { subjectCode: "ustedes", subjectLabel: "ustedes", ending: "an" },
  { subjectCode: "el", subjectLabel: "él / ella / usted", ending: "a" },
  { subjectCode: "ellos", subjectLabel: "ellos / ellas", ending: "an" },
];

type Base = Omit<
  AdminConjugationLessonEditor,
  "record" | "content" | "live" | "readiness"
>;

const SHARED_BASE: Base = {
  key: "ar",
  kind: "shared",
  title: "Regular -AR verbs · Present indicative",
  languageId: LANGUAGE_ID,
  languageCode: "es-MX",
  tense: TENSE,
  group: { code: "ar", label: "-AR" },
  verb: null,
  reference: { kind: "endings", endings: AR_ENDINGS },
};

const IRREGULAR_BASE: Base = {
  key: TENER_ID,
  kind: "irregular",
  title: "tener (irregular) · Present indicative",
  languageId: LANGUAGE_ID,
  languageCode: "es-MX",
  tense: TENSE,
  group: null,
  verb: {
    learningItemId: TENER_ID,
    term: "tener",
    meaning: "to have",
    levelNumber: 2,
  },
  reference: {
    kind: "forms",
    forms: [
      {
        subjectCode: "yo",
        subjectLabel: "yo",
        form: "tengo",
        breakdown: {
          lead: "",
          stem: "teng",
          ending: "o",
          followsRegularPattern: false,
        },
      },
      {
        subjectCode: "nosotros",
        subjectLabel: "nosotros / nosotras",
        form: "tenemos",
        breakdown: {
          lead: "",
          stem: "ten",
          ending: "emos",
          followsRegularPattern: true,
        },
      },
    ],
  },
};

const READY: AdminConjugationLessonEditor["readiness"] = {
  ready: true,
  issues: [],
};
const NOT_READY: AdminConjugationLessonEditor["readiness"] = {
  ready: false,
  issues: [
    {
      code: "missing_tense_usage",
      field: "tenseUsage",
      message: "When this tense is used: write it before publishing.",
    },
    {
      code: "missing_explanation",
      field: "explanation",
      message: "How the endings work: write it before publishing.",
    },
    {
      code: "missing_example",
      field: "examples",
      message: "Add at least one example sentence before publishing.",
    },
  ],
};

/** The shared lesson nobody has started. */
export function newSharedEditor(
  overrides: Partial<AdminConjugationLessonEditor> = {},
): AdminConjugationLessonEditor {
  return {
    ...SHARED_BASE,
    record: null,
    content: EMPTY_CONTENT,
    live: null,
    // Nothing is written, so nothing is being blocked: the issues appear once there is content.
    readiness: { ready: false, issues: [] },
    ...overrides,
  };
}

/** The shared lesson, saved but not yet published. */
export function pendingSharedEditor(
  overrides: Partial<AdminConjugationLessonEditor> = {},
): AdminConjugationLessonEditor {
  return {
    ...SHARED_BASE,
    record: { status: "pending", version: 1, hasDraft: false },
    content: WRITTEN_SHARED,
    live: null,
    readiness: READY,
    ...overrides,
  };
}

/** The shared lesson, saved with something missing. */
export function incompleteSharedEditor(
  overrides: Partial<AdminConjugationLessonEditor> = {},
): AdminConjugationLessonEditor {
  return pendingSharedEditor({
    content: content({ explanation: "Drop -ar and add the ending." }),
    readiness: NOT_READY,
    ...overrides,
  });
}

/** The shared lesson, live. */
export function publishedSharedEditor(
  overrides: Partial<AdminConjugationLessonEditor> = {},
): AdminConjugationLessonEditor {
  return pendingSharedEditor({
    record: { status: "published", version: 3, hasDraft: false },
    readiness: { ready: false, issues: [] },
    ...overrides,
  });
}

/** The shared lesson, live, with an unpublished edit waiting. */
export function draftedSharedEditor(
  overrides: Partial<AdminConjugationLessonEditor> = {},
): AdminConjugationLessonEditor {
  return publishedSharedEditor({
    record: { status: "published", version: 4, hasDraft: true },
    content: {
      ...WRITTEN_SHARED,
      explanation: "Remove -ar, then add the ending.",
    },
    live: WRITTEN_SHARED,
    readiness: READY,
    ...overrides,
  });
}

/** `tener`'s own lesson, saved. */
export function pendingIrregularEditor(
  overrides: Partial<AdminConjugationLessonEditor> = {},
): AdminConjugationLessonEditor {
  return {
    ...IRREGULAR_BASE,
    record: { status: "pending", version: 1, hasDraft: false },
    content: WRITTEN_IRREGULAR,
    live: null,
    readiness: READY,
    ...overrides,
  };
}

/** The list of shared lessons for a tense. */
export function lessonList(
  overrides: Partial<AdminConjugationLessonList> = {},
): AdminConjugationLessonList {
  return {
    tense: TENSE,
    tenses: [TENSE],
    items: [
      {
        key: "ar",
        title: "Regular -AR verbs · Present indicative",
        coverage: "published",
      },
      {
        key: "er",
        title: "Regular -ER verbs · Present indicative",
        coverage: "pending",
      },
      {
        key: "ir",
        title: "Regular -IR verbs · Present indicative",
        coverage: "missing",
      },
    ],
    ...overrides,
  };
}
