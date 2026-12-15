import type {
  ConjugationLanguageConfig,
  ConjugationLessonEditorModel,
  ConjugationTense,
} from "@/domains/curriculum/conjugation";

import type {
  AdminConjugationLessonCommandResult,
  AdminConjugationLessonEditor,
  AdminConjugationLessonList,
} from "./admin-conjugation-lesson-contract";
import type {
  ConjugationLessonCommandResult,
  ConjugationLessonCoveragePage,
} from "./conjugation-lesson-service";

/**
 * Pure builders that turn the lesson services' results into the Admin adapter's
 * response DTOs (spec 28 §16.3) — field by field, so a result that gains a
 * field cannot leak it, and then stripped again by the response schema.
 */

/** The shared-lesson coverage, reduced to what the list shows. */
export function buildAdminConjugationLessonList({
  page,
  config,
  tense,
}: {
  page: ConjugationLessonCoveragePage;
  config: ConjugationLanguageConfig;
  tense: ConjugationTense;
}): AdminConjugationLessonList {
  return {
    tense: { code: tense.code, label: tense.label },
    tenses: config.tenses.map((candidate) => ({
      code: candidate.code,
      label: candidate.label,
    })),
    items: page.rows.map((row) => ({
      key: row.key,
      title: row.title,
      coverage: row.coverage,
    })),
  };
}

/** The editor's model, reduced to what the screen shows. */
export function buildAdminConjugationLessonEditor(
  model: ConjugationLessonEditorModel,
): AdminConjugationLessonEditor {
  return {
    key: model.key,
    kind: model.kind,
    title: model.title,
    languageId: model.language.id,
    languageCode: model.language.code,
    tense: { code: model.tense.code, label: model.tense.label },
    group: model.group
      ? { code: model.group.code, label: model.group.label }
      : null,
    verb: model.verb
      ? {
          learningItemId: model.verb.learningItemId,
          term: model.verb.term,
          meaning: model.verb.meaning,
          levelNumber: model.verb.levelNumber,
        }
      : null,
    record: model.record
      ? {
          status: model.record.status,
          version: model.record.version,
          hasDraft: model.record.hasDraft,
        }
      : null,
    content: structuredClone(model.content),
    live: model.live ? structuredClone(model.live) : null,
    readiness: {
      ready: model.readiness.ready,
      issues: model.readiness.issues.map((issue) => ({
        code: issue.code,
        ...(issue.field === undefined ? {} : { field: issue.field }),
        ...(issue.index === undefined ? {} : { index: issue.index }),
        message: issue.message,
      })),
    },
    reference: model.reference
      ? model.reference.kind === "forms"
        ? {
            kind: "forms",
            forms: model.reference.forms.map((entry) => ({
              subjectCode: entry.subjectCode,
              subjectLabel: entry.subjectLabel,
              form: entry.form,
              breakdown: entry.breakdown
                ? {
                    lead: entry.breakdown.lead,
                    stem: entry.breakdown.stem,
                    ending: entry.breakdown.ending,
                    followsRegularPattern:
                      entry.breakdown.followsRegularPattern,
                  }
                : null,
            })),
          }
        : {
            kind: "endings",
            endings: model.reference.endings.map((entry) => ({
              subjectCode: entry.subjectCode,
              subjectLabel: entry.subjectLabel,
              ending: entry.ending,
            })),
          }
      : null,
  };
}

/** A command's answer, reduced to where the lesson stands now. */
export function buildAdminConjugationLessonCommandResult(
  result: ConjugationLessonCommandResult,
): AdminConjugationLessonCommandResult {
  return {
    key: result.key,
    tense: result.tenseCode,
    status: result.status,
    version: result.version,
    hasDraft: result.hasDraft,
    changed: result.changed,
  };
}
