import { and, count, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  practiceSessions,
  userConjugationAnswers,
  userConjugationAttempts,
  userConjugationLessonCompletions,
  userConjugationProgress,
  userItemProgress,
} from "@/db/schema";
import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";
import {
  createConjugation,
  createLearnedVerb,
  createLearner,
  createLevel,
  createSharedLesson,
  createUnsupportedLanguage,
  ensureSpanish,
  recordLessonCompletion,
  setConjugationProgress,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";

import { deleteAllLearnerApplicationData } from "./account-reset-repository";
import { resetGrammarPractice } from "./grammar-practice-reset-service";

/**
 * Spec 28 §19 against the real database: Reset Grammar Practice clears exactly
 * the learner's Grammar Practice state for one language and nothing else, and
 * Reset Entire Account clears all of it.
 */

const NOW = new Date("2026-12-15T12:00:00.000Z");

/** Gives `userId` a full set of Grammar Practice state in one language: a completed lesson, a stage, an unfinished exercise with an answer, and a logged session. */
async function seedGrammarPractice(
  tx: TestTx,
  userId: string,
  languageId: string,
) {
  const unique = crypto.randomUUID().slice(0, 8);
  const level = await createLevel(tx, { languageId, unlockedFor: [userId] });
  const learningItemId = await createLearnedVerb(tx, {
    userId,
    languageId,
    levelId: level.levelId,
    groupId: level.groupId,
    term: `verb-${unique}`,
    stage: "familiar_1",
  });
  await createConjugation(tx, { languageId, learningItemId });
  const lessonId = await createSharedLesson(tx, {
    languageId,
    groupCode: `group-${unique}`,
  });
  await recordLessonCompletion(tx, { userId, languageId, lessonId });
  await setConjugationProgress(tx, {
    userId,
    languageId,
    learningItemId,
    stage: "stage_2",
    nextReviewAt: NOW,
  });
  const [attempt] = await tx
    .insert(userConjugationAttempts)
    .values({
      userId,
      languageId,
      learningItemId,
      tenseCode: "present_indicative",
      kind: "simple",
      stageBefore: "stage_2",
    })
    .returning({ id: userConjugationAttempts.id });
  await tx.insert(userConjugationAnswers).values({
    attemptId: attempt!.id,
    sequence: 1,
    subjectCode: "yo",
    tryNumber: 1,
    answer: "wrong",
    isCorrect: false,
  });
  await tx.insert(practiceSessions).values({
    userId,
    languageId,
    practiceType: "conjugation",
    completedAt: NOW,
    sourceSessionId: crypto.randomUUID(),
  });
  return { learningItemId };
}

/** A learner with Grammar Practice state in two languages, and another learner with state of their own. */
async function world(tx: TestTx) {
  const spanishId = await ensureSpanish(tx);
  const otherLanguageId = await createUnsupportedLanguage(tx);
  const userId = await createLearner(tx, spanishId);
  const bystanderId = await createLearner(tx, spanishId);

  const { learningItemId } = await seedGrammarPractice(tx, userId, spanishId);
  await seedGrammarPractice(tx, userId, otherLanguageId);
  await seedGrammarPractice(tx, bystanderId, spanishId);
  return { spanishId, otherLanguageId, userId, bystanderId, learningItemId };
}
type World = Awaited<ReturnType<typeof world>>;

/**
 * How much of each kind of state a learner has, in one language or (left out)
 * in all of them: the Grammar Practice tables, plus the two things a Grammar
 * Practice reset must leave alone — the Practice activity log and core SRS.
 */
async function tally(tx: TestTx, userId: string, languageId?: string) {
  const scoped = (language: Parameters<typeof eq>[0]) =>
    languageId === undefined ? undefined : eq(language, languageId);

  const [progress] = await tx
    .select({ n: count() })
    .from(userConjugationProgress)
    .where(
      and(
        eq(userConjugationProgress.userId, userId),
        scoped(userConjugationProgress.languageId),
      ),
    );
  const [lessons] = await tx
    .select({ n: count() })
    .from(userConjugationLessonCompletions)
    .where(
      and(
        eq(userConjugationLessonCompletions.userId, userId),
        scoped(userConjugationLessonCompletions.languageId),
      ),
    );
  const [attempts] = await tx
    .select({ n: count() })
    .from(userConjugationAttempts)
    .where(
      and(
        eq(userConjugationAttempts.userId, userId),
        scoped(userConjugationAttempts.languageId),
      ),
    );
  const [answers] = await tx
    .select({ n: count() })
    .from(userConjugationAnswers)
    .innerJoin(
      userConjugationAttempts,
      eq(userConjugationAnswers.attemptId, userConjugationAttempts.id),
    )
    .where(
      and(
        eq(userConjugationAttempts.userId, userId),
        scoped(userConjugationAttempts.languageId),
      ),
    );
  const [sessions] = await tx
    .select({ n: count() })
    .from(practiceSessions)
    .where(
      and(
        eq(practiceSessions.userId, userId),
        scoped(practiceSessions.languageId),
      ),
    );
  const [core] = await tx
    .select({ n: count() })
    .from(userItemProgress)
    .where(
      and(
        eq(userItemProgress.userId, userId),
        scoped(userItemProgress.languageId),
      ),
    );

  return {
    progress: progress!.n,
    lessons: lessons!.n,
    attempts: attempts!.n,
    answers: answers!.n,
    sessions: sessions!.n,
    core: core!.n,
  };
}

const SEEDED = {
  progress: 1,
  lessons: 1,
  attempts: 1,
  answers: 1,
  sessions: 1,
  core: 1,
};
const NOTHING_LEFT = {
  progress: 0,
  lessons: 0,
  attempts: 0,
  answers: 0,
  sessions: 0,
  core: 0,
};

describe("resetGrammarPractice", () => {
  const reset = (tx: TestTx, w: World, idempotencyKey = crypto.randomUUID()) =>
    resetGrammarPractice(tx, {
      userId: w.userId,
      languageId: w.spanishId,
      idempotencyKey,
    });

  it("clears the language's lessons, stages, schedules, exercises and their answers — and keeps everything else", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const before = {
        spanish: await tally(tx, w.userId, w.spanishId),
        otherLanguage: await tally(tx, w.userId, w.otherLanguageId),
        bystander: await tally(tx, w.bystanderId),
      };
      // The test would prove nothing if there were nothing to clear or keep.
      expect(before.spanish).toEqual(SEEDED);
      expect(before.otherLanguage).toEqual(SEEDED);
      expect(before.bystander).toEqual(SEEDED);

      // One stage and one completed lesson are what the learner is told was cleared.
      expect(await reset(tx, w)).toEqual({ affectedItemCount: 2 });

      expect(await tally(tx, w.userId, w.spanishId)).toEqual({
        progress: 0,
        lessons: 0,
        attempts: 0,
        answers: 0,
        // The activity log and core vocabulary SRS are not Grammar Practice state.
        sessions: 1,
        core: 1,
      });
      expect(await tally(tx, w.userId, w.otherLanguageId)).toEqual(
        before.otherLanguage,
      );
      expect(await tally(tx, w.bystanderId)).toEqual(before.bystander);
    });
  });

  it("replays a retried request instead of running a second reset", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const key = crypto.randomUUID();
      const first = await reset(tx, w, key);

      // Practice done after the reset must survive a retry of the same click.
      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.spanishId,
        learningItemId: w.learningItemId,
        stage: "stage_1",
      });
      const again = await reset(tx, w, key);

      expect(again).toEqual(first);
      expect((await tally(tx, w.userId, w.spanishId)).progress).toBe(1);
    });
  });

  it("is harmless when there is nothing left to reset", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await reset(tx, w);
      expect(await reset(tx, w)).toEqual({ affectedItemCount: 0 });
    });
  });
});

describe("Reset Entire Account", () => {
  it("also clears Grammar Practice in every language, and the Practice activity log", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const bystander = await tally(tx, w.bystanderId);

      await deleteAllLearnerApplicationData(tx, w.userId);

      expect(await tally(tx, w.userId)).toEqual(NOTHING_LEFT);
      expect(await tally(tx, w.bystanderId)).toEqual(bystander);
    });
  });
});
