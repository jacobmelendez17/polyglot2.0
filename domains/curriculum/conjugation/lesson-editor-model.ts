/**
 * What the Admin lesson editor shows for one lesson (spec 28 Unit 2's lesson
 * authoring, §16.3), assembled from what is stored — as a pure function, so
 * the rules for "what is shown" and "is it ready" are stated and tested apart
 * from the database and the screen. It is the lesson twin of
 * `conjugation-editor-model.ts`, and keeps the same two layers apart:
 *
 * - **Live** is what learners read (`content`), and only a publish changes it.
 * - **A draft** is an unpublished edit to a *live* lesson. While one exists the
 *   editor shows and edits the draft, and says what is live.
 *
 * A lesson that has never been published has no draft — it is edited in place —
 * so for it `content` is simply what is stored and `live` is `null`.
 */

import {
  findConjugationTense,
  findRegularGroup,
  type ConjugationLanguageConfig,
} from "./conjugation-config";
import {
  EMPTY_CONJUGATION_LESSON_CONTENT,
  formatLessonKey,
  normalizeLessonContent,
  validateLessonContent,
  type ConjugationLessonAddress,
  type ConjugationLessonContent,
  type ConjugationLessonIssue,
  type ConjugationLessonKind,
} from "./lesson-content-rules";
import {
  breakDownConjugatedForm,
  describeIrregularLesson,
  describeSharedLesson,
  type ConjugationFormBreakdown,
} from "./lesson-presentation";
import { getRegularEndings } from "./regular-conjugation";

/** The publication state an administrator sees for a lesson. There is no `draft`: an unpublished edit is `hasDraft`, not a status. */
export type ConjugationLessonRecordStatus =
  "pending" | "published" | "archived";

/**
 * Context for the person writing — never saved, never shown to a learner as
 * written. For an irregular lesson, the verb's own saved forms, each split
 * where it departs from the regular pattern; for a shared one, the endings the
 * regular pattern gives each subject.
 */
export type ConjugationLessonReference =
  | {
      kind: "forms";
      forms: {
        subjectCode: string;
        subjectLabel: string;
        form: string;
        breakdown: ConjugationFormBreakdown | null;
      }[];
    }
  | {
      kind: "endings";
      endings: { subjectCode: string; subjectLabel: string; ending: string }[];
    }
  | null;

export type ConjugationLessonEditorModel = {
  /** The lesson's address in a URL: the regular group, or the verb. */
  key: string;
  kind: ConjugationLessonKind;
  title: string;
  language: { id: string; code: string };
  tense: { code: string; label: string };
  /** Shared lessons: the regular group this lesson teaches. */
  group: { code: string; label: string } | null;
  /** Irregular lessons: the verb this lesson teaches. */
  verb: {
    learningItemId: string;
    term: string;
    meaning: string;
    levelNumber: number;
  } | null;
  record: {
    lessonId: string;
    status: ConjugationLessonRecordStatus;
    /** The concurrency token to send back with every command. */
    version: number;
    hasDraft: boolean;
  } | null;
  /** What the editor shows and edits: the open draft when there is one, otherwise what is stored. */
  content: ConjugationLessonContent;
  /** What learners read, but only when an open draft makes it differ from `content`. */
  live: ConjugationLessonContent | null;
  readiness: {
    /** Whether Publish would be accepted right now (before who is asking). */
    ready: boolean;
    /** What stands in the way, from the content being shown. Empty when there is nothing written yet. */
    issues: ConjugationLessonIssue[];
  };
  reference: ConjugationLessonReference;
};

export type ConjugationLessonEditorInput = {
  config: ConjugationLanguageConfig;
  languageId: string;
  tenseCode: string;
  address: ConjugationLessonAddress;
  /** An irregular lesson's verb. */
  verb: ConjugationLessonEditorModel["verb"];
  /** The stored lesson, or `null` when nothing has been started. */
  stored: {
    id: string;
    status: "draft" | ConjugationLessonRecordStatus;
    version: number;
    content: ConjugationLessonContent;
    draft: ConjugationLessonContent | null;
  } | null;
  /**
   * An irregular lesson's context: the verb's stored forms by subject code
   * (`null` when the verb has none yet).
   */
  verbForms: Readonly<Record<string, string>> | null;
};

