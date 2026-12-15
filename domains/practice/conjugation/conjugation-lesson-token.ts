import { readSignedState, signState } from "@/lib/signed-state";
import { env } from "@/lib/env";
import { LessonError } from "@/lib/errors/lesson-errors";

import {
  conjugationLessonStateSchema,
  type ConjugationLessonState,
} from "./conjugation-lesson-state";

/**
 * The signed ephemeral token for one Grammar Practice lesson (spec 28 §8,
 * ADR-017): the same mechanism, key and lifetime as a vocabulary lesson's
 * (`domains/lessons/lesson-token.ts`), so the two cannot drift apart in how
 * they are trusted.
 *
 * The key is shared with vocabulary lessons on purpose — it is the one secret
 * for "a lesson in progress" — which is why the payload carries its own
 * `purpose` and the schema insists on it: a token signed for one kind of lesson
 * is refused by the other's verifier, since neither payload has the other's
 * required fields. The signature protects integrity only, not secrecy, and the
 * payload holds nothing the learner could answer with.
 */

export async function signConjugationLessonState(
  state: ConjugationLessonState,
): Promise<string> {
  return signState(env.LESSON_STATE_SECRET, state);
}

export type VerifyConjugationLessonStateInput = {
  token: string;
  userId: string;
  languageId: string;
  now: number;
};

/**
 * Verifies signature, shape, ownership (user and language) and expiry in one
 * call, and throws the lesson flow's structured error on any failure — it
 * never returns a partially trusted state.
 */
export async function verifyConjugationLessonState({
  token,
  userId,
  languageId,
  now,
}: VerifyConjugationLessonStateInput): Promise<ConjugationLessonState> {
  const payload = await readSignedState(env.LESSON_STATE_SECRET, token);
  if (payload === null) throw new LessonError("LESSON_STATE_INVALID");

  const parsed = conjugationLessonStateSchema.safeParse(payload);
  if (!parsed.success) throw new LessonError("LESSON_STATE_INVALID");

  const state = parsed.data;
  if (state.userId !== userId) throw new LessonError("LESSON_STATE_INVALID");
  if (state.languageId !== languageId) {
    throw new LessonError("LESSON_STATE_INVALID");
  }
  if (now >= state.expiresAt) throw new LessonError("LESSON_STATE_EXPIRED");
  return state;
}
