import { z } from "zod";

import type { ConjugationLanguageConfig } from "./conjugation-config";

/**
 * What an authored Grammar Practice sentence must be (spec 28 §9, §16; owner
 * decisions 2026-12-15). Pure: no database, no clock. The same rules judge a
 * sentence when an administrator saves it and when it is published, and a
 * sentence is stored only if it is complete — so every stored sentence can be
 * published, and publishing is only the approval, never a second set of rules.
 *
 * A sentence is one subject's sentence for one verb and tense, with **one
 * blank** written `___`. The learner fills the blank with the conjugated form;
 * the verb's infinitive is shown in brackets beside it, and the sentence's
 * translation is shown (Stage 2) or offered (Stage 3).
 */

/** The text that marks the blank in an authored sentence. */
export const SENTENCE_BLANK = "___";

export const CONJUGATION_SENTENCE_KINDS = ["simple", "complex"] as const;
export type ConjugationSentenceKind =
  (typeof CONJUGATION_SENTENCE_KINDS)[number];

export const CONJUGATION_SENTENCE_LIMITS = {
  text: 300,
  translation: 300,
  answer: 80,
  variations: 10,
  variation: 80,
  /** The highest level number a sentence may be held back to. A bound against a typo, not a product limit. */
  level: 999,
} as const;

export type ConjugationSentenceContent = {
  subjectCode: string;
  kind: ConjugationSentenceKind;
  /** The sentence with its one blank, `___`. */
  text: string;
  /** What the sentence means. */
  translation: string;
  /** The conjugated form that fills the blank. */
  answer: string;
  /** Other forms accepted for the blank, in the order entered. */
  acceptedVariations: string[];
  /** The level number from which a learner may be given this sentence. */
  availableFromLevel: number;
};

/** A blank is a run of underscores; only a run of exactly three is the blank. */
const BLANK_RUN = /_+/gu;

/** One line of prose: Unicode-normalized, with runs of white space collapsed and the ends trimmed. */
export function normalizeSentenceLine(value: string): string {
  return value.normalize("NFC").replace(/\s+/gu, " ").trim();
}

export function normalizeSentenceContent(
  content: ConjugationSentenceContent,
): ConjugationSentenceContent {
  return {
    subjectCode: content.subjectCode.trim(),
    kind: content.kind,
    text: normalizeSentenceLine(content.text),
    translation: normalizeSentenceLine(content.translation),
    answer: normalizeSentenceLine(content.answer),
    acceptedVariations: content.acceptedVariations
      .map(normalizeSentenceLine)
      .filter((variation) => variation !== ""),
    availableFromLevel: content.availableFromLevel,
  };
}

export function sentenceContentsEqual(
  a: ConjugationSentenceContent,
  b: ConjugationSentenceContent,
): boolean {
  return (
    a.subjectCode === b.subjectCode &&
    a.kind === b.kind &&
    a.text === b.text &&
    a.translation === b.translation &&
    a.answer === b.answer &&
    a.availableFromLevel === b.availableFromLevel &&
    a.acceptedVariations.length === b.acceptedVariations.length &&
    a.acceptedVariations.every((value, i) => value === b.acceptedVariations[i])
  );
}

/**
 * The shape an administrator's request must have. Lengths are bounded here so a
 * hostile payload is refused before it reaches validation; whether a sentence is
 * *good* (one blank, a real subject) is {@link validateSentenceContent}.
 */
export const conjugationSentenceContentSchema = z
  .object({
    subjectCode: z.string().min(1).max(64),
    kind: z.enum(CONJUGATION_SENTENCE_KINDS),
    text: z.string().max(CONJUGATION_SENTENCE_LIMITS.text * 2),
    translation: z.string().max(CONJUGATION_SENTENCE_LIMITS.translation * 2),
    answer: z.string().max(CONJUGATION_SENTENCE_LIMITS.answer * 2),
    acceptedVariations: z
      .array(z.string().max(CONJUGATION_SENTENCE_LIMITS.variation * 2))
      .max(CONJUGATION_SENTENCE_LIMITS.variations * 2),
    availableFromLevel: z
      .number()
      .int()
      .min(1)
      .max(CONJUGATION_SENTENCE_LIMITS.level),
  })
  .strict();

export type ConjugationSentenceIssueCode =
  | "unsupported_subject"
  | "text_missing"
  | "text_too_long"
  | "blank_missing"
  | "blank_repeated"
  | "blank_malformed"
  | "translation_missing"
  | "translation_too_long"
  | "answer_missing"
  | "answer_too_long"
  | "answer_has_blank"
  | "too_many_variations"
  | "variation_too_long"
  | "variation_repeated"
  | "variation_is_answer"
  | "level_invalid";

export type ConjugationSentenceField =
  | "subjectCode"
  | "text"
  | "translation"
  | "answer"
  | "acceptedVariations"
  | "availableFromLevel";

