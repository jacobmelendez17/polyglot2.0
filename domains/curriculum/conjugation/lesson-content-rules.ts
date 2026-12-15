/**
 * The rules for one conjugation lesson's authored content (spec 28 §8, §16.3),
 * as pure functions: no database, no framework, nothing that cannot run in a
 * browser. The Admin service enforces them and the Admin editor shows them,
 * from this one file, so a screen can never say "ready to publish" about a
 * lesson the server would refuse.
 *
 * What a lesson is made of, and where each part comes from:
 *
 * - **Authored here** — the explanations, the example sentences with their
 *   translations, the common mistakes and the usage notes (§8.3). Plain text:
 *   nothing an administrator types is ever treated as markup.
 * - **Derived from the verb, never authored** — the chart, the subject forms
 *   and the stem-and-ending breakdown. They come from the teaching verb's own
 *   published forms (`lesson-presentation.ts`), so a lesson cannot disagree with
 *   the forms the quiz will ask for.
 * - **Not here** — pronunciation audio. There is no media storage to reference
 *   yet, so the lesson plays each form with the shared pronunciation control.
 *
 * Saving only needs well-formed text, so a lesson can be written a section at a
 * time; publishing needs the sections a learner cannot do without. "Never
 * publish a guess" applies as it does to forms: nothing here writes a lesson on
 * an administrator's behalf.
 */

import { z } from "zod";

import type { ConjugationLessonKind as StoredConjugationLessonKind } from "@/db/schema";

import {
  findConjugationTense,
  findRegularGroup,
  getConjugationConfig,
} from "./conjugation-config";

export const CONJUGATION_LESSON_KINDS = [
  "shared",
  "irregular",
] as const satisfies readonly StoredConjugationLessonKind[];
export type ConjugationLessonKind = (typeof CONJUGATION_LESSON_KINDS)[number];

/**
 * Where a lesson stands (spec 28 §16.5: "The administrative interface should
 * communicate incomplete conjugation coverage"). The same five words as a
 * verb's conjugation, for the same reasons.
 */
export const CONJUGATION_LESSON_COVERAGE_STATUSES = [
  "missing",
  "pending",
  "published",
  "changes_pending",
  "archived",
] as const;
export type ConjugationLessonCoverageStatus =
  (typeof CONJUGATION_LESSON_COVERAGE_STATUSES)[number];

/** The most a request may carry, and so the most a lesson may hold. Every bound is for the person reading, not only the server. */
export const CONJUGATION_LESSON_LIMITS = {
  tenseUsage: 2000,
  explanation: 4000,
  /** Stem changes, spelling changes, irregular endings, similar patterns. */
  detail: 1000,
  sentence: 240,
  translation: 240,
  /** One common mistake or usage note. */
  listItem: 300,
  exampleCount: 8,
  listCount: 8,
} as const;

/** The longest reason an Admin may give when archiving a lesson. */
export const CONJUGATION_LESSON_ARCHIVE_REASON_MAX = 200;

export type ConjugationLessonExample = {
  /** The example sentence, in the language being studied. */
  sentence: string;
  /** Its English translation (spec 28 §8.3: "Example sentences" and "English translations"). */
  translation: string;
};

/**
 * Everything an administrator edits for one lesson. Also the shape of the live
 * content and of an unpublished draft: a whole snapshot each time, so applying a
 * draft is a replacement and never a merge.
 *
 * Empty text is `null`, never `""`, so "nothing written" has one spelling.
 */
export type ConjugationLessonContent = {
  /** When this tense is used (§8.3 "Explanation of tense usage"). */
  tenseUsage: string | null;
  /** A shared lesson: how the endings work (§8.3 "Explanation of conjugation rules"). An irregular lesson: what makes the verb irregular (§8.2). */
  explanation: string | null;
  examples: ConjugationLessonExample[];
  /** §8.3 "Common mistakes". */
  commonMistakes: string[];
  /** §8.3 "Relevant usage notes and exceptions". */
  usageNotes: string[];
  /** Irregular lessons only (§8.2): the stem changes. */
  stemChanges: string | null;
  /** Irregular lessons only: the spelling changes. */
  spellingChanges: string | null;
  /** Irregular lessons only: the irregular endings. */
  irregularEndings: string | null;
  /** Irregular lessons only: similarities to previously learned patterns. */
  similarPatterns: string | null;
};

