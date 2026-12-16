import type { DbClient } from "@/db/client";
import { withIdempotency } from "@/domains/idempotency";

import { deleteGrammarPracticeData } from "./grammar-practice-reset-repository";

export type ResetGrammarPracticeInput = {
  userId: string;
  languageId: string;
  idempotencyKey: string;
};

/**
 * Spec 28 §19 / Settings → Danger Zone → Reset Grammar Practice. Clears the
 * learner's Grammar Practice state for one language — completed lessons, stages,
 * review dates, unfinished and finished exercises, and with them the statistics
 * and mastery they were counted from — and nothing else:
 *
 * - **Vocabulary and grammar SRS are untouched.** This never reads or writes
 *   `user_item_progress`, so the verbs stay exactly where core SRS put them.
 * - **Grammar Practice stays unlocked while vocabulary progress qualifies.**
 *   The unlock is computed from that progress, not stored, so there is nothing
 *   here to relock.
 * - **Practice activity history is kept** (owner decision, 2026-12-15): it is a
 *   record of what happened, not learning state.
 *
 * One transaction under the usual idempotency wrapper, so a retried click
 * replays the first answer rather than running a second wipe.
 */
export async function resetGrammarPractice(
  db: DbClient,
  input: ResetGrammarPracticeInput,
): Promise<{ affectedItemCount: number }> {
  return withIdempotency(
    db,
    {
      userId: input.userId,
      operation: "danger-zone.reset-grammar-practice",
      key: input.idempotencyKey,
      payload: { languageId: input.languageId },
    },
    async (tx) => {
      const { progressCount, lessonCount } = await deleteGrammarPracticeData(
        tx,
        { userId: input.userId, languageId: input.languageId },
      );
      return { affectedItemCount: progressCount + lessonCount };
    },
  );
}
