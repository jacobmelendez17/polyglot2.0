import { and, eq, inArray } from "drizzle-orm";

import { conjugationLessons } from "@/db/schema";
import {
  createSharedLesson,
  deleteLessonFixtures,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";
import type { ConjugationLessonContent } from "@/domains/curriculum/conjugation";

import { withE2EDb } from "./e2e-db";

/**
 * Spec 28 Unit 4 — shared lessons for the E2E database, staged directly because
 * several specs are about something else (a verb's forms, the setup page) and
 * only need the lesson its verbs are taught with to exist.
 *
 * A shared lesson belongs to a language, not to a level, so removing a spec's
 * level does not remove it; and there is at most one per language, tense and
 * ending, so one left behind by a run that never cleaned up would make the next
 * run's insert fail. Both functions therefore clear whatever stands under the
 * key first. That is safe only because this database is the E2E suite's own
 * (`withE2EDb` refuses any other) — and still only touches the endings it is
 * asked for, never another language's or tense's.
 */

const DEFAULT_TENSE = "present_indicative";

/** Removes the shared lessons for these endings (and every learner's completion of them), however they got there. */
export async function clearSharedLessons(
  languageId: string,
  groupCodes: readonly string[],
  tenseCode: string = DEFAULT_TENSE,
): Promise<void> {
  if (groupCodes.length === 0) return;
  await withE2EDb(async (db) => {
    const stale = await db
      .select({ id: conjugationLessons.id })
      .from(conjugationLessons)
      .where(
        and(
          eq(conjugationLessons.languageId, languageId),
          eq(conjugationLessons.tenseCode, tenseCode),
          eq(conjugationLessons.kind, "shared"),
          inArray(conjugationLessons.groupCode, [...groupCodes]),
        ),
      );
    await deleteLessonFixtures(
      db,
      stale.map((lesson) => lesson.id),
    );
  });
}

/** Publishes a shared lesson for each of these endings, and answers their ids. */
export async function seedSharedLessons(
  languageId: string,
  groupCodes: readonly string[],
  options: {
    tenseCode?: string;
    content?: ConjugationLessonContent;
  } = {},
): Promise<string[]> {
  const tenseCode = options.tenseCode ?? DEFAULT_TENSE;
  await clearSharedLessons(languageId, groupCodes, tenseCode);
  return withE2EDb(async (db) => {
    const ids: string[] = [];
    for (const groupCode of groupCodes) {
      ids.push(
        await createSharedLesson(db, {
          languageId,
          groupCode,
          tenseCode,
          content: options.content,
        }),
      );
    }
    return ids;
  });
}

/** Removes the lessons a spec seeded, and every learner's completion of them — by id, so a lesson someone else made is untouched. */
export async function removeLessons(
  lessonIds: readonly string[],
): Promise<void> {
  if (lessonIds.length === 0) return;
  await withE2EDb((db) => deleteLessonFixtures(db, lessonIds));
}