export type ConjugationLessonField = keyof ConjugationLessonContent;

export const EMPTY_CONJUGATION_LESSON_CONTENT: ConjugationLessonContent = {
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

/** The text fields written as paragraphs, with the longest each may be. */
const PARAGRAPH_FIELD_LIMITS = {
  tenseUsage: CONJUGATION_LESSON_LIMITS.tenseUsage,
  explanation: CONJUGATION_LESSON_LIMITS.explanation,
  stemChanges: CONJUGATION_LESSON_LIMITS.detail,
  spellingChanges: CONJUGATION_LESSON_LIMITS.detail,
  irregularEndings: CONJUGATION_LESSON_LIMITS.detail,
  similarPatterns: CONJUGATION_LESSON_LIMITS.detail,
} as const satisfies Partial<Record<ConjugationLessonField, number>>;
type ParagraphField = keyof typeof PARAGRAPH_FIELD_LIMITS;

const PARAGRAPH_FIELDS = Object.keys(
  PARAGRAPH_FIELD_LIMITS,
) as ParagraphField[];
const LIST_FIELDS = ["commonMistakes", "usageNotes"] as const;

/** The sections that only an irregular lesson has (§8.2). */
export const CONJUGATION_LESSON_IRREGULAR_ONLY_FIELDS = [
  "stemChanges",
  "spellingChanges",
  "irregularEndings",
  "similarPatterns",
] as const satisfies readonly ConjugationLessonField[];

/** The persisted content's shape, checked when it is read back — a hand-edited row fails loudly instead of being half-shown to a learner. */
export const conjugationLessonContentSchema = z
  .object({
    tenseUsage: z.string().nullable(),
    explanation: z.string().nullable(),
    examples: z.array(
      z.object({ sentence: z.string(), translation: z.string() }).strict(),
    ),
    commonMistakes: z.array(z.string()),
    usageNotes: z.array(z.string()),
    stemChanges: z.string().nullable(),
    spellingChanges: z.string().nullable(),
    irregularEndings: z.string().nullable(),
    similarPatterns: z.string().nullable(),
  })
  .strict();

export type ConjugationLessonIssueCode =
  | "unsupported_language"
  | "unsupported_tense"
  | "unsupported_group"
  | "text_too_long"
  | "too_many_items"
  | "item_too_long"
  | "example_incomplete"
  | "irregular_only_section"
  | "missing_tense_usage"
  | "missing_explanation"
  | "missing_example";

export type ConjugationLessonIssue = {
  code: ConjugationLessonIssueCode;
  /** The section the issue is about, when it is about one. */
  field?: ConjugationLessonField;
  /** Which example, mistake or note (from 0), when it is about one. */
  index?: number;
  /** A sentence written for the person editing, naming the section as the editor does. */
  message: string;
};

/**
 * What a section is called on screen and in a message. The explanation is two
 * different sections to the person writing it, so the name follows the kind.
 */
export function lessonFieldLabel(
  kind: ConjugationLessonKind,
  field: ConjugationLessonField,
): string {
  switch (field) {
    case "tenseUsage":
      return "When this tense is used";
    case "explanation":
      return kind === "shared"
        ? "How the endings work"
        : "What makes it irregular";
    case "examples":
      return "Examples";
    case "commonMistakes":
      return "Common mistakes";
    case "usageNotes":
      return "Usage notes and exceptions";
    case "stemChanges":
      return "Stem changes";
    case "spellingChanges":
      return "Spelling changes";
    case "irregularEndings":
      return "Irregular endings";
    case "similarPatterns":
      return "Similar patterns you already know";
  }
}

/**
 * Cleans a paragraph: Unicode-normalized (NFC), line endings made `\n`,
 * control characters dropped, trailing spaces removed from each line, and runs
 * of blank lines reduced to one — so a pasted block keeps its paragraphs and
 * nothing else.
 */
export function normalizeLessonParagraph(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Cleans a one-line text (a sentence, a translation, one note): paragraphs collapse into single spaces. */
export function normalizeLessonLine(text: string): string {
  return normalizeLessonParagraph(text).replace(/\s+/g, " ").trim();
}

/**
 * Cleans content for saving: every text is normalized, a blank section is
 * "nothing written", a blank item in a list is dropped, and an example with
 * neither half written is dropped. It does **not** decide whether the content
 * is acceptable — that is {@link validateLessonContent}'s job, and a text that
 * is still wrong after cleaning (too long) is left as it is so the message can
 * say so. An example with only one half written is kept, so it can be named.
 */
export function normalizeLessonContent(
  content: ConjugationLessonContent,
): ConjugationLessonContent {
  const paragraph = (text: string | null): string | null => {
    const cleaned = text === null ? "" : normalizeLessonParagraph(text);
    return cleaned === "" ? null : cleaned;
  };
  const lines = (items: readonly string[]): string[] =>
    items.map(normalizeLessonLine).filter((item) => item !== "");

  return {
    tenseUsage: paragraph(content.tenseUsage),
    explanation: paragraph(content.explanation),
    examples: content.examples
      .map((example) => ({
        sentence: normalizeLessonLine(example.sentence),
        translation: normalizeLessonLine(example.translation),
      }))
      .filter(
        (example) => example.sentence !== "" || example.translation !== "",
      ),
    commonMistakes: lines(content.commonMistakes),
    usageNotes: lines(content.usageNotes),
    stemChanges: paragraph(content.stemChanges),
    spellingChanges: paragraph(content.spellingChanges),
    irregularEndings: paragraph(content.irregularEndings),
    similarPatterns: paragraph(content.similarPatterns),
  };
}

/** Whether two contents are the same once normalized — what decides that a save changed nothing. */
export function lessonContentsEqual(
  a: ConjugationLessonContent,
  b: ConjugationLessonContent,
): boolean {
  return (
    JSON.stringify(normalizeLessonContent(a)) ===
    JSON.stringify(normalizeLessonContent(b))
  );
}

/** The lesson a target names: the language and tense it is in, and which of the two shapes it is. */
export type ConjugationLessonValidationTarget = {
  kind: ConjugationLessonKind;
  languageCode: string;
  tenseCode: string;
  /** A shared lesson's regular group. */
  groupCode?: string;
};

/**
 * What is wrong with this content, for saving or for publishing.
 *
 * - `"save"` needs the content to be *well formed*: nothing over its limit, an
 *   example with both halves, and no irregular-only section in a shared lesson.
 *   A lesson may be incomplete — that is how one is written.
 * - `"publish"` adds the sections a learner cannot do without: a shared lesson
 *   needs when the tense is used, how the endings work and one example; an
 *   irregular lesson needs what makes the verb irregular and one example.
 *
 * The content is expected to be normalized already
 * ({@link normalizeLessonContent}).
 */
export function validateLessonContent(
  content: ConjugationLessonContent,
  target: ConjugationLessonValidationTarget,
  purpose: "save" | "publish",
): ConjugationLessonIssue[] {
  const config = getConjugationConfig(target.languageCode);
  if (!config) {
    return [
      {
        code: "unsupported_language",
        message: "Grammar Practice doesn't support this language yet.",
      },
    ];
  }
  if (!findConjugationTense(config, target.tenseCode)) {
    return [
      {
        code: "unsupported_tense",
        message: "This language has no such tense in Grammar Practice.",
      },
    ];
  }
  if (
    target.kind === "shared" &&
    (!target.groupCode || !findRegularGroup(config, target.groupCode))
  ) {
    return [
      {
        code: "unsupported_group",
        message: "This language has no such regular verb group.",
      },
    ];
  }

  const issues: ConjugationLessonIssue[] = [];
  const label = (field: ConjugationLessonField) =>
    lessonFieldLabel(target.kind, field);

  for (const field of PARAGRAPH_FIELDS) {
    const text = content[field];
    if (text !== null && text.length > PARAGRAPH_FIELD_LIMITS[field]) {
      issues.push({
        code: "text_too_long",
        field,
        message: `${label(field)} can be at most ${PARAGRAPH_FIELD_LIMITS[field]} characters.`,
      });
    }
  }

  if (content.examples.length > CONJUGATION_LESSON_LIMITS.exampleCount) {
    issues.push({
      code: "too_many_items",
      field: "examples",
      message: `At most ${CONJUGATION_LESSON_LIMITS.exampleCount} examples.`,
    });
  }
  content.examples.forEach((example, index) => {
    const position = index + 1;
    if (example.sentence === "" || example.translation === "") {
      issues.push({
        code: "example_incomplete",
        field: "examples",
        index,
        message: `Example ${position}: write both the sentence and its English translation, or remove it.`,
      });
    }
    if (
      example.sentence.length > CONJUGATION_LESSON_LIMITS.sentence ||
      example.translation.length > CONJUGATION_LESSON_LIMITS.translation
    ) {
      issues.push({
        code: "item_too_long",
        field: "examples",
        index,
        message: `Example ${position}: the sentence and the translation can each be at most ${CONJUGATION_LESSON_LIMITS.sentence} characters.`,
      });
    }
  });

  for (const field of LIST_FIELDS) {
    const items = content[field];
    if (items.length > CONJUGATION_LESSON_LIMITS.listCount) {
      issues.push({
        code: "too_many_items",
        field,
        message: `${label(field)}: at most ${CONJUGATION_LESSON_LIMITS.listCount} items.`,
      });
    }
    items.forEach((item, index) => {
      if (item.length > CONJUGATION_LESSON_LIMITS.listItem) {
        issues.push({
          code: "item_too_long",
          field,
          index,
          message: `${label(field)}, item ${index + 1}: at most ${CONJUGATION_LESSON_LIMITS.listItem} characters.`,
        });
      }
    });
  }

  if (target.kind === "shared") {
    for (const field of CONJUGATION_LESSON_IRREGULAR_ONLY_FIELDS) {
      if (content[field] !== null) {
        issues.push({
          code: "irregular_only_section",
          field,
          message: `“${label(field)}” belongs to an irregular verb's own lesson. Remove it from this shared lesson.`,
        });
      }
    }
  }

  if (purpose === "publish") {
    if (target.kind === "shared" && content.tenseUsage === null) {
      issues.push({
        code: "missing_tense_usage",
        field: "tenseUsage",
        message: `${label("tenseUsage")}: write it before publishing.`,
      });
    }
    if (content.explanation === null) {
      issues.push({
        code: "missing_explanation",
        field: "explanation",
        message: `${label("explanation")}: write it before publishing.`,
      });
    }
    if (content.examples.length === 0) {
      issues.push({
        code: "missing_example",
        field: "examples",
        message: "Add at least one example sentence before publishing.",
      });
    }
  }

  return issues;
}

/** Whether nothing at all has been written — a new lesson, as opposed to an unpublished one. */
export function isLessonContentEmpty(
  content: ConjugationLessonContent,
): boolean {
  return lessonContentsEqual(content, EMPTY_CONJUGATION_LESSON_CONTENT);
}

/* ------------------------------------------------------------------------ */
/* Addressing a lesson                                                      */
/* ------------------------------------------------------------------------ */

/**
 * What an administrator or a learner means by "the lesson at this address": a
 * shared lesson is a regular group (`ar`), an irregular lesson is a verb (its
 * learning item). The tense travels beside it, never inside it.
 */
export type ConjugationLessonAddress =
  | { kind: "shared"; groupCode: string }
  | { kind: "irregular"; learningItemId: string };

/** The same permissive UUID shape the rest of the codebase accepts: seeded fixture ids are not all RFC 4122 versions. */
const UUID_LIKE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The lesson a path segment names, or `null`. A group code is never a UUID and
 * a UUID is never a group code, so one segment can carry either; anything else
 * — including a group the language does not have — names nothing.
 */
export function parseLessonKey(
  languageCode: string,
  key: string,
): ConjugationLessonAddress | null {
  const config = getConjugationConfig(languageCode);
  if (!config) return null;
  if (findRegularGroup(config, key)) return { kind: "shared", groupCode: key };
  if (UUID_LIKE.test(key)) {
    return { kind: "irregular", learningItemId: key.toLowerCase() };
  }
  return null;
}

/** The inverse of {@link parseLessonKey}. */
export function formatLessonKey(address: ConjugationLessonAddress): string {
  return address.kind === "shared" ? address.groupCode : address.learningItemId;
}
