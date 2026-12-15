/**
 * Grading for a Grammar Practice lesson's quiz (spec 28 §8, owner decision
 * 2026-12-14): the learner types a form and it is right only if it **is** one
 * of the published answers — accents matter, and there is no forgiveness for a
 * typo.
 *
 * That is deliberately not `checkAnswer` (`lib/answer-checking`), which accepts
 * an answer one letter away once it is longer than three. For a vocabulary word
 * that kindness is right; for a conjugation it would call `hablo` and `hablé`
 * the same thing, or `habla` and `hablas` — and telling those apart is exactly
 * what a conjugation quiz is for. It is named for the lesson quiz, not for
 * conjugation answers in general, because how strict the later practice
 * exercises are is still an open decision (spec 28 §23, "Answer tolerance").
 */

/**
 * What two answers are compared as. Unicode is normalized, so `é` typed as one
 * character or as `e` plus a combining accent is the same answer — that is the
 * same letter, not forgiveness. Case and the spacing between and around words
 * are ignored, as they are for every answer in the app.
 */
export function normalizeLessonAnswer(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

/** Whether `answer` is exactly one of the published forms. An empty answer is never right. */
export function gradeLessonQuizAnswer({
  answer,
  acceptedForms,
}: {
  answer: string;
  /** The form and its accepted variations, as published. */
  acceptedForms: readonly string[];
}): { isCorrect: boolean } {
  const normalized = normalizeLessonAnswer(answer);
  if (normalized === "") return { isCorrect: false };
  return {
    isCorrect: acceptedForms.some(
      (form) => normalizeLessonAnswer(form) === normalized,
    ),
  };
}
