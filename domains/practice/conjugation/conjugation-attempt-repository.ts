import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import {
  practiceSessions,
  userConjugationAnswers,
  userConjugationAttempts,
  userConjugationProgress,
} from "@/db/schema";

import type {
  ConjugationExerciseKind,
  ConjugationProgressEntry,
  ConjugationStage,
} from "./conjugation-types";

/**
 * Reads and writes of a learner's Grammar Practice exercises (spec 28 §9),
 * taken by an injected `DbClient` so the exercise service can run them inside
 * its one transaction and tests can run them inside a rolled-back one. Nothing
 * here decides anything — what is right, when an exercise is finished, where it
 * leaves an item — those are `conjugation-attempt.ts`, `conjugation-schedule.ts`
 * and the service. These functions move rows.
 */

/** Which sentence an exercise gave for one subject, fixed when the exercise began. */
export type AttemptPrompt = { subjectCode: string; sentenceId: string };

export type StoredAttempt = {
  id: string;
  userId: string;
  languageId: string;
  learningItemId: string;
  tenseCode: string;
  kind: ConjugationExerciseKind;
  isSupplemental: boolean;
  stageBefore: ConjugationStage;
  status: "in_progress" | "finished";
  /** Sentence exercises only. */
  prompts: AttemptPrompt[] | null;
  isClean: boolean | null;
  stageAfter: ConjugationStage | null;
  nextReviewAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type StoredAnswer = {
  sequence: number;
  subjectCode: string;
  tryNumber: number;
  answer: string;
  isCorrect: boolean;
};

type AttemptRow = typeof userConjugationAttempts.$inferSelect;

function parsePrompts(value: unknown): AttemptPrompt[] | null {
  if (!Array.isArray(value)) return null;
  const prompts: AttemptPrompt[] = [];
  for (const entry of value) {
    if (
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as AttemptPrompt).subjectCode === "string" &&
      typeof (entry as AttemptPrompt).sentenceId === "string"
    ) {
      prompts.push({
        subjectCode: (entry as AttemptPrompt).subjectCode,
        sentenceId: (entry as AttemptPrompt).sentenceId,
      });
    }
  }
  return prompts;
}

