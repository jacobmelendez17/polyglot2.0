"use server";

import { z } from "zod";

import type {
  ConjugationLessonCompletionResult,
  ConjugationLessonQuizResult,
} from "@/domains/practice/conjugation";
import {
  completeConjugationLesson,
  startConjugationLessonQuiz,
  submitConjugationLessonAnswer,
} from "@/domains/practice/conjugation/server";
import { requireUser } from "@/domains/users/server";
import { AppError } from "@/lib/errors/app-error";
import { LessonError } from "@/lib/errors/lesson-errors";

/**
 * Thin Server Action entry points for a Grammar Practice lesson (spec 28 §8),
 * shaped like the vocabulary lesson's (`app/(focus)/lessons/actions.ts`): every
 * payload is validated with Zod, every action re-authenticates and takes the
 * learner's identity from the session — never from the payload — and all
 * grading and completion rules live in `domains/practice/conjugation`. None of
 * these functions decides what is correct or whether a lesson is finished.
 */

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

/** A token carries up to 200 ticked verbs; this only bounds what the server will even parse. */
const tokenSchema = z.string().min(1).max(32_768);

async function requireLearner(): Promise<{
  userId: string;
  languageId: string;
}> {
  const user = await requireUser();
  return { userId: user.id, languageId: user.activeLanguageId };
}

async function runLessonAction<T>(
  fn: () => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    if (error instanceof LessonError || error instanceof AppError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    if (error instanceof z.ZodError) {
      return {
        ok: false,
        error: {
          code: "LESSON_STATE_INVALID",
          message: "That request could not be understood.",
        },
      };
    }
    // Never log the token, its decoded contents, or the learner's answer.
    console.error("Unexpected conjugation lesson action error", error);
    return {
      ok: false,
      error: {
        code: "UNKNOWN",
        message: "Something went wrong. Please try again.",
      },
    };
  }
}

const startQuizInputSchema = z.object({ token: tokenSchema });

export async function startConjugationLessonQuizAction(
  input: z.infer<typeof startQuizInputSchema>,
): Promise<ActionResult<ConjugationLessonQuizResult>> {
  return runLessonAction(async () => {
    const { token } = startQuizInputSchema.parse(input);
    const { userId, languageId } = await requireLearner();
    return startConjugationLessonQuiz({ token, userId, languageId });
  });
}

const submitAnswerInputSchema = z.object({
  token: tokenSchema,
  questionId: z.string().min(1).max(100),
  /** A form is a word or two; this only keeps a hostile payload from being graded at length. */
  answer: z.string().max(200),
});

export async function submitConjugationLessonAnswerAction(
  input: z.infer<typeof submitAnswerInputSchema>,
): Promise<ActionResult<ConjugationLessonQuizResult>> {
  return runLessonAction(async () => {
    const { token, questionId, answer } = submitAnswerInputSchema.parse(input);
    const { userId, languageId } = await requireLearner();
    return submitConjugationLessonAnswer({
      token,
      userId,
      languageId,
      questionId,
      answer,
    });
  });
}

/**
 * The real completion request. The client generates one idempotency key per
 * logical completion and **reuses it verbatim on retry**: a replay with the same
 * key returns the original answer instead of recording the lesson a second
 * time, and a reused key carrying a different lesson is refused (spec 08).
 */
const completeInputSchema = z.object({
  token: tokenSchema,
  idempotencyKey: z.string().uuid(),
});

export async function completeConjugationLessonAction(
  input: z.infer<typeof completeInputSchema>,
): Promise<ActionResult<ConjugationLessonCompletionResult>> {
  return runLessonAction(async () => {
    const { token, idempotencyKey } = completeInputSchema.parse(input);
    const { userId, languageId } = await requireLearner();
    return completeConjugationLesson({
      token,
      userId,
      languageId,
      idempotencyKey,
    });
  });
}