function buildReference(
  input: ConjugationLessonEditorInput,
): ConjugationLessonReference {
  const { config, tenseCode, address, verb, verbForms } = input;
  if (address.kind === "shared") {
    const endings = getRegularEndings({
      languageCode: config.languageCode,
      tenseCode,
      groupCode: address.groupCode,
    });
    if (!endings) return null;
    return {
      kind: "endings",
      endings: config.subjects.flatMap((subject) => {
        const ending = endings[subject.code];
        return ending === undefined
          ? []
          : [
              {
                subjectCode: subject.code,
                subjectLabel: subject.label,
                ending,
              },
            ];
      }),
    };
  }

  if (!verb || !verbForms) return null;
  return {
    kind: "forms",
    forms: config.subjects.flatMap((subject) => {
      const form = verbForms[subject.code];
      return form === undefined
        ? []
        : [
            {
              subjectCode: subject.code,
              subjectLabel: subject.label,
              form,
              breakdown: breakDownConjugatedForm({
                config,
                tenseCode,
                infinitive: verb.term,
                subjectCode: subject.code,
                form,
              }),
            },
          ];
    }),
  };
}

export function buildConjugationLessonEditorModel(
  input: ConjugationLessonEditorInput,
): ConjugationLessonEditorModel {
  const { config, languageId, tenseCode, address, verb, stored } = input;
  const tense = findConjugationTense(config, tenseCode);
  if (!tense) {
    throw new Error(`Unknown tense "${tenseCode}" for ${config.languageCode}.`);
  }

  const group =
    address.kind === "shared"
      ? findRegularGroup(config, address.groupCode)
      : null;
  if (address.kind === "shared" && !group) {
    throw new Error(
      `Unknown regular group "${address.groupCode}" for ${config.languageCode}.`,
    );
  }

  const title =
    address.kind === "shared"
      ? describeSharedLesson(config, tenseCode, address.groupCode)
      : verb
        ? describeIrregularLesson(config, tenseCode, verb.term)
        : null;

  // `draft` is a status the column allows and nothing writes; read it as pending.
  const status: ConjugationLessonRecordStatus | null = stored
    ? stored.status === "draft"
      ? "pending"
      : stored.status
    : null;
  const hasDraft = stored !== null && stored.draft !== null;

  const kind = address.kind;
  const effective = stored ? (stored.draft ?? stored.content) : null;
  const issues = effective
    ? validateLessonContent(
        normalizeLessonContent(effective),
        {
          kind,
          languageCode: config.languageCode,
          tenseCode,
          groupCode: address.kind === "shared" ? address.groupCode : undefined,
        },
        "publish",
      )
    : [];
  // A published lesson with nothing waiting has nothing to publish; an archived one must be restored first.
  const hasSomethingToPublish =
    status === "pending" || (status === "published" && hasDraft);

  return {
    key: formatLessonKey(address),
    kind,
    title: title ?? "Lesson",
    language: { id: languageId, code: config.languageCode },
    tense: { code: tense.code, label: tense.label },
    group: group ? { code: group.code, label: group.label } : null,
    verb,
    record:
      stored && status
        ? { lessonId: stored.id, status, version: stored.version, hasDraft }
        : null,
    content: stored
      ? normalizeLessonContent(stored.draft ?? stored.content)
      : EMPTY_CONJUGATION_LESSON_CONTENT,
    live: stored && hasDraft ? normalizeLessonContent(stored.content) : null,
    readiness: {
      ready: hasSomethingToPublish && issues.length === 0,
      issues,
    },
    reference: buildReference(input),
  };
}
