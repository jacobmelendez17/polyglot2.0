import {
  breakDownConjugatedForm,
  describeIrregularLesson,
  describeSharedLesson,
  findConjugationTense,
  findRegularGroup,
  getRegularEndings,
  type ConjugationLanguageConfig,
  type ConjugationLessonContent,
} from "@/domains/curriculum/conjugation";

import type { ConjugationLessonRef } from "./conjugation-lesson-plan";
import type {
  ConjugationLessonChartRow,
  ConjugationLessonEndingRow,
  ConjugationLessonStudyView,
} from "./conjugation-lesson-types";

/**
 * Composes what a lesson's study screen shows (spec 28 §8.2, §8.3) from a
 * published lesson and the published forms of the verb that illustrates it.
 * Pure: it only arranges what was approved — it never writes a form, never
 * decides one is correct, and shows an unsplit form rather than guess a split.
 */

/** The title a lesson goes by, from configuration alone. */
export function describeLessonRef({
  config,
  ref,
  infinitive,
}: {
  config: ConjugationLanguageConfig;
  ref: ConjugationLessonRef;
  /** An irregular lesson is titled by its verb. */
  infinitive: string | null;
}): string | null {
  if (ref.address.kind === "shared") {
    return describeSharedLesson(config, ref.tenseCode, ref.address.groupCode);
  }
  return infinitive
    ? describeIrregularLesson(config, ref.tenseCode, infinitive)
    : null;
}

export function buildLessonStudyView({
  config,
  ref,
  content,
  verb,
}: {
  config: ConjugationLanguageConfig;
  ref: ConjugationLessonRef;
  content: ConjugationLessonContent;
  /** The verb whose chart illustrates the lesson, with its published forms by subject code; `null` shows the lesson's text alone. */
  verb: {
    infinitive: string;
    meaning: string;
    forms: Readonly<Record<string, { form: string }>>;
  } | null;
}): ConjugationLessonStudyView | null {
  const tense = findConjugationTense(config, ref.tenseCode);
  const title = describeLessonRef({
    config,
    ref,
    infinitive: verb?.infinitive ?? null,
  });
  if (!tense || !title) return null;

  const group =
    ref.address.kind === "shared"
      ? findRegularGroup(config, ref.address.groupCode)
      : null;

  const chart: ConjugationLessonChartRow[] | null = verb
    ? config.subjects.flatMap((subject) => {
        const entry = verb.forms[subject.code];
        return entry
          ? [
              {
                subjectCode: subject.code,
                subjectLabel: subject.label,
                form: entry.form,
                breakdown: breakDownConjugatedForm({
                  config,
                  tenseCode: ref.tenseCode,
                  infinitive: verb.infinitive,
                  subjectCode: subject.code,
                  form: entry.form,
                }),
              },
            ]
          : [];
      })
    : null;

  let endings: ConjugationLessonEndingRow[] | null = null;
  if (ref.address.kind === "shared") {
    const table = getRegularEndings({
      languageCode: config.languageCode,
      tenseCode: ref.tenseCode,
      groupCode: ref.address.groupCode,
    });
    if (table) {
      endings = config.subjects.flatMap((subject) => {
        const ending = table[subject.code];
        return ending === undefined
          ? []
          : [
              {
                subjectCode: subject.code,
                subjectLabel: subject.label,
                ending,
              },
            ];
      });
    }
  }

  return {
    kind: ref.address.kind,
    title,
    tenseLabel: tense.label,
    groupLabel: group?.label ?? null,
    verb: verb ? { infinitive: verb.infinitive, meaning: verb.meaning } : null,
    chart: chart && chart.length > 0 ? chart : null,
    endings: endings && endings.length > 0 ? endings : null,
    content,
  };
}