function toStoredAttempt(row: AttemptRow): StoredAttempt {
  return {
    id: row.id,
    userId: row.userId,
    languageId: row.languageId,
    learningItemId: row.learningItemId,
    tenseCode: row.tenseCode,
    kind: row.kind,
    isSupplemental: row.isSupplemental,
    stageBefore: row.stageBefore,
    status: row.status,
    prompts: parsePrompts(row.prompts),
    isClean: row.isClean,
    stageAfter: row.stageAfter,
    nextReviewAt: row.nextReviewAt,
    finishedAt: row.finishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** The learner's unfinished exercise for one verb and tense, if any — locked, so two requests on it take turns. */
export async function lockOpenAttempt(
  db: DbClient,
  input: { userId: string; learningItemId: string; tenseCode: string },
): Promise<StoredAttempt | null> {
  const [row] = await db
    .select()
    .from(userConjugationAttempts)
    .where(
      and(
        eq(userConjugationAttempts.userId, input.userId),
        eq(userConjugationAttempts.learningItemId, input.learningItemId),
        eq(userConjugationAttempts.tenseCode, input.tenseCode),
        eq(userConjugationAttempts.status, "in_progress"),
      ),
    )
    .limit(1)
    .for("update");
  return row ? toStoredAttempt(row) : null;
}

/** One exercise by id, only if it is this learner's — locked. Anyone else's is `null`, the same answer as no such exercise. */
export async function lockAttemptForUser(
  db: DbClient,
  input: { attemptId: string; userId: string },
): Promise<StoredAttempt | null> {
  const [row] = await db
    .select()
    .from(userConjugationAttempts)
    .where(
      and(
        eq(userConjugationAttempts.id, input.attemptId),
        eq(userConjugationAttempts.userId, input.userId),
      ),
    )
    .limit(1)
    .for("update");
  return row ? toStoredAttempt(row) : null;
}

/**
 * Begins an exercise. `null` when the learner already has one open for this
 * verb and tense — the partial unique index said no — which the caller treats
 * as "somebody (another tab) began it first" and reads the open one instead.
 */
export async function insertAttempt(
  db: DbClient,
  input: {
    userId: string;
    languageId: string;
    learningItemId: string;
    tenseCode: string;
    kind: ConjugationExerciseKind;
    isSupplemental: boolean;
    stageBefore: ConjugationStage;
    prompts: AttemptPrompt[] | null;
    now: Date;
  },
): Promise<StoredAttempt | null> {
  const [row] = await db
    .insert(userConjugationAttempts)
    .values({
      userId: input.userId,
      languageId: input.languageId,
      learningItemId: input.learningItemId,
      tenseCode: input.tenseCode,
      kind: input.kind,
      isSupplemental: input.isSupplemental,
      stageBefore: input.stageBefore,
      prompts: input.prompts,
      createdAt: input.now,
      updatedAt: input.now,
    })
    .onConflictDoNothing()
    .returning();
  return row ? toStoredAttempt(row) : null;
}

export async function deleteAttempt(
  db: DbClient,
  attemptId: string,
): Promise<void> {
  // Its answers go with it (cascade).
  await db
    .delete(userConjugationAttempts)
    .where(eq(userConjugationAttempts.id, attemptId));
}

export async function listAnswers(
  db: DbClient,
  attemptId: string,
): Promise<StoredAnswer[]> {
  return db
    .select({
      sequence: userConjugationAnswers.sequence,
      subjectCode: userConjugationAnswers.subjectCode,
      tryNumber: userConjugationAnswers.tryNumber,
      answer: userConjugationAnswers.answer,
      isCorrect: userConjugationAnswers.isCorrect,
    })
    .from(userConjugationAnswers)
    .where(eq(userConjugationAnswers.attemptId, attemptId))
    .orderBy(asc(userConjugationAnswers.sequence));
}

/**
 * Records answers. A row that is already there — the same try for the same
 * subject — is left exactly as it was, which is what makes a double-submitted
 * answer record once; the rows that were actually written are returned.
 */
export async function insertAnswers(
  db: DbClient,
  attemptId: string,
  answers: readonly (StoredAnswer & { answeredAt: Date })[],
): Promise<StoredAnswer[]> {
  if (answers.length === 0) return [];
  return db
    .insert(userConjugationAnswers)
    .values(answers.map((answer) => ({ attemptId, ...answer })))
    .onConflictDoNothing()
    .returning({
      sequence: userConjugationAnswers.sequence,
      subjectCode: userConjugationAnswers.subjectCode,
      tryNumber: userConjugationAnswers.tryNumber,
      answer: userConjugationAnswers.answer,
      isCorrect: userConjugationAnswers.isCorrect,
    });
}

export async function touchAttempt(
  db: DbClient,
  attemptId: string,
  now: Date,
): Promise<void> {
  await db
    .update(userConjugationAttempts)
    .set({ updatedAt: now })
    .where(eq(userConjugationAttempts.id, attemptId));
}

/** Closes an exercise: `finished` can only be reached once, here, together with how it ended. */
export async function finishAttempt(
  db: DbClient,
  attemptId: string,
  input: {
    isClean: boolean;
    stageAfter: ConjugationStage | null;
    nextReviewAt: Date | null;
    now: Date;
  },
): Promise<void> {
  await db
    .update(userConjugationAttempts)
    .set({
      status: "finished",
      isClean: input.isClean,
      stageAfter: input.stageAfter,
      nextReviewAt: input.nextReviewAt,
      finishedAt: input.now,
      updatedAt: input.now,
    })
    .where(eq(userConjugationAttempts.id, attemptId));
}

/** The learner's progress for one verb and tense, or `null` when they have not entered the progression. */
export async function getConjugationProgress(
  db: DbClient,
  input: { userId: string; learningItemId: string; tenseCode: string },
): Promise<ConjugationProgressEntry | null> {
  const [row] = await db
    .select({
      learningItemId: userConjugationProgress.learningItemId,
      tenseCode: userConjugationProgress.tenseCode,
      stage: userConjugationProgress.stage,
      nextReviewAt: userConjugationProgress.nextReviewAt,
    })
    .from(userConjugationProgress)
    .where(
      and(
        eq(userConjugationProgress.userId, input.userId),
        eq(userConjugationProgress.learningItemId, input.learningItemId),
        eq(userConjugationProgress.tenseCode, input.tenseCode),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Writes where a finished exercise leaves an item: enters the progression, or moves within it. */
export async function upsertConjugationProgress(
  db: DbClient,
  input: {
    userId: string;
    languageId: string;
    learningItemId: string;
    tenseCode: string;
    stage: ConjugationStage;
    nextReviewAt: Date | null;
    now: Date;
  },
): Promise<void> {
  await db
    .insert(userConjugationProgress)
    .values({
      userId: input.userId,
      languageId: input.languageId,
      learningItemId: input.learningItemId,
      tenseCode: input.tenseCode,
      stage: input.stage,
      nextReviewAt: input.nextReviewAt,
      createdAt: input.now,
      updatedAt: input.now,
    })
    .onConflictDoUpdate({
      target: [
        userConjugationProgress.userId,
        userConjugationProgress.learningItemId,
        userConjugationProgress.tenseCode,
      ],
      set: {
        stage: input.stage,
        nextReviewAt: input.nextReviewAt,
        updatedAt: input.now,
      },
    });
}

/**
 * Applies spec 20's Vacation Scheduling rule to every one of a learner's
 * Grammar Practice review dates, in one statement — the SQL form of
 * `calculateVacationAdjustedReview`, exactly as vocabulary reviews and Ghost
 * reviews have it (spec 28 §23, owner decision 2026-12-15: "conjugation due
 * dates shift by the vacation length").
 *
 * The row's `updated_at` is the anchor for when the item's current wait began:
 * every stage change writes it, so it is "when this item was last practiced".
 * A wait that began before the vacation simply shifts by its length; one that
 * began during it (an item practiced mid-vacation) starts counting when the
 * vacation ends. The anchor is left as it was — the shift is not a new wait.
 *
 * Account-wide (every language), like the vocabulary adjustment. A Mastered
 * item has no date, so it is left alone. Called from the transaction that
 * closes the vacation period, so the shift happens exactly once.
 */
export async function applyConjugationVacationSchedulingAdjustment(
  db: DbClient,
  userId: string,
  vacationStartedAt: Date,
  vacationEndedAt: Date,
): Promise<void> {
  const waitStartedAt = userConjugationProgress.updatedAt;

  await db
    .update(userConjugationProgress)
    .set({
      nextReviewAt: sql`CASE
        WHEN ${waitStartedAt} <= ${vacationStartedAt}
          THEN ${userConjugationProgress.nextReviewAt} + (${vacationEndedAt}::timestamptz - ${vacationStartedAt}::timestamptz)
        ELSE ${vacationEndedAt}::timestamptz + (${userConjugationProgress.nextReviewAt} - ${waitStartedAt})
      END`,
      updatedAt: sql`${userConjugationProgress.updatedAt}`,
    })
    .where(
      and(
        eq(userConjugationProgress.userId, userId),
        isNotNull(userConjugationProgress.nextReviewAt),
      ),
    );
}

/**
 * The sentences the learner was last given for this verb, tense and kind, by
 * subject — so the next set avoids them where it has a choice. Reads the most
 * recent earlier exercise of that kind, finished or not.
 */
export async function getLastShownSentenceIds(
  db: DbClient,
  input: {
    userId: string;
    learningItemId: string;
    tenseCode: string;
    kind: ConjugationExerciseKind;
  },
): Promise<Map<string, string>> {
  const [row] = await db
    .select({ prompts: userConjugationAttempts.prompts })
    .from(userConjugationAttempts)
    .where(
      and(
        eq(userConjugationAttempts.userId, input.userId),
        eq(userConjugationAttempts.learningItemId, input.learningItemId),
        eq(userConjugationAttempts.tenseCode, input.tenseCode),
        eq(userConjugationAttempts.kind, input.kind),
      ),
    )
    .orderBy(
      desc(userConjugationAttempts.createdAt),
      desc(userConjugationAttempts.id),
    )
    .limit(1);
  const map = new Map<string, string>();
  for (const prompt of parsePrompts(row?.prompts) ?? []) {
    map.set(prompt.subjectCode, prompt.sentenceId);
  }
  return map;
}

/** What a learner's finished, graded exercises add up to for one verb and tense: the item page's statistics. */
export type ConjugationItemStatistics = {
  learningItemId: string;
  tenseCode: string;
  exercisesFinished: number;
  /** Of the first tries across those exercises. */
  firstTryAnswers: number;
  firstTryCorrect: number;
};

export async function listConjugationStatistics(
  db: DbClient,
  input: { userId: string; learningItemId: string },
): Promise<ConjugationItemStatistics[]> {
  const finished = await db
    .select({
      id: userConjugationAttempts.id,
      tenseCode: userConjugationAttempts.tenseCode,
    })
    .from(userConjugationAttempts)
    .where(
      and(
        eq(userConjugationAttempts.userId, input.userId),
        eq(userConjugationAttempts.learningItemId, input.learningItemId),
        eq(userConjugationAttempts.status, "finished"),
        eq(userConjugationAttempts.isSupplemental, false),
      ),
    );
  if (finished.length === 0) return [];

  const firstTries = await db
    .select({
      attemptId: userConjugationAnswers.attemptId,
      total: sql<number>`count(*)::int`,
      correct: sql<number>`count(*) filter (where ${userConjugationAnswers.isCorrect})::int`,
    })
    .from(userConjugationAnswers)
    .where(
      and(
        inArray(
          userConjugationAnswers.attemptId,
          finished.map((attempt) => attempt.id),
        ),
        eq(userConjugationAnswers.tryNumber, 1),
      ),
    )
    .groupBy(userConjugationAnswers.attemptId);
  const byAttempt = new Map(firstTries.map((row) => [row.attemptId, row]));

  const byTense = new Map<string, ConjugationItemStatistics>();
  for (const attempt of finished) {
    const entry = byTense.get(attempt.tenseCode) ?? {
      learningItemId: input.learningItemId,
      tenseCode: attempt.tenseCode,
      exercisesFinished: 0,
      firstTryAnswers: 0,
      firstTryCorrect: 0,
    };
    entry.exercisesFinished += 1;
    entry.firstTryAnswers += byAttempt.get(attempt.id)?.total ?? 0;
    entry.firstTryCorrect += byAttempt.get(attempt.id)?.correct ?? 0;
    byTense.set(attempt.tenseCode, entry);
  }
  return [...byTense.values()];
}

/**
 * Logs that a Grammar Practice session reached its summary, once. `false` when
 * that session is already on record (a summary submitted twice).
 */
export async function insertConjugationPracticeSession(
  db: DbClient,
  input: {
    userId: string;
    languageId: string;
    sourceSessionId: string;
    completedAt: Date;
  },
): Promise<boolean> {
  const inserted = await db
    .insert(practiceSessions)
    .values({
      userId: input.userId,
      languageId: input.languageId,
      practiceType: "conjugation",
      completedAt: input.completedAt,
      sourceSessionId: input.sourceSessionId,
    })
    .onConflictDoNothing()
    .returning({ id: practiceSessions.id });
  return inserted.length > 0;
}

/** Which of these exercises are finished and this learner's, for the language: what a session summary may claim. */
export async function countFinishedAttempts(
  db: DbClient,
  input: { userId: string; languageId: string; attemptIds: readonly string[] },
): Promise<number> {
  if (input.attemptIds.length === 0) return 0;
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(userConjugationAttempts)
    .where(
      and(
        eq(userConjugationAttempts.userId, input.userId),
        eq(userConjugationAttempts.languageId, input.languageId),
        eq(userConjugationAttempts.status, "finished"),
        inArray(userConjugationAttempts.id, [...input.attemptIds]),
      ),
    );
  return row?.value ?? 0;
}