export type ConjugationSentenceIssue = {
  code: ConjugationSentenceIssueCode;
  field: ConjugationSentenceField;
  /** A sentence written for the person editing. */
  message: string;
};

/**
 * Everything wrong with a sentence, or an empty list. Expects content that has
 * been through {@link normalizeSentenceContent}; the checks on length and
 * spelling of the blank are on the normalized text.
 */
export function validateSentenceContent(
  content: ConjugationSentenceContent,
  config: ConjugationLanguageConfig,
): ConjugationSentenceIssue[] {
  const issues: ConjugationSentenceIssue[] = [];
  const add = (
    code: ConjugationSentenceIssueCode,
    field: ConjugationSentenceField,
    message: string,
  ) => issues.push({ code, field, message });

  if (
    !config.subjects.some((subject) => subject.code === content.subjectCode)
  ) {
    add(
      "unsupported_subject",
      "subjectCode",
      "Choose one of this language's subjects.",
    );
  }

  if (content.text === "") {
    add(
      "text_missing",
      "text",
      "Write the sentence, with ___ where the verb goes.",
    );
  } else {
    if (content.text.length > CONJUGATION_SENTENCE_LIMITS.text) {
      add(
        "text_too_long",
        "text",
        `Keep the sentence to ${CONJUGATION_SENTENCE_LIMITS.text} characters or fewer.`,
      );
    }
    const runs = content.text.match(BLANK_RUN) ?? [];
    if (runs.length === 0) {
      add(
        "blank_missing",
        "text",
        "Mark where the verb goes with three underscores: ___.",
      );
    } else if (runs.length > 1) {
      add(
        "blank_repeated",
        "text",
        "Use only one blank. Practice sentences have exactly one ___.",
      );
    } else if (runs[0] !== SENTENCE_BLANK) {
      add(
        "blank_malformed",
        "text",
        "Write the blank as exactly three underscores: ___.",
      );
    }
  }

  if (content.translation === "") {
    add(
      "translation_missing",
      "translation",
      "Add the sentence's translation.",
    );
  } else if (
    content.translation.length > CONJUGATION_SENTENCE_LIMITS.translation
  ) {
    add(
      "translation_too_long",
      "translation",
      `Keep the translation to ${CONJUGATION_SENTENCE_LIMITS.translation} characters or fewer.`,
    );
  }

  if (content.answer === "") {
    add("answer_missing", "answer", "Add the form that fills the blank.");
  } else {
    if (content.answer.length > CONJUGATION_SENTENCE_LIMITS.answer) {
      add(
        "answer_too_long",
        "answer",
        `Keep the answer to ${CONJUGATION_SENTENCE_LIMITS.answer} characters or fewer.`,
      );
    }
    if (content.answer.includes("_")) {
      add(
        "answer_has_blank",
        "answer",
        "The answer is the word that goes in the blank, without underscores.",
      );
    }
  }

  if (
    content.acceptedVariations.length > CONJUGATION_SENTENCE_LIMITS.variations
  ) {
    add(
      "too_many_variations",
      "acceptedVariations",
      `Accept ${CONJUGATION_SENTENCE_LIMITS.variations} other answers at most.`,
    );
  }
  const seen = new Set<string>([content.answer.toLowerCase()]);
  for (const variation of content.acceptedVariations) {
    if (variation.length > CONJUGATION_SENTENCE_LIMITS.variation) {
      add(
        "variation_too_long",
        "acceptedVariations",
        `Keep each other answer to ${CONJUGATION_SENTENCE_LIMITS.variation} characters or fewer.`,
      );
      continue;
    }
    const key = variation.toLowerCase();
    if (key === content.answer.toLowerCase()) {
      add(
        "variation_is_answer",
        "acceptedVariations",
        `“${variation}” is already the answer; it doesn't need to be listed again.`,
      );
    } else if (seen.has(key)) {
      add(
        "variation_repeated",
        "acceptedVariations",
        `“${variation}” is listed twice.`,
      );
    }
    seen.add(key);
  }

  if (
    !Number.isInteger(content.availableFromLevel) ||
    content.availableFromLevel < 1 ||
    content.availableFromLevel > CONJUGATION_SENTENCE_LIMITS.level
  ) {
    add(
      "level_invalid",
      "availableFromLevel",
      "Choose the level from which learners may be given this sentence.",
    );
  }

  return issues;
}

/**
 * The sentence split at its blank, for a screen that puts an input there.
 * `null` for text that does not have exactly one blank — a published sentence
 * always does, so this is the guard against ever showing a malformed one.
 */
export function splitSentenceAtBlank(
  text: string,
): { before: string; after: string } | null {
  const runs = text.match(BLANK_RUN) ?? [];
  if (runs.length !== 1 || runs[0] !== SENTENCE_BLANK) return null;
  const index = text.indexOf(SENTENCE_BLANK);
  return {
    before: text.slice(0, index),
    after: text.slice(index + SENTENCE_BLANK.length),
  };
}
