/**
 * The rules for one verb's conjugation content as an administrator edits it
 * (spec 28 §16.1–16.2), as pure functions: no database, no framework, nothing
 * that cannot run in a browser. The Admin service enforces them and the Admin
 * editor shows them, from this one file, so a screen can never say "ready to
 * publish" about content the server would refuse.
 *
 * What the rules are for:
 *
 * - **Never publish a guess.** Saving only needs well-formed text, so a chart
 *   can be built one form at a time; publishing needs every subject's form.
 *   Nothing here fills a form in by itself — generation is a *suggestion*
 *   (`generateRegularForms`) that a person accepts by saving and publishing.
 * - **Never let a regular rule stand in for a known irregular verb.** A verb on
 *   the known-irregular list cannot be classified regular (§16.1).
 * - **Tell generated from authored.** Whether a form is the rules' own output or
 *   a person's override is *derived* from the content, never sent by a client,
 *   so it cannot be claimed falsely.
 *
 * Text is compared and stored exactly as typed after trimming and Unicode
 * normalization. How strictly a learner's answer is matched against it —
 * accents, capitals — is an open product decision (spec 28 §23, "Answer
 * tolerance") and belongs to grading, not here.
 */

import { z } from "zod";

import type {
  ConjugationClassification,
  ConjugationFormOrigin,
} from "@/db/schema";

import {
  findConjugationTense,
  getConjugationConfig,
  type ConjugationLanguageConfig,
} from "./conjugation-config";
import { isKnownIrregularVerb } from "./known-irregular-verbs";
import {
  generateRegularForms,
  type RegularFormGenerationFailure,
  type RegularFormGenerationResult,
} from "./regular-conjugation";

export const CONJUGATION_CLASSIFICATIONS = [
  "regular",
  "irregular",
] as const satisfies readonly ConjugationClassification[];

/**
 * Where one verb stands for one tense (spec 28 §16.5: "The administrative
 * interface should communicate incomplete conjugation coverage").
 *
 * - `missing` — no conjugation content has been started.
 * - `pending` — content exists but has never been published (or was restored).
 * - `published` — live, with nothing waiting.
 * - `changes_pending` — live, and an unpublished edit is waiting.
 * - `archived` — withdrawn from learners.
 */
export const CONJUGATION_COVERAGE_STATUSES = [
  "missing",
  "pending",
  "published",
  "changes_pending",
  "archived",
] as const;
export type ConjugationCoverageStatus =
  (typeof CONJUGATION_COVERAGE_STATUSES)[number];

/** The longest form or accepted variation. Generous for a multi-word form (`me lavo`), and a bound on what a request may carry. */
export const CONJUGATION_FORM_MAX_LENGTH = 60;
/** How many other accepted answers one subject may have. */
export const CONJUGATION_VARIATIONS_MAX = 6;
/** The longest supporting explanation. */
export const CONJUGATION_EXPLANATION_MAX_LENGTH = 1000;

/**
 * Words of letters (accents and combining marks included), joined by single
 * spaces, hyphens or apostrophes. No digits, no other punctuation, no
 * leading or trailing separator.
 */
