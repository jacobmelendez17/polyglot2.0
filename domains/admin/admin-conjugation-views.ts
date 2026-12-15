import {
  describeGenerationFailure,
  type ConjugationEditorContent,
  type ConjugationEditorModel,
  type ConjugationLanguageConfig,
  type ConjugationTense,
} from "@/domains/curriculum/conjugation";

import type {
  AdminConjugationCommandResult,
  AdminConjugationEditor,
  AdminConjugationEditorContent,
  AdminConjugationPage,
} from "./admin-conjugation-contract";
import type {
  ConjugationCommandResult,
  ConjugationCoveragePage,
} from "./conjugation-content-service";

/**
 * Pure builders that turn the conjugation services' results into the Admin
 * adapter's response DTOs (spec 28 Unit 2) — field by field, so a result that
 * gains a field cannot leak it, and then stripped again by the response schema.
 */

/** The coverage page, reduced to what the list shows. */
export function buildAdminConjugationPage({
  page,
  config,
  tense,
}: {
  page: ConjugationCoveragePage;
  config: ConjugationLanguageConfig;
  tense: ConjugationTense;
}): AdminConjugationPage {
  return {
    items: page.rows.map((row) => ({
      id: row.learningItemId,
      term: row.term,
      meaning: row.primaryMeaning,
      levelNumber: row.levelNumber,
      coverage: row.coverage,
      classification: row.classification,
      formCount: row.liveFormCount,
    })),
    total: page.total,
    counts: {
      missing: page.counts.missing,
      pending: page.counts.pending,
      published: page.counts.published,
      changes_pending: page.counts.changes_pending,
      archived: page.counts.archived,
    },
    tense: { code: tense.code, label: tense.label },
    tenses: config.tenses.map((candidate) => ({
      code: candidate.code,
      label: candidate.label,
    })),
    subjectCount: config.subjects.length,
  };
}

function buildEditorContent(
  content: ConjugationEditorContent,
): AdminConjugationEditorContent {
  return {
    classification: content.classification,
    explanation: content.explanation,
    forms: content.forms.map((entry) => ({
      subjectCode: entry.subjectCode,
      form: entry.form,
      acceptedVariations: [...entry.acceptedVariations],
      origin: entry.origin,
    })),
  };
}

/** The editor's model, reduced to what the screen shows. */
export function buildAdminConjugationEditor(
  model: ConjugationEditorModel,
): AdminConjugationEditor {
  const { generation } = model;
  return {
    id: model.verb.learningItemId,
    verb: {
      languageId: model.verb.languageId,
      languageCode: model.verb.languageCode,
      term: model.verb.term,
      meaning: model.verb.meaning,
      levelNumber: model.verb.levelNumber,
      status: model.verb.status,
    },
    tense: { code: model.tense.code, label: model.tense.label },
    subjects: model.subjects.map((subject) => ({
      code: subject.code,
      label: subject.label,
    })),
    record: model.record
      ? {
          status: model.record.status,
          version: model.record.version,
          hasDraft: model.record.hasDraft,
        }
      : null,
    content: buildEditorContent(model.content),
    live: model.live ? buildEditorContent(model.live) : null,
    generation: generation.ok
      ? { status: "available", forms: { ...generation.forms } }
      : {
          status: "unavailable",
          reason: generation.reason,
          message: describeGenerationFailure(
            generation.reason,
            model.verb.term,
          ),
        },
    readiness: {
      ready: model.readiness.ready,
      issues: model.readiness.issues.map((issue) => ({
        code: issue.code,
        ...(issue.subjectCode ? { subjectCode: issue.subjectCode } : {}),
        message: issue.message,
      })),
    },
  };
}

/** A command's answer: where the conjugation stands now. */
export function buildAdminConjugationCommandResult(
  result: ConjugationCommandResult,
): AdminConjugationCommandResult {
  return {
    id: result.learningItemId,
    tense: result.tenseCode,
    status: result.status,
    version: result.version,
    hasDraft: result.hasDraft,
    changed: result.changed,
  };
}
