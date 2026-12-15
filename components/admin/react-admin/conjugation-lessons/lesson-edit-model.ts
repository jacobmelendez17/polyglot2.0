import {
  CONJUGATION_LESSON_IRREGULAR_ONLY_FIELDS,
  CONJUGATION_LESSON_LIMITS,
  lessonContentsEqual,
  lessonFieldLabel,
  normalizeLessonContent,
  normalizeLessonLine,
  validateLessonContent,
  type ConjugationLessonContent,
  type ConjugationLessonCoverageStatus,
  type ConjugationLessonField,
  type ConjugationLessonKind,
} from "@/domains/curriculum/conjugation";
import type {
  AdminConjugationLessonEditor,
  AdminConjugationLessonSaveRequest,
} from "@/domains/admin";

/**
 * What the lesson editor holds while a person types (spec 28 Unit 4's lesson
 * authoring), and the rules that turn it into a request — as pure functions, so
 * they are stated and tested apart from the screen. The lesson twin of
 * `conjugations/conjugation-edit-model.ts`.
 *
 * The values are text exactly as typed. The *rules* that decide whether that
 * text is acceptable are the domain's (`validateLessonContent`, shared with the
 * server), so a screen can never call something fine that the server would
 * refuse. The server stays the authority: nothing here protects the data.
 */

export type LessonParagraphField =
  | "tenseUsage"
  | "explanation"
  | "stemChanges"
  | "spellingChanges"
  | "irregularEndings"
  | "similarPatterns";

export type LessonListField = "commonMistakes" | "usageNotes";

export type LessonExampleValues = { sentence: string; translation: string };

export type LessonFormValues = Record<LessonParagraphField, string> & {
  examples: LessonExampleValues[];
  commonMistakes: string[];
  usageNotes: string[];
};

/** The values the editor opens with: what the server shows (the open draft when there is one). */
export function readLessonValues(
  editor: AdminConjugationLessonEditor,
): LessonFormValues {
  const { content } = editor;
  return {
    tenseUsage: content.tenseUsage ?? "",
    explanation: content.explanation ?? "",
    stemChanges: content.stemChanges ?? "",
    spellingChanges: content.spellingChanges ?? "",
    irregularEndings: content.irregularEndings ?? "",
    similarPatterns: content.similarPatterns ?? "",
    examples: content.examples.map((example) => ({ ...example })),
    commonMistakes: [...content.commonMistakes],
    usageNotes: [...content.usageNotes],
  };
}

/** The content the values describe, before cleaning: a section left empty is "nothing written". */
export function contentOfLessonValues(
  values: LessonFormValues,
): ConjugationLessonContent {
  const text = (value: string): string | null => (value === "" ? null : value);
  return {
    tenseUsage: text(values.tenseUsage),
    explanation: text(values.explanation),
    examples: values.examples.map((example) => ({ ...example })),
    commonMistakes: [...values.commonMistakes],
    usageNotes: [...values.usageNotes],
    stemChanges: text(values.stemChanges),
    spellingChanges: text(values.spellingChanges),
    irregularEndings: text(values.irregularEndings),
    similarPatterns: text(values.similarPatterns),
  };
}

/** Whether what is typed differs from what the server shows, once both are cleaned the way the server cleans them — so an edit that changes nothing is not "unsaved". */
export function hasUnsavedLessonChanges(
  values: LessonFormValues,
  editor: AdminConjugationLessonEditor,
): boolean {
  return !lessonContentsEqual(contentOfLessonValues(values), editor.content);
}

/** The save command for what is typed. Cleaned as the server will store it. */
export function buildLessonSaveRequest(
  values: LessonFormValues,
  editor: AdminConjugationLessonEditor,
): Omit<AdminConjugationLessonSaveRequest, "idempotencyKey"> {
  return {
    language: editor.languageId,
    tense: editor.tense.code,
    expectedVersion: editor.record?.version ?? null,
    content: normalizeLessonContent(contentOfLessonValues(values)),
  };
}

/* -------------------------------------------------------------------------- */
/* Sections                                                                   */
/* -------------------------------------------------------------------------- */

export type LessonParagraphSection = {
  field: LessonParagraphField;
  label: string;
  /** What to write, said where it is written; includes the limit. */
  hint: string;
  limit: number;
  minRows: number;
};