const CONJUGATION_TEXT_PATTERN = /^[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/u;

/** One subject's answer, and the other answers approved for it (spec 28 §16.2, "Accepted answer variations"). */
export type ConjugationFormContent = {
  form: string;
  acceptedVariations: string[];
};

/**
 * Everything an administrator edits for one verb and tense. This is also the
 * shape of an unpublished draft (`verb_conjugation_drafts.data`): a whole
 * snapshot, so applying it is a replacement and never a merge.
 */
export type ConjugationContent = {
  classification: ConjugationClassification;
  /** A supporting explanation, mainly for an irregular tense (§16.2). `null` when there is none. */
  explanation: string | null;
  /** By subject code. A subject with no entry has no form yet. */
  forms: Record<string, ConjugationFormContent>;
};

/** The verb a conjugation belongs to, as far as these rules need to know it. */
export type ConjugationVerbContext = {
  languageCode: string;
  tenseCode: string;
  /** The vocabulary item's term. */
  infinitive: string;
};

/** The persisted draft's shape, checked when it is read back — a hand-edited row fails loudly instead of being half-applied. */
export const conjugationContentSchema = z
  .object({
    classification: z.enum(CONJUGATION_CLASSIFICATIONS),
    explanation: z.string().nullable(),
    forms: z.record(
      z.string(),
      z
        .object({
          form: z.string(),
          acceptedVariations: z.array(z.string()),
        })
        .strict(),
    ),
  })
  .strict();

export type ConjugationContentIssueCode =
  | "unsupported_language"
  | "unsupported_tense"
  | "unknown_subject"
  | "invalid_form"
  | "invalid_variation"
  | "too_many_variations"
  | "explanation_too_long"
  | "known_irregular_marked_regular"
  | "missing_form";

export type ConjugationContentIssue = {
  code: ConjugationContentIssueCode;
  /** The subject the issue is about, when it is about one. */
  subjectCode?: string;
  /** A sentence written for the person editing, naming the subject by its chart label. */
  message: string;
};

/** Trim, Unicode-normalize (NFC) and collapse runs of whitespace — the one form text is stored and compared in. */
export function normalizeConjugationText(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

function isWellFormedText(text: string): boolean {
  return (
    text.length > 0 &&
    text.length <= CONJUGATION_FORM_MAX_LENGTH &&
    CONJUGATION_TEXT_PATTERN.test(text)
  );
}

/**
 * Splits what an administrator typed into one box — `habláis, hablás` — into
 * separate variations. Commas and semicolons separate; empty pieces are dropped.
 */
export function parseVariationsText(text: string): string[] {
  return text
    .split(/[,;]/)
    .map(normalizeConjugationText)
    .filter((piece) => piece !== "");
}

/** The inverse of {@link parseVariationsText}, for showing stored variations in one box. */
export function formatVariationsText(variations: readonly string[]): string {
  return variations.join(", ");
}

/**
 * Cleans content for saving: every text is normalized, a variation that
 * repeats the form or another variation is dropped (it adds nothing), a blank
 * explanation is "none", and subjects are put in chart order. It does **not**
 * decide whether the content is acceptable — that is
 * {@link validateConjugationContent}'s job, and a text that is still wrong
 * after cleaning (digits, too long) is left as it is so the message can say so.
 */
export function normalizeConjugationContent(
  content: ConjugationContent,
  config: ConjugationLanguageConfig,
): ConjugationContent {
  const forms: Record<string, ConjugationFormContent> = {};
  const known = new Set(config.subjects.map((subject) => subject.code));
  // Chart order first, so equal content is equal JSON; unknown subjects last, so validation can name them.
  const orderedCodes = [
    ...config.subjects.map((subject) => subject.code),
    ...Object.keys(content.forms).filter((code) => !known.has(code)),
  ];
  for (const code of orderedCodes) {
    const entry = content.forms[code];
    if (!entry) continue;
    const form = normalizeConjugationText(entry.form);
    const seen = new Set<string>([form]);
    const acceptedVariations: string[] = [];
    for (const variation of entry.acceptedVariations.map(
      normalizeConjugationText,
    )) {
      if (variation === "" || seen.has(variation)) continue;
      seen.add(variation);
      acceptedVariations.push(variation);
    }
    forms[code] = { form, acceptedVariations };
  }

  const explanation = content.explanation
    ? normalizeConjugationText(content.explanation)
    : "";
  return {
    classification: content.classification,
    explanation: explanation === "" ? null : explanation,
    forms,
  };
}

/** Whether two contents are the same once normalized — what decides that a save changed nothing. */
export function conjugationContentsEqual(
  a: ConjugationContent,
  b: ConjugationContent,
  config: ConjugationLanguageConfig,
): boolean {
  return (
    JSON.stringify(normalizeConjugationContent(a, config)) ===
    JSON.stringify(normalizeConjugationContent(b, config))
  );
}

/**
 * What is wrong with this content, for saving or for publishing.
 *
 * - `"save"` needs the content to be *well formed*: a form is letters, a
 *   subject is one the language has, and a verb on the known-irregular list is
 *   not called regular. A chart may be incomplete — that is how one is built.
 * - `"publish"` adds the rule that makes it learner-visible: every subject the
 *   language requires has a form.
 *
 * The content is expected to be normalized already
 * ({@link normalizeConjugationContent}).
 */
export function validateConjugationContent(
  content: ConjugationContent,
  verb: ConjugationVerbContext,
  purpose: "save" | "publish",
): ConjugationContentIssue[] {
  const config = getConjugationConfig(verb.languageCode);
  if (!config) {
    return [
      {
        code: "unsupported_language",
        message: "Grammar Practice doesn't support this language yet.",
      },
    ];
  }
  if (!findConjugationTense(config, verb.tenseCode)) {
    return [
      {
        code: "unsupported_tense",
        message: "This language has no such tense in Grammar Practice.",
      },
    ];
  }

  const issues: ConjugationContentIssue[] = [];
  const labelOf = (code: string) =>
    config.subjects.find((subject) => subject.code === code)?.label ?? code;

  for (const [code, entry] of Object.entries(content.forms)) {
    if (!config.subjects.some((subject) => subject.code === code)) {
      issues.push({
        code: "unknown_subject",
        subjectCode: code,
        message: `“${code}” isn't a subject in this chart.`,
      });
      continue;
    }
    if (!isWellFormedText(entry.form)) {
      issues.push({
        code: "invalid_form",
        subjectCode: code,
        message: `${labelOf(code)}: use letters only — spaces, hyphens and apostrophes are fine between words — up to ${CONJUGATION_FORM_MAX_LENGTH} characters.`,
      });
    }
    if (entry.acceptedVariations.length > CONJUGATION_VARIATIONS_MAX) {
      issues.push({
        code: "too_many_variations",
        subjectCode: code,
        message: `${labelOf(code)}: at most ${CONJUGATION_VARIATIONS_MAX} other accepted answers.`,
      });
    }
    if (!entry.acceptedVariations.every(isWellFormedText)) {
      issues.push({
        code: "invalid_variation",
        subjectCode: code,
        message: `${labelOf(code)}: other accepted answers use letters only — separate them with commas.`,
      });
    }
  }

  if (
    content.explanation !== null &&
    content.explanation.length > CONJUGATION_EXPLANATION_MAX_LENGTH
  ) {
    issues.push({
      code: "explanation_too_long",
      message: `The explanation can be at most ${CONJUGATION_EXPLANATION_MAX_LENGTH} characters.`,
    });
  }

  if (content.classification === "regular" && isKnownIrregularVerb(verb)) {
    issues.push({
      code: "known_irregular_marked_regular",
      message: `“${verb.infinitive}” is irregular in this tense, so it can't be classified regular. Mark it irregular and enter each form.`,
    });
  }

  if (purpose === "publish") {
    for (const subject of config.subjects) {
      if (!content.forms[subject.code]) {
        issues.push({
          code: "missing_form",
          subjectCode: subject.code,
          message: `${subject.label}: enter the form before publishing.`,
        });
      }
    }
  }

  return issues;
}

/** The subjects the language requires that this content has no form for, in chart order. */
export function findMissingSubjects(
  content: Pick<ConjugationContent, "forms">,
  config: ConjugationLanguageConfig,
): string[] {
  return config.subjects
    .filter((subject) => !content.forms[subject.code])
    .map((subject) => subject.code);
}

/**
 * Where each form came from (spec 28 §16.1: "Automatically generated forms
 * must be distinguishable from manually overridden forms").
 *
 * A form is `generated` only when the verb is classified regular, the
 * deterministic rules can conjugate it, and the form is exactly what they
 * produce. Everything else — every form of an irregular chart, an override of
 * one regular form, a regular verb whose spelling the rules will not guess — is
 * `authored`. Derived from the content, so it cannot be claimed falsely and it
 * follows an edit: typing over a generated form makes it an override.
 */
export function deriveFormOrigins(
  content: ConjugationContent,
  verb: ConjugationVerbContext,
): Record<string, ConjugationFormOrigin> {
  const generation =
    content.classification === "regular" ? generateRegularForms(verb) : null;
  const origins: Record<string, ConjugationFormOrigin> = {};
  for (const [code, entry] of Object.entries(content.forms)) {
    origins[code] =
      generation?.ok && generation.forms[code] === entry.form
        ? "generated"
        : "authored";
  }
  return origins;
}

/**
 * Fills in the subjects that have **no form yet** from the regular rules, and
 * touches nothing else: a form somebody typed — an override, an irregular form —
 * is never replaced by a generation (the reason `origin` is tracked at all). A
 * refused generation fills nothing.
 */
export function fillMissingFormsFromRules(
  forms: Record<string, ConjugationFormContent>,
  generation: RegularFormGenerationResult,
): Record<string, ConjugationFormContent> {
  if (!generation.ok) return forms;
  const filled: Record<string, ConjugationFormContent> = { ...forms };
  for (const [code, form] of Object.entries(generation.forms)) {
    if (!filled[code]) filled[code] = { form, acceptedVariations: [] };
  }
  return filled;
}

/** What a refused generation means, in words for the person editing. */
export function describeGenerationFailure(
  reason: RegularFormGenerationFailure,
  infinitive: string,
): string {
  switch (reason) {
    case "known_irregular":
      return `“${infinitive}” is a known irregular verb, so its forms can't be generated. Enter each form.`;
    case "needs_authored_forms":
      return `“${infinitive}” changes spelling in some forms (for example g → j or c → z), so its forms can't be generated. Enter each form.`;
    case "unsupported_infinitive":
      return `“${infinitive}” isn't a plain regular infinitive (a reflexive, a phrase, or an accented -ír verb), so its forms can't be generated. Enter each form.`;
    case "unsupported_tense":
      return "The regular rules don't cover this tense yet. Enter each form.";
  }
}
