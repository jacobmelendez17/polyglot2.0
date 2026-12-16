/**
 * The rules of one Grammar Practice exercise, as pure functions of the answers
 * given (spec 28 §9, owner decision 2026-12-15). Nothing here reads a database:
 * the answers are rows, and what the exercise looks like now — what is still to
 * answer, whether it is finished, whether it was clean — is worked out from them
 * every time, so the browser never holds the only copy of anything.
 *
 * - A subject is **done** once it has been answered right.
 * - A wrong answer comes back: the subject stays pending until it is typed right.
 * - The **first try** of each subject alone decides whether the exercise was
 *   clean; correcting a miss later never erases it.
 */

export type AttemptAnswer = {
  subjectCode: string;
  /** 1 for the first answer to this subject, 2 for the next, and so on. */
  tryNumber: number;
  isCorrect: boolean;
};

export type AttemptProgress = {
  /**
   * The subjects still to be answered right, in the order they should be asked:
   * those not tried yet first, in the language's order, then those answered
   * wrong, in the order they were last missed — so a missed sentence comes back
   * after the ones the learner has not seen.
   */
  pending: string[];
  /** The subjects answered right, in the language's order. */
  done: string[];
  /** The subjects whose first try was wrong, in the language's order. Correcting them later does not remove them. */
  missedFirstTry: string[];
  /** How many answers each subject has had. */
  tries: Record<string, number>;
  isComplete: boolean;
  /** Complete, and no subject was missed on its first try. */
  isClean: boolean;
};

/**
 * `subjects` are the required subject codes in the language's order; `answers`
 * are the recorded answers in the order they were given.
 */
export function deriveAttemptProgress(
  subjects: readonly string[],
  answers: readonly AttemptAnswer[],
): AttemptProgress {
  const tries: Record<string, number> = {};
  const firstTryCorrect = new Map<string, boolean>();
  const lastAnswer = new Map<
    string,
    { isCorrect: boolean; position: number }
  >();

  answers.forEach((answer, position) => {
    tries[answer.subjectCode] = (tries[answer.subjectCode] ?? 0) + 1;
    if (answer.tryNumber === 1) {
      firstTryCorrect.set(answer.subjectCode, answer.isCorrect);
    }
    lastAnswer.set(answer.subjectCode, {
      isCorrect: answer.isCorrect,
      position,
    });
  });
  for (const subject of subjects) tries[subject] ??= 0;

  const done = subjects.filter((s) => lastAnswer.get(s)?.isCorrect === true);
  const notDone = subjects.filter((s) => lastAnswer.get(s)?.isCorrect !== true);
  const untried = notDone.filter((s) => !lastAnswer.has(s));
  const missed = notDone
    .filter((s) => lastAnswer.has(s))
    .sort(
      (a, b) =>
        lastAnswer.get(a)!.position - lastAnswer.get(b)!.position ||
        subjects.indexOf(a) - subjects.indexOf(b),
    );
  const missedFirstTry = subjects.filter(
    (s) => firstTryCorrect.get(s) === false,
  );
  const isComplete = subjects.length > 0 && notDone.length === 0;

  return {
    pending: [...untried, ...missed],
    done,
    missedFirstTry,
    tries,
    isComplete,
    isClean: isComplete && missedFirstTry.length === 0,
  };
}

export type SubmittedAnswer = {
  subjectCode: string;
  /** The try the client believes it is making: one more than the tries it has seen. */
  tryNumber: number;
  answer: string;
};

export type AnswerPlan =
  | {
      ok: true;
      /** New answers to grade and record, in the order submitted. */
      fresh: SubmittedAnswer[];
      /** Answers that are already on record (a retry or a double click): nothing to do but report them again. */
      replayed: SubmittedAnswer[];
    }
  | {
      ok: false;
      reason: "unknown_subject" | "duplicate_subject" | "skipped_try";
    };

/**
 * What to do with a submission of answers, given what is already recorded —
 * the rule that makes answering idempotent without a key. The client names the
 * try it is making; a try that is already on record is a replay and is
 * reported again but never recorded twice, a try more than one ahead is a
 * client that has lost track and is refused, and an answer for a subject that is
 * already done is dropped (the screen it came from was out of date).
 */
export function planAnswerRecording(
  subjects: readonly string[],
  existing: AttemptProgress,
  submitted: readonly SubmittedAnswer[],
): AnswerPlan {
  const seen = new Set<string>();
  const fresh: SubmittedAnswer[] = [];
  const replayed: SubmittedAnswer[] = [];

  for (const answer of submitted) {
    if (!subjects.includes(answer.subjectCode)) {
      return { ok: false, reason: "unknown_subject" };
    }
    if (seen.has(answer.subjectCode)) {
      return { ok: false, reason: "duplicate_subject" };
    }
    seen.add(answer.subjectCode);

    const recorded = existing.tries[answer.subjectCode] ?? 0;
    if (answer.tryNumber <= recorded) {
      replayed.push(answer);
    } else if (answer.tryNumber > recorded + 1) {
      return { ok: false, reason: "skipped_try" };
    } else if (!existing.done.includes(answer.subjectCode)) {
      fresh.push(answer);
    }
  }
  return { ok: true, fresh, replayed };
}
