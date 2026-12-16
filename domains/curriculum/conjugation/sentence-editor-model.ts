import type { ConjugationLanguageConfig } from "./conjugation-config";
import type { StoredConjugationSentence } from "./sentence-admin-repository";
import {
  CONJUGATION_SENTENCE_KINDS,
  type ConjugationSentenceKind,
} from "./sentence-content-rules";

/**
 * What the Admin sentence screen shows for one verb and tense: the sentences
 * written so far, by subject and kind, and which kinds are complete enough to
 * practice. Pure — built from rows the service has already read — so the rules
 * for "complete" live in one place and are testable without a database.
 */

export type ConjugationSentenceEditorStatus =
  "pending" | "published" | "archived";

export type ConjugationSentenceEditorSentence = {
  id: string;
  subjectCode: string;
  kind: ConjugationSentenceKind;
  status: ConjugationSentenceEditorStatus;
  /** The concurrency token every command on this sentence sends back. */
  version: number;
  text: string;
  translation: string;
  answer: string;
  acceptedVariations: string[];
  availableFromLevel: number;
};

/** Whether one kind of exercise (Stage 2's simple sentences, Stage 3's complex ones) has what it needs. */
export type ConjugationSentenceCoverage = {
  kind: ConjugationSentenceKind;
  /** Subjects with at least one published sentence of this kind. */
  coveredSubjectCodes: string[];
  /** Subjects with none: what still has to be written and published. */
  missingSubjectCodes: string[];
  /** Every subject has a published sentence, so learners can practice this stage. */
  isComplete: boolean;
};

export type ConjugationSentenceEditorModel = {
  verb: {
    learningItemId: string;
    languageId: string;
    term: string;
    meaning: string;
    levelNumber: number;
  };
  tense: { code: string; label: string };
  tenses: { code: string; label: string }[];
  subjects: { code: string; label: string }[];
  /** In chart order by subject, then oldest first. */
  sentences: ConjugationSentenceEditorSentence[];
  coverage: ConjugationSentenceCoverage[];
};

export type ConjugationSentenceEditorInput = {
  verb: {
    learningItemId: string;
    languageId: string;
    term: string;
    primaryMeaning: string;
    levelNumber: number;
  };
  config: ConjugationLanguageConfig;
  tenseCode: string;
  sentences: readonly StoredConjugationSentence[];
};

export function buildConjugationSentenceEditorModel({
  verb,
  config,
  tenseCode,
  sentences,
}: ConjugationSentenceEditorInput): ConjugationSentenceEditorModel {
  const tense = config.tenses.find((candidate) => candidate.code === tenseCode);
  if (!tense) {
    throw new Error(`Unknown tense ${tenseCode} for ${config.languageCode}.`);
  }
  const subjectOrder = new Map(
    config.subjects.map((subject, index) => [subject.code, index]),
  );

  const rows = sentences
    .map((stored): ConjugationSentenceEditorSentence => ({
      id: stored.id,
      subjectCode: stored.content.subjectCode,
      kind: stored.content.kind,
      // `draft` is a status the column allows and nothing writes.
      status: stored.status === "draft" ? "pending" : stored.status,
      version: stored.version,
      text: stored.content.text,
      translation: stored.content.translation,
      answer: stored.content.answer,
      acceptedVariations: stored.content.acceptedVariations,
      availableFromLevel: stored.content.availableFromLevel,
    }))
    // Stable: the repository already lists oldest first, and a sort keeps ties in order.
    .sort(
      (a, b) =>
        (subjectOrder.get(a.subjectCode) ?? Number.MAX_SAFE_INTEGER) -
        (subjectOrder.get(b.subjectCode) ?? Number.MAX_SAFE_INTEGER),
    );

  const coverage = CONJUGATION_SENTENCE_KINDS.map(
    (kind): ConjugationSentenceCoverage => {
      const covered = new Set(
        rows
          .filter((row) => row.kind === kind && row.status === "published")
          .map((row) => row.subjectCode),
      );
      const subjectCodes = config.subjects.map((subject) => subject.code);
      const missing = subjectCodes.filter((code) => !covered.has(code));
      return {
        kind,
        coveredSubjectCodes: subjectCodes.filter((code) => covered.has(code)),
        missingSubjectCodes: missing,
        isComplete: missing.length === 0,
      };
    },
  );

  return {
    verb: {
      learningItemId: verb.learningItemId,
      languageId: verb.languageId,
      term: verb.term,
      meaning: verb.primaryMeaning,
      levelNumber: verb.levelNumber,
    },
    tense: { code: tense.code, label: tense.label },
    tenses: config.tenses.map((entry) => ({
      code: entry.code,
      label: entry.label,
    })),
    subjects: config.subjects.map((subject) => ({
      code: subject.code,
      label: subject.label,
    })),
    sentences: rows,
    coverage,
  };
}
