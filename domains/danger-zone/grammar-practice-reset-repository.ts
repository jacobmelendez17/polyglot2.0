import { and, eq } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import {
  practiceSessions,
  userConjugationAttempts,
  userConjugationLessonCompletions,
  userConjugationProgress,
} from "@/db/schema";

/**
 * Deletes one learner's Grammar Practice state (spec 28 §19): the lessons they
 * completed, every item's stage and review date (which is also its mastery),
 * and every exercise they started or finished — a finished exercise is what the
 * item page's statistics are counted from, and an unfinished one is the
 * "partly completed" work the spec lists. An exercise's recorded answers go
 * with it: their foreign key cascades, so no statement of their own is needed.
 *
 * `languageId` limits the clearing to one language (the Settings reset acts on
 * the active language, like every other reset there); left out, it clears every
 * language (Reset Entire Account).
 *
 * Deliberately **not** touched: `practice_sessions`, the Practice activity log.
 * It is history of what the learner did, not learning state, and nothing about
 * Grammar Practice is unlocked or locked by it. Only Reset Entire Account
 * removes it, via {@link deletePracticeSessionHistory}. Nor does this touch
 * vocabulary or grammar SRS: nothing here references `user_item_progress`.
 */
export async function deleteGrammarPracticeData(
  db: DbClient,
  input: { userId: string; languageId?: string },
): Promise<{ progressCount: number; lessonCount: number }> {
  const scoped = (
    userColumn: Parameters<typeof eq>[0],
    languageColumn: Parameters<typeof eq>[0],
  ): SQL | undefined =>
    input.languageId === undefined
      ? eq(userColumn, input.userId)
      : and(eq(userColumn, input.userId), eq(languageColumn, input.languageId));

  await db
    .delete(userConjugationAttempts)
    .where(
      scoped(
        userConjugationAttempts.userId,
        userConjugationAttempts.languageId,
      ),
    );
  const progress = await db
    .delete(userConjugationProgress)
    .where(
      scoped(
        userConjugationProgress.userId,
        userConjugationProgress.languageId,
      ),
    )
    .returning({ learningItemId: userConjugationProgress.learningItemId });
  const lessons = await db
    .delete(userConjugationLessonCompletions)
    .where(
      scoped(
        userConjugationLessonCompletions.userId,
        userConjugationLessonCompletions.languageId,
      ),
    )
    .returning({ lessonId: userConjugationLessonCompletions.lessonId });

  return { progressCount: progress.length, lessonCount: lessons.length };
}

/** Removes the learner's Practice activity log. Only Reset Entire Account does this: it returns the account to one that has never practiced. */
export async function deletePracticeSessionHistory(
  db: DbClient,
  userId: string,
): Promise<void> {
  await db.delete(practiceSessions).where(eq(practiceSessions.userId, userId));
}
