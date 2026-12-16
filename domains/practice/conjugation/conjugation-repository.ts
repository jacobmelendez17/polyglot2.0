import { and, asc, count, eq, inArray, sql } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import {
  conjugationLessons,
  learningItems,
  levels,
  userConjugationLessonCompletions,
  userConjugationProgress,
  userItemProgress,
  userLevelProgress,
  verbConjugations,
  vocabularyItems,
} from "@/db/schema";
import {
  lessonIdentityColumns,
  type ConjugationLessonIdentity,
} from "@/domains/curriculum/conjugation/lesson-content-repository";
import type { SrsStage } from "@/domains/srs";

import type {
  ConjugationProgressEntry,
  ConjugationVerbCandidate,
} from "./conjugation-types";

export type ConjugationVerbScope = {
  userId: string;
  languageId: string;
  /** Lower-case; compared after trimming and lower-casing the stored value. */
  verbPartOfSpeech: string;
  /** The learner's own NSFW preference, resolved by the caller (spec 20). */
  includeNsfw: boolean;
};

/**
 * Every verb this learner may see in this language, one row each, with how far
 * they have taken it in core vocabulary SRS.
 *
 * This is the *one* definition of "a verb this learner can see". Both the
 * exact unlock count and the setup list select from it, so the number on the
 * Practice hub and the list on the setup page cannot disagree about which
 * verbs exist. The rule is the same one lessons use to decide what a learner
 * may meet (`getEligibleLessonItems`): the word is published, its level is
 * published and unlocked *by this learner*, and NSFW words appear only if they
 * opted in. A verb in a level the learner has not reached is not visible, and
 * so does not count.
 *
 * `highestStage` is `NULL` when the learner has not enrolled the word.
 */
function visibleVerbs(db: DbClient, scope: ConjugationVerbScope) {
  return db.$with("visible_verbs").as(
    db
      .select({
        learningItemId: learningItems.id,
        infinitive: vocabularyItems.term,
        meaning: vocabularyItems.primaryMeaning,
        levelNumber: levels.levelNumber,
        position: learningItems.position,
        highestStage: userItemProgress.highestSrsStageReached,
      })
      .from(learningItems)
      .innerJoin(
        vocabularyItems,
        eq(vocabularyItems.learningItemId, learningItems.id),
      )
      .innerJoin(levels, eq(levels.id, learningItems.levelId))
      .innerJoin(
        userLevelProgress,
        and(
          eq(userLevelProgress.levelId, levels.id),
          eq(userLevelProgress.userId, scope.userId),
        ),
      )
      .leftJoin(
        userItemProgress,
        and(
          eq(userItemProgress.learningItemId, learningItems.id),
          eq(userItemProgress.userId, scope.userId),
        ),
      )
      .where(
        and(
          eq(learningItems.languageId, scope.languageId),
          eq(learningItems.type, "vocabulary"),
          eq(learningItems.status, "published"),
          eq(levels.status, "published"),
          scope.includeNsfw
            ? undefined
            : eq(learningItems.contentClassification, "safe"),
          sql`lower(btrim(${vocabularyItems.partOfSpeech})) = ${scope.verbPartOfSpeech}`,
        ),
      ),
  );
}

/**
 * How many distinct verbs the learner has taken to one of `qualifyingStages`
 * or beyond. Exact and unbounded by the list's limit: it is the number the
 * feature unlock rests on, so it is never derived from a truncated list.
 *
 * `qualifyingStages` comes from `SRS_STAGE_ORDER` (see
 * `getConjugationQualifyingStages`), never from comparing enum ordinals.
 * `highest_srs_stage_reached` only moves forward through reviews, so an
 * ordinary demotion cannot take a verb back out of this count.
 */
export async function countQualifyingVerbs(
  db: DbClient,
  scope: ConjugationVerbScope,
  qualifyingStages: readonly SrsStage[],
): Promise<number> {
  if (qualifyingStages.length === 0) return 0;
  const verbs = visibleVerbs(db, scope);
  const [row] = await db
    .with(verbs)
    .select({ value: count() })
    .from(verbs)
    .where(inArray(verbs.highestStage, [...qualifyingStages]));
  return row?.value ?? 0;
}

/**
 * The verbs for the setup list, in curriculum order (level, then position),
 * bounded by `limit`. `isTruncated` says the learner has more than were read,
 * so the page can say so instead of presenting a partial list as complete.
 */