const IRREGULAR_ONLY = new Set<ConjugationLessonField>(
  CONJUGATION_LESSON_IRREGULAR_ONLY_FIELDS,
);

function describeParagraph(
  kind: ConjugationLessonKind,
  field: LessonParagraphField,
): { hint: string; limit: number; minRows: number } {
  switch (field) {
    case "tenseUsage":
      return {
        hint:
          kind === "shared"
            ? "When speakers use this tense. Required to publish."
            : "Optional. When speakers use this tense.",
        limit: CONJUGATION_LESSON_LIMITS.tenseUsage,
        minRows: 3,
      };
    case "explanation":
      return {
        hint:
          kind === "shared"
            ? "How a regular verb in this group takes its endings. Required to publish."
            : "What makes this verb irregular. Required to publish.",
        limit: CONJUGATION_LESSON_LIMITS.explanation,
        minRows: 4,
      };
    case "stemChanges":
      return {
        hint: "Optional. Which forms change their stem, and how.",
        limit: CONJUGATION_LESSON_LIMITS.detail,
        minRows: 2,
      };
    case "spellingChanges":
      return {
        hint: "Optional. Spelling changes that keep the sound.",
        limit: CONJUGATION_LESSON_LIMITS.detail,
        minRows: 2,
      };
    case "irregularEndings":
      return {
        hint: "Optional. Endings that differ from the regular pattern.",
        limit: CONJUGATION_LESSON_LIMITS.detail,
        minRows: 2,
      };
    case "similarPatterns":
      return {
        hint: "Optional. Verbs that behave the same way, to connect what the learner already knows.",
        limit: CONJUGATION_LESSON_LIMITS.detail,
        minRows: 2,
      };
  }
}

const PARAGRAPH_ORDER: readonly LessonParagraphField[] = [
  "tenseUsage",
  "explanation",
  "stemChanges",
  "spellingChanges",
  "irregularEndings",
  "similarPatterns",
];

/**
 * The text sections the editor offers, in reading order. A shared lesson has no
 * irregular-only sections — they belong to a verb's own lesson — *unless* one
 * already holds text, so a person can see it and clear it (the server refuses to
 * save a shared lesson that has any).
 */
export function lessonParagraphSections(
  kind: ConjugationLessonKind,
  values: LessonFormValues,
): LessonParagraphSection[] {
  return PARAGRAPH_ORDER.filter(
    (field) =>
      kind === "irregular" ||
      !IRREGULAR_ONLY.has(field) ||
      values[field].trim() !== "",
  ).map((field) => ({
    field,
    label: lessonFieldLabel(kind, field),
    ...withLimitNote(describeParagraph(kind, field)),
  }));
}

function withLimitNote(section: {
  hint: string;
  limit: number;
  minRows: number;
}): { hint: string; limit: number; minRows: number } {
  return {
    ...section,
    hint: `${section.hint} Up to ${section.limit} characters.`,
  };
}

/* -------------------------------------------------------------------------- */
/* Problems with what is typed                                                */
/* -------------------------------------------------------------------------- */

export type LessonValueIssues = {
  /** The first problem with each section as a whole. */
  fields: Partial<Record<ConjugationLessonField, string>>;
  /** The first problem with each example, by its row in the form. */
  examples: Record<number, string>;
  /** The first problem with each mistake or note, by its row in the form. */
  items: Record<LessonListField, Record<number, string>>;
  /** Everything wrong, in reading order — what a summary lists. */
  all: string[];
};

/** The rows that are still there once blank ones are dropped, as typed positions: the server's index `k` is the form's row `survivors[k]`. */
function survivingRows<T>(rows: readonly T[], isBlank: (row: T) => boolean) {
  const survivors: number[] = [];
  rows.forEach((row, index) => {
    if (!isBlank(row)) survivors.push(index);
  });
  return survivors;
}

/** The domain numbers rows after blank ones are dropped; the person sees the rows as typed. */
function renumber(
  message: string,
  label: "Example" | "item",
  serverIndex: number,
  formIndex: number,
): string {
  if (serverIndex === formIndex) return message;
  return message.replace(
    `${label} ${serverIndex + 1}`,
    `${label} ${formIndex + 1}`,
  );
}

