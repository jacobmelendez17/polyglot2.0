import { db } from "@/db/client";
import {
  getEffectiveContentPreferences,
  resolveUserNow,
} from "@/domains/users/server";
import { LessonError } from "@/lib/errors/lesson-errors";
import { getRateLimiter } from "@/providers/rate-limit";

import * as exercises from "./conjugation-exercise-service";
import type {
  StartConjugationExerciseInput,
  SubmitConjugationExerciseAnswersInput,
} from "./conjugation-exercise-service";
import type {
  ConjugationExerciseSubmitResult,
  ConjugationExerciseView,
  ConjugationSessionStartResult,
} from "./conjugation-exercise-types";
import * as lessons from "./conjugation-lesson-service";
import type {
  CompleteConjugationLessonInput,
  StartConjugationLessonSessionInput,
  SubmitConjugationLessonAnswerInput,
} from "./conjugation-lesson-service";
import type {
  ConjugationLessonCompletionResult,
  ConjugationLessonQuizResult,
  ConjugationLessonReplay,
  ConjugationLessonStartResult,
} from "./conjugation-lesson-types";
import type { VerbGrammarProgressView } from "./conjugation-item-progress";
import {
  getConjugationSetup as getConjugationSetupInjectable,
  getVerbGrammarProgress as getVerbGrammarProgressInjectable,
} from "./conjugation-service";
import type {
  ConjugationSetupParams,
  ConjugationSetupView,
} from "./conjugation-types";

/**
 * Server-only entry point for Grammar Practice's learner side.
 * `conjugation-service.ts` and `conjugation-lesson-service.ts` take an injected
 * `DbClient` so they stay testable against a rolled-back transaction; this
 * binds the real database and resolves the learner's own NSFW preference here,
 * at the binding, the same way `databaseCurriculumReader` does — so the
 * injectable services never have to know Settings exists. Import from here only
 * in server-only files, never a `"use client"` component; `./index.ts` is the
 * client-safe surface.
 */

async function includeNsfwFor(userId: string): Promise<boolean> {
  const { showNsfwContent } = await getEffectiveContentPreferences(userId);
  return showNsfwContent;
}

export async function getConjugationSetup(input: {
  userId: string;
  languageId: string;
  params: ConjugationSetupParams;
}): Promise<ConjugationSetupView> {
  return getConjugationSetupInjectable(db, {
    ...input,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}

/**
 * A verb's Grammar Practice progress for its item page (spec 28 §18), or `null`
 * when the word has none to show. Reads the learner's own NSFW preference here,
 * like every other binding, so a hidden verb stays hidden.
 */
export async function getVerbGrammarProgress(input: {
  userId: string;
  learningItemId: string;
}): Promise<VerbGrammarProgressView | null> {
  return getVerbGrammarProgressInjectable(db, {
    ...input,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}

type WithoutNsfw<T> = Omit<T, "includeNsfw">;

/** Begins the first lesson still ahead for these filters (spec 28 §8). */
export async function startConjugationLessonSession(
  input: WithoutNsfw<StartConjugationLessonSessionInput>,
): Promise<ConjugationLessonStartResult> {
  return lessons.startConjugationLessonSession(db, {
    ...input,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}

export async function startConjugationLessonQuiz(input: {
  token: string;
  userId: string;
  languageId: string;
}): Promise<ConjugationLessonQuizResult> {
  return lessons.startConjugationLessonQuiz(db, input);
}

export async function submitConjugationLessonAnswer(
  input: SubmitConjugationLessonAnswerInput,
): Promise<ConjugationLessonQuizResult> {
  return lessons.submitConjugationLessonAnswer(db, input);
}

/**
 * Recording a completed lesson is a learner-state write, so it is rate limited
 * through the same fail-closed policy as vocabulary lesson completion
 * (`lesson-complete`, architecture.md's invariant 42) before any work happens.
 * The check lives here, not in the service, for the same reason as everywhere
 * else: the rate-limit provider is `server-only` and would make the service
 * untestable against a rolled-back transaction.
 */
export async function completeConjugationLesson(
  input: WithoutNsfw<CompleteConjugationLessonInput>,
): Promise<ConjugationLessonCompletionResult> {
  const decision = await getRateLimiter().check({
    policy: "lesson-complete",
    subject: input.userId,
  });
  if (!decision.allowed) {
    throw new LessonError(
      "RATE_LIMITED",
      `Please slow down and try again in ${decision.retryAfterSeconds}s.`,
    );
  }
  // The sandbox clock applies to when the lesson counts as completed, so a
  // persona simulating a future date never contradicts its own perceived now.
  const now = input.now ?? (await resolveUserNow(db, input.userId));
  return lessons.completeConjugationLesson(db, {
    ...input,
    now,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}

/** A completed lesson, to read again; `null` when it is not exactly that. */
export async function getConjugationLessonReplay(input: {
  userId: string;
  languageId: string;
  lessonKey: string;
  tenseCode: string;
}): Promise<ConjugationLessonReplay | null> {
  return lessons.getConjugationLessonReplay(db, {
    ...input,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}

/**
 * What a visit to the session address finds: the first lesson still ahead, or
 * the session's exercises once none is (spec 28 §8, §9).
 */
export async function startConjugationSession(
  input: WithoutNsfw<StartConjugationLessonSessionInput>,
): Promise<ConjugationSessionStartResult> {
  return exercises.startConjugationSession(db, {
    ...input,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}

/**
 * Beginning an exercise and answering it write learner state, so both go
 * through the fail-closed `conjugation-exercise` policy before any work
 * happens — at the binding, for the same reason as lesson completion above.
 */
async function enforceExerciseRateLimit(userId: string): Promise<void> {
  const decision = await getRateLimiter().check({
    policy: "conjugation-exercise",
    subject: userId,
  });
  if (!decision.allowed) {
    throw new LessonError(
      "RATE_LIMITED",
      `Please slow down and try again in ${decision.retryAfterSeconds}s.`,
    );
  }
}

export async function startConjugationExercise(
  input: WithoutNsfw<Omit<StartConjugationExerciseInput, "now" | "random">>,
): Promise<ConjugationExerciseView> {
  await enforceExerciseRateLimit(input.userId);
  // The sandbox clock decides when an exercise counts as started and when an
  // item is due, so a persona simulating a future date never contradicts itself.
  const now = await resolveUserNow(db, input.userId);
  return exercises.startConjugationExercise(db, {
    ...input,
    now,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}

export async function submitConjugationExerciseAnswers(
  input: WithoutNsfw<Omit<SubmitConjugationExerciseAnswersInput, "now">>,
): Promise<ConjugationExerciseSubmitResult> {
  await enforceExerciseRateLimit(input.userId);
  const now = await resolveUserNow(db, input.userId);
  return exercises.submitConjugationExerciseAnswers(db, {
    ...input,
    now,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}

/** Logs that a session reached its summary, once (the Practice hub's activity). */
export async function recordConjugationSession(input: {
  userId: string;
  languageId: string;
  sessionId: string;
  attemptIds: string[];
}): Promise<{ recorded: boolean }> {
  await enforceExerciseRateLimit(input.userId);
  const now = await resolveUserNow(db, input.userId);
  return exercises.recordConjugationSession(db, {
    ...input,
    now,
    includeNsfw: await includeNsfwFor(input.userId),
  });
}
