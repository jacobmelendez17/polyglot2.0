import type { ConjugationLessonStartResult } from "./conjugation-lesson-types";
import type { ConjugationExerciseKind } from "./conjugation-types";

/**
 * What the browser is given for a Grammar Practice exercise (spec 28 §9). All
 * of it is derived on the server from the learner's own recorded answers; none
 * of it lets a browser decide what is right. An expected form appears only for
 * a cell the learner has already answered wrong — the same moment the lesson
 * quiz shows it — and never before.
 */

export type ConjugationExerciseCellView = {
  subjectCode: string;
  subjectLabel: string;
  /** `done` once the cell has been answered right. */
  status: "pending" | "done";
  /** The try the learner makes next: one more than the answers this cell has had. */
  tryNumber: number;
  /** A done cell: the form as the learner typed it. */
  doneAnswer: string | null;
  /** A cell answered wrong and not yet right: what was typed and what was expected, shown until it is typed again. */
  lastMiss: { entered: string; expected: string } | null;
  /** Sentence exercises only: the sentence split at its blank, the verb to put in brackets, and what it means. */
  sentence: {
    before: string;
    after: string;
    hint: string;
    translation: string;
  } | null;
};

export type ConjugationExerciseOutcomeView = {
  /** Every subject right on its first try. */
  isClean: boolean;
  /** Practice of a Mastered item: nothing moved, whatever the answers. */
  isSupplemental: boolean;
  subjectCount: number;
  firstTryCorrectCount: number;
  /** Where the item stands now, in the learner-facing words; `null` for supplemental practice. */
  stageLabel: string | null;
  direction: "advanced" | "held" | "dropped" | null;
  /** "in 1 day"; `null` when nothing is scheduled (Mastered, or supplemental). */
  nextReviewLabel: string | null;
  /** The subjects missed on their first try, with what was expected. */
  missed: { subjectLabel: string; entered: string; expected: string }[];
};

export type ConjugationExerciseView = {
  attemptId: string;
  kind: ConjugationExerciseKind;
  isSupplemental: boolean;
  learningItemId: string;
  tenseCode: string;
  infinitive: string;
  meaning: string;
  tenseLabel: string;
  /** The stage the exercise is for ("Stage 1 · Chart"); supplemental practice says so instead. */
  stageLabel: string;
  /** One cell per subject, in the language's order. */
  cells: ConjugationExerciseCellView[];
  /** The pending subjects in the order to ask them — the sentence screen's order. */
  queue: string[];
  requiredCount: number;
  doneCount: number;
  isFinished: boolean;
  outcome: ConjugationExerciseOutcomeView | null;
};

/** What happened to one answer just submitted. `expected` is set only when it was wrong. */
export type ConjugationAnswerResult = {
  subjectCode: string;
  tryNumber: number;
  isCorrect: boolean;
  entered: string;
  expected: string | null;
};

export type ConjugationExerciseSubmitResult = {
  exercise: ConjugationExerciseView;
  results: ConjugationAnswerResult[];
};

/** One exercise in a session, enough to show where the learner is; its content is read when it begins. */
export type ConjugationSessionStepView = {
  stepId: string;
  learningItemId: string;
  tenseCode: string;
  kind: ConjugationExerciseKind;
  isSupplemental: boolean;
  infinitive: string;
  meaning: string;
  tenseLabel: string;
  stageLabel: string;
};

export type ConjugationExerciseSessionView = {
  sessionId: string;
  languageCode: string;
  characterHelpers: string[];
  steps: ConjugationSessionStepView[];
};

/** What a visit to the session address finds: a lesson still ahead, or the exercises, or nothing to do. */
export type ConjugationSessionStartResult =
  | ConjugationLessonStartResult
  | ({ kind: "exercises" } & ConjugationExerciseSessionView);