/**
 * What is wrong with what is typed — exactly the domain's rules for *saving*, so
 * a lesson may be written a section at a time. What stops publishing is the
 * server's own list (`editor.readiness`), shown separately.
 */
export function checkLessonValues(
  values: LessonFormValues,
  editor: AdminConjugationLessonEditor,
): LessonValueIssues {
  const issues: LessonValueIssues = {
    fields: {},
    examples: {},
    items: { commonMistakes: {}, usageNotes: {} },
    all: [],
  };

  const found = validateLessonContent(
    normalizeLessonContent(contentOfLessonValues(values)),
    {
      kind: editor.kind,
      languageCode: editor.languageCode,
      tenseCode: editor.tense.code,
      groupCode: editor.group?.code,
    },
    "save",
  );

  const exampleRows = survivingRows(
    values.examples,
    (example) =>
      normalizeLessonLine(example.sentence) === "" &&
      normalizeLessonLine(example.translation) === "",
  );
  const listRows = {
    commonMistakes: survivingRows(
      values.commonMistakes,
      (item) => normalizeLessonLine(item) === "",
    ),
    usageNotes: survivingRows(
      values.usageNotes,
      (item) => normalizeLessonLine(item) === "",
    ),
  };

  for (const issue of found) {
    let message = issue.message;
    const { field, index } = issue;

    if (field === "examples" && index !== undefined) {
      const row = exampleRows[index] ?? index;
      message = renumber(message, "Example", index, row);
      issues.examples[row] ??= message;
    } else if (
      (field === "commonMistakes" || field === "usageNotes") &&
      index !== undefined
    ) {
      const row = listRows[field][index] ?? index;
      message = renumber(message, "item", index, row);
      issues.items[field][row] ??= message;
    } else if (field) {
      issues.fields[field] ??= message;
    }
    issues.all.push(message);
  }
  return issues;
}

/* -------------------------------------------------------------------------- */
/* Where the lesson stands                                                    */
/* -------------------------------------------------------------------------- */

/** The coverage state the editor's record is in — the list's vocabulary, so the two screens agree. */
export function coverageOfLessonEditor(
  editor: AdminConjugationLessonEditor,
): ConjugationLessonCoverageStatus {
  const { record } = editor;
  if (!record) return "missing";
  if (record.status === "published" && record.hasDraft)
    return "changes_pending";
  return record.status;
}

/**
 * What an open draft would change on publishing, as short lines for a person to
 * check: each section that differs from what learners read now. Empty when
 * there is no draft (or nothing differs).
 */
export function describeLessonDraftChanges(
  editor: AdminConjugationLessonEditor,
): string[] {
  const { live, content, kind } = editor;
  if (!live) return [];
  const label = (field: ConjugationLessonField) =>
    lessonFieldLabel(kind, field);
  const lines: string[] = [];

  for (const field of PARAGRAPH_ORDER) {
    const before = live[field];
    const after = content[field];
    if ((before ?? "") === (after ?? "")) continue;
    lines.push(
      `${label(field)}: ${
        before === null ? "added" : after === null ? "removed" : "changed"
      }`,
    );
  }

  if (JSON.stringify(live.examples) !== JSON.stringify(content.examples)) {
    lines.push(
      live.examples.length === content.examples.length
        ? `${label("examples")}: changed`
        : `${label("examples")}: ${live.examples.length} → ${content.examples.length}`,
    );
  }
  for (const field of ["commonMistakes", "usageNotes"] as const) {
    if (JSON.stringify(live[field]) === JSON.stringify(content[field]))
      continue;
    lines.push(
      live[field].length === content[field].length
        ? `${label(field)}: changed`
        : `${label(field)}: ${live[field].length} → ${content[field].length}`,
    );
  }
  return lines;
}

/** Who a lesson is for, in words — `regular -AR verbs`, or `“tener”` — for the sentences that say what a command does to learners. */
export function describeLessonSubject(
  editor: AdminConjugationLessonEditor,
): string {
  return editor.kind === "shared"
    ? `regular ${editor.group?.label ?? ""} verbs`.replace("  ", " ")
    : `“${editor.verb?.term ?? "this verb"}”`;
}
