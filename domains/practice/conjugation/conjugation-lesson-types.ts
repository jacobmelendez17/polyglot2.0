import type {
  ConjugationFormBreakdown,
  ConjugationLessonContent,
  ConjugationLessonKind,
} from "@/domains/curriculum/conjugation";

/**
 * What a learner's lesson screens are given (spec 28 §8). Client-safe types
 * only: none of these carries an expected answer, a signing key or another
 * learner's data, and the token a screen holds is opaque to it.
 */

export type ConjugationLessonPhase = "study" | "quiz" | "complete";

/** One row of the verb's chart: a subject and its form, split where the form follows or departs from the regular pattern. */
export type ConjugationLessonChartRow = {
  subjectCode: string;
  subjectLabel: string;
  form: string;
  /** `null` when no pattern applies, so the form is shown whole and never split by a guess. */
  breakdown: ConjugationFormBreakdown | null;
};

/** The ending a regular verb takes for one subject. */
export type ConjugationLessonEndingRow = {
  subjectCode: string;
  subjectLabel: string;
  ending: string;
};

/** Everything the study screen shows for one lesson. */
export type ConjugationLessonStudyView = {
  kind: ConjugationLessonKind;
  /** "Regular -AR verbs · Present indicative", or "tener (irregular) · Present indicative". */
  title: string;
  tenseLabel: string;
  /** Shared lessons: "-AR". */
  groupLabel: string | null;
  /** The verb the chart belongs to — the lesson's worked example. `null` only when a replay has no such verb to show. */
  verb: { infinitive: string; meaning: string } | null;
  /** The verb's forms, in chart order. `null` when there is no verb to show. */
  chart: ConjugationLessonChartRow[] | null;
  /** Shared lessons: the endings that make a regular verb in this pattern. */
  endings: ConjugationLessonEndingRow[] | null;
  /** The administrator's published teaching text. */
  content: ConjugationLessonContent;
};

export type ConjugationLessonStartResult =
  /** Grammar Practice is not open to this learner right now (another language, or not unlocked); the setup page says why. */
  | { kind: "unavailable"; reason: "unsupported_language" | "locked" }
  /** Nothing to teach for these settings: every lesson is done, or none is published. */
  | { kind: "empty" }
  | {
      kind: "session";
      token: string;
      sessionId: string;
      study: ConjugationLessonStudyView;
      /** Accented letters the quiz input offers (spec 07 §27), from configuration. */
      characterHelpers: string[];
      languageCode: string;
    };

export type ConjugationLessonQuestionView = {
  questionId: string;
  subjectCode: string;
  /** What the learner sees for the subject ("yo", "él / ella / usted"). */
  subjectLabel: string;
  infinitive: string;
  meaning: string;
  tenseLabel: string;
};

export type ConjugationLessonQuizStats = {
  requiredCount: number;
  satisfiedCount: number;
  attempts: number;
  correctAttempts: number;
};

export type ConjugationLessonFeedback =
  | { kind: "correct" }
  /** `expectedAnswer` is shown only after a wrong answer, never before. */
  | { kind: "incorrect"; userAnswer: string; expectedAnswer: string }
  /** An empty submission is not an attempt and changes nothing. */
  | { kind: "empty" };

/** What the quiz returns after it starts and after every answer. */
export type ConjugationLessonQuizResult = {
  token: string;
  phase: "quiz" | "complete";
  /** Present while the quiz is running. */
  currentQuestion?: ConjugationLessonQuestionView;
  quizStats: ConjugationLessonQuizStats;
  feedback?: ConjugationLessonFeedback;
  characterHelpers: string[];
};

export type ConjugationLessonCompletionResult = {
  title: string;
  /** Whole percent of answers that were right first time. A quiz with no wrong answer is 100. */
  accuracy: number;
  /** The learner had already completed this lesson (another tab, or a retry): nothing new was recorded. */
  alreadyCompleted: boolean;
  /** Lessons still waiting in the same session settings. */
  remainingLessonCount: number;
  /** What the session goes on to: another lesson, the exercises once the lessons are done, or nothing. */
  nextStep: "lesson" | "exercises" | null;
  /** The session to continue with, or `null` when nothing is left to do. */
  nextHref: string | null;
};

/** A completed lesson, to read again — with the language its pronunciation controls speak in. */
export type ConjugationLessonReplay = {
  study: ConjugationLessonStudyView;
  languageCode: string;
};