export async function listVerbCandidates(
  db: DbClient,
  scope: ConjugationVerbScope,
  limit: number,
): Promise<{ verbs: ConjugationVerbCandidate[]; isTruncated: boolean }> {
  const verbs = visibleVerbs(db, scope);
  const rows = await db
    .with(verbs)
    .select()
    .from(verbs)
    .orderBy(
      asc(verbs.levelNumber),
      asc(verbs.position),
      asc(verbs.learningItemId),
    )
    // One past the limit, only to learn whether there is more.
    .limit(limit + 1);

  return {
    verbs: rows.slice(0, limit).map((row) => ({
      learningItemId: row.learningItemId,
      infinitive: row.infinitive,
      meaning: row.meaning,
      levelNumber: row.levelNumber,
      highestSrsStageReached: row.highestStage,
    })),
    isTruncated: rows.length > limit,
  };
}

/** One learner's conjugation progress for these verbs, scoped to their language. Bounded by the verb list passed in. */
export async function listConjugationProgress(
  db: DbClient,
  {
    userId,
    languageId,
    learningItemIds,
  }: { userId: string; languageId: string; learningItemIds: readonly string[] },
): Promise<ConjugationProgressEntry[]> {
  if (learningItemIds.length === 0) return [];
  return db
    .select({
      learningItemId: userConjugationProgress.learningItemId,
      tenseCode: userConjugationProgress.tenseCode,
      stage: userConjugationProgress.stage,
      nextReviewAt: userConjugationProgress.nextReviewAt,
    })
    .from(userConjugationProgress)
    .where(
      and(
        eq(userConjugationProgress.userId, userId),
        eq(userConjugationProgress.languageId, languageId),
        inArray(userConjugationProgress.learningItemId, [...learningItemIds]),
      ),
    );
}

/**
 * One verb this learner can see, by id — the same definition of "visible" as
 * the setup list (see {@link visibleVerbs}), or `null` when it is not one:
 * another language's, unpublished, in a level the learner has not reached, an
 * NSFW word they did not opt into, or not a verb at all. Used to check, when a
 * lesson is finished, that the verb it was taught with is still one they may
 * practice.
 */
export async function getVerbCandidate(
  db: DbClient,
  scope: ConjugationVerbScope,
  learningItemId: string,
): Promise<ConjugationVerbCandidate | null> {
  const verbs = visibleVerbs(db, scope);
  const [row] = await db
    .with(verbs)
    .select()
    .from(verbs)
    .where(eq(verbs.learningItemId, learningItemId))
    .limit(1);
  return row
    ? {
        learningItemId: row.learningItemId,
        infinitive: row.infinitive,
        meaning: row.meaning,
        levelNumber: row.levelNumber,
        highestSrsStageReached: row.highestStage,
      }
    : null;
}

/**
 * The language a learning item belongs to, or `null` when there is no such
 * item. The item page knows an item by its id alone, and Grammar Practice
 * standing is per language.
 */
export async function getItemLanguageId(
  db: DbClient,
  learningItemId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ languageId: learningItems.languageId })
    .from(learningItems)
    .where(eq(learningItems.id, learningItemId))
    .limit(1);
  return row?.languageId ?? null;
}

/**
 * Every lesson this learner has completed in the language, whatever has become
 * of the lesson since (published, archived, even withdrawn): a completion is a
 * fact about the learner. Bounded by what exists to complete — a few shared
 * lessons per tense and one per irregular verb.
 */
export async function listCompletedLessonIdentities(
  db: DbClient,
  { userId, languageId }: { userId: string; languageId: string },
): Promise<ConjugationLessonIdentity[]> {
  return db
    .select(lessonIdentityColumns)
    .from(userConjugationLessonCompletions)
    .innerJoin(
      conjugationLessons,
      eq(conjugationLessons.id, userConjugationLessonCompletions.lessonId),
    )
    .leftJoin(
      verbConjugations,
      eq(verbConjugations.id, conjugationLessons.conjugationId),
    )
    .where(
      and(
        eq(userConjugationLessonCompletions.userId, userId),
        eq(userConjugationLessonCompletions.languageId, languageId),
      ),
    );
}

/**
 * Records that a learner completed a lesson. `true` when this call recorded it,
 * `false` when it was already on record — completing twice (two tabs, a retry
 * under a new key) is not an error and never moves the first date.
 */
export async function insertLessonCompletion(
  db: DbClient,
  {
    userId,
    languageId,
    lessonId,
    completedAt,
  }: {
    userId: string;
    languageId: string;
    lessonId: string;
    completedAt: Date;
  },
): Promise<boolean> {
  const inserted = await db
    .insert(userConjugationLessonCompletions)
    .values({ userId, languageId, lessonId, completedAt })
    .onConflictDoNothing()
    .returning({ lessonId: userConjugationLessonCompletions.lessonId });
  return inserted.length > 0;
}
