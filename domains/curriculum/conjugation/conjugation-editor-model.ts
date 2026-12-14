/**
 * What the Admin conjugation editor shows for one verb and one tense (spec 28
 * Unit 2), assembled from what is stored — as a pure function, so the rules
 * for "what is shown" and "is it ready" are stated and tested apart from the
 * database and the screen.
 *
 * Two versions of the content can exist at once, and keeping them apart is the
 * point of this module:
 *
 * - **Live** is what learners see (`verb_conjugation_forms`), and only a publish
 *   changes it.
 * - **A draft** is an unpublished edit to a *live* conjugation. While one
 *   exists the editor shows and edits the draft, and says what is live.
 *
 * A conjugation that has never been published has no draft — it is edited in
 * place — so for it `content` is simply what is stored and `live` is `null`.
 */

import type {
  ConjugationClassification,
  ConjugationFormOrigin,
} from "@/db/schema";

import type { ConjugationSubject } from "./conjugation-config";
import {
  deriveFormOrigins,
  normalizeConjugationContent,
  validateConjugationContent,
  type ConjugationContent,
  type ConjugationContentIssue,
  type ConjugationVerbContext,
} from "./conjugation-content-rules";
import {
  findConjugationTense,
  type ConjugationLanguageConfig,
} from "./conjugation-config";
import {
  generateRegularForms,
  type RegularFormGenerationResult,
} from "./regular-conjugation";

/** The publication state an administrator sees for a conjugation. There is no `draft`: an unpublished edit is `hasDraft`, not a status. */
export type ConjugationRecordStatus = "pending" | "published" | "archived";

export type ConjugationEditorForm = {
  subjectCode: string;
  form: string;
  acceptedVariations: string[];
  origin: ConjugationFormOrigin;
};

export type ConjugationEditorContent = {
  /** `null` until the first save: classifying a verb is an explicit decision, never a default. */
  classification: ConjugationClassification | null;
  explanation: string | null;
  /** In chart order; only the subjects that have a form. */
  forms: ConjugationEditorForm[];
};

export type ConjugationEditorRecord = {
  conjugationId: string;
  status: ConjugationRecordStatus;
  /** The concurrency token to send back with every command. */
  version: number;
  hasDraft: boolean;
};

export type ConjugationEditorModel = {
  verb: {
    learningItemId: string;
    languageId: string;
    /** The language's code — what picks the chart's subjects and the rules the content is checked against. */
    languageCode: string;
    term: string;
    meaning: string;
    levelNumber: number;
    /** The vocabulary item's own status — unrelated to the conjugation's. */
    status: "draft" | "pending" | "published" | "archived";
  };
  tense: { code: string; label: string };
  /** Every subject the chart requires, in chart order. */
  subjects: readonly ConjugationSubject[];
  record: ConjugationEditorRecord | null;
  /** What the editor shows and edits: the open draft when there is one, otherwise what is stored. */
  content: ConjugationEditorContent;
  /** What learners see, but only when an open draft makes it differ from `content`. */
  live: ConjugationEditorContent | null;
  /** What the regular rules suggest for this verb — a suggestion only; nothing here is saved until a person saves it. */
  generation: RegularFormGenerationResult;
  readiness: {
    /** Whether Publish would be accepted right now (before who is asking). */
    ready: boolean;
    /** What stands in the way, from the content being shown. Empty when there is nothing to publish yet. */
    issues: ConjugationContentIssue[];
  };
};

export type ConjugationEditorInput = {
  verb: ConjugationEditorModel["verb"];
  tenseCode: string;
  config: ConjugationLanguageConfig;
  /** The live rows, or `null` when nothing has been started. */
  stored: {
    conjugationId: string;
    status: "draft" | ConjugationRecordStatus;
    version: number;
    content: ConjugationContent;
    origins: Readonly<Record<string, ConjugationFormOrigin>>;
  } | null;
  /** The open draft's snapshot, or `null`. */
  draft: ConjugationContent | null;
};

const EMPTY_CONTENT: ConjugationEditorContent = {
  classification: null,
  explanation: null,
  forms: [],
};

function toEditorContent(
  content: ConjugationContent,
  origins: Readonly<Record<string, ConjugationFormOrigin>>,
  config: ConjugationLanguageConfig,
): ConjugationEditorContent {
  const normalized = normalizeConjugationContent(content, config);
  return {
    classification: normalized.classification,
    explanation: normalized.explanation,
    forms: Object.entries(normalized.forms).map(([subjectCode, entry]) => ({
      subjectCode,
      form: entry.form,
      acceptedVariations: entry.acceptedVariations,
      origin: origins[subjectCode] ?? "authored",
    })),
  };
}

export function buildConjugationEditorModel(
  input: ConjugationEditorInput,
): ConjugationEditorModel {
  const { verb, tenseCode, config, stored, draft } = input;
  const context: ConjugationVerbContext = {
    languageCode: verb.languageCode,
    tenseCode,
    infinitive: verb.term,
  };
  const tense = findConjugationTense(config, tenseCode);
  if (!tense)
    throw new Error(`Unknown tense "${tenseCode}" for ${verb.languageCode}.`);

  // `draft` is a status the column allows and nothing writes; read it as pending.
  const status: ConjugationRecordStatus | null = stored
    ? stored.status === "draft"
      ? "pending"
      : stored.status
    : null;
  const hasDraft = stored !== null && draft !== null;

  const liveContent = stored
    ? toEditorContent(stored.content, stored.origins, config)
    : null;
  const content = draft
    ? toEditorContent(draft, deriveFormOrigins(draft, context), config)
    : (liveContent ?? EMPTY_CONTENT);

  const effective: ConjugationContent | null = draft ?? stored?.content ?? null;
  const issues = effective
    ? validateConjugationContent(
        normalizeConjugationContent(effective, config),
        context,
        "publish",
      )
    : [];
  // A published conjugation with nothing waiting has nothing to publish; an archived one must be restored first.
  const hasSomethingToPublish =
    status === "pending" || (status === "published" && hasDraft);

  return {
    verb: {
      learningItemId: verb.learningItemId,
      languageId: verb.languageId,
      languageCode: verb.languageCode,
      term: verb.term,
      meaning: verb.meaning,
      levelNumber: verb.levelNumber,
      status: verb.status,
    },
    tense: { code: tense.code, label: tense.label },
    subjects: config.subjects,
    record:
      stored && status
        ? {
            conjugationId: stored.conjugationId,
            status,
            version: stored.version,
            hasDraft,
          }
        : null,
    content,
    live: hasDraft ? liveContent : null,
    generation: generateRegularForms(context),
    readiness: {
      ready: hasSomethingToPublish && issues.length === 0,
      issues,
    },
  };
}
