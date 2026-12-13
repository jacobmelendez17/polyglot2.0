import { eq, inArray } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import {
  languages,
  learningItems,
  levels,
  userConjugationProgress,
  userItemProgress,
  userLevelProgress,
  users,
  verbConjugationForms,
  verbConjugations,
  vocabularyGroups,
  vocabularyItems,
} from "@/db/schema";
import type {
  ConjugationClassification,
  ConjugationStage,
  curriculumStatusEnum,
} from "@/db/schema";
import { getConjugationConfig } from "@/domains/curriculum/conjugation";
import type { SrsStage } from "@/domains/srs";

/**
 * Seeding helpers for Grammar Practice's integration and E2E tests only —
 * nothing in the application imports this file. Each helper writes the
 * minimum a real learner-facing read needs, through the same tables real
 * curriculum uses, and every one takes a `DbClient` so the integration tests
 * can pass a rolled-back transaction and the E2E setup can pass its own
 * connection.
 *
 * Positions and level numbers are unique per call: the schema forbids two
 * items at one position of a level, and a test may add several verbs.
 */

const SPANISH_CODE = "es-MX";
type CurriculumStatus = (typeof curriculumStatusEnum.enumValues)[number];

let nextPosition = 1;
let nextLevelNumber = 200_000 + Math.floor(Math.random() * 700_000);

/** The language Grammar Practice is configured for. Looked up first because it is shared with the real application. */
export async function ensureSpanish(db: DbClient): Promise<string> {
  await db
    .insert(languages)
    .values({ code: SPANISH_CODE, slug: "spanish", name: "Spanish" })
    .onConflictDoNothing({ target: languages.code });
  const [language] = await db
    .select({ id: languages.id })
    .from(languages)
    .where(eq(languages.code, SPANISH_CODE))
    .limit(1);
  return language!.id;
}

/** A language no conjugation system is configured for. */
export async function createUnsupportedLanguage(db: DbClient): Promise<string> {
  const unique = crypto.randomUUID();
  const [language] = await db
    .insert(languages)
    .values({
      code: `fixture-conj-${unique}`,
      slug: `fixture-conj-${unique}`,
      name: "No conjugation",
    })
    .returning({ id: languages.id });
  return language!.id;
}

export async function createLearner(
  db: DbClient,
  languageId: string,
): Promise<string> {
  const [learner] = await db
    .insert(users)
    .values({ activeLanguageId: languageId })
    .returning({ id: users.id });
  return learner!.id;
}

/** A level with one vocabulary group, optionally unlocked for some learners. */
export async function createLevel(
  db: DbClient,
  {
    languageId,
    status = "published",
    unlockedFor = [],
  }: {
    languageId: string;
    status?: CurriculumStatus;
    unlockedFor?: readonly string[];
  },
): Promise<{ levelId: string; groupId: string; levelNumber: number }> {
  const levelNumber = nextLevelNumber++;
  const [level] = await db
    .insert(levels)
    .values({ languageId, levelNumber, status })
    .returning({ id: levels.id });
  const [group] = await db
    .insert(vocabularyGroups)
    .values({
      levelId: level!.id,
      languageId,
      name: `Group ${levelNumber}`,
      position: 1,
      status,
    })
    .returning({ id: vocabularyGroups.id });

  for (const userId of unlockedFor) {
    await unlockLevelFor(db, userId, level!.id);
  }
  return { levelId: level!.id, groupId: group!.id, levelNumber };
}

export async function unlockLevelFor(
  db: DbClient,
  userId: string,
  levelId: string,
): Promise<void> {
  await db
    .insert(userLevelProgress)
    .values({ userId, levelId, unlockedAt: new Date() });
}

/**
 * Removes one level made by `createLevel`, and everything this module put in
 * it: the verbs, their conjugation content, and every learner's progress on
 * them. For the E2E database, which is not rolled back the way an integration
 * test's transaction is. Every reference to the level's items is `restrict`,
 * so dependents go first; nothing outside this level is touched.
 */
export async function deleteLevelFixture(
  db: DbClient,
  levelId: string,
): Promise<void> {
  const items = await db
    .select({ id: learningItems.id })
    .from(learningItems)
    .where(eq(learningItems.levelId, levelId));
  const itemIds = items.map((item) => item.id);

  if (itemIds.length > 0) {
    await db
      .delete(userConjugationProgress)
      .where(inArray(userConjugationProgress.learningItemId, itemIds));
    // The forms go with their conjugation (ON DELETE CASCADE).
    await db
      .delete(verbConjugations)
      .where(inArray(verbConjugations.learningItemId, itemIds));
    await db
      .delete(userItemProgress)
      .where(inArray(userItemProgress.learningItemId, itemIds));
    await db
      .delete(vocabularyItems)
      .where(inArray(vocabularyItems.learningItemId, itemIds));
    await db.delete(learningItems).where(inArray(learningItems.id, itemIds));
  }
  await db
    .delete(userLevelProgress)
    .where(eq(userLevelProgress.levelId, levelId));
  await db
    .delete(vocabularyGroups)
    .where(eq(vocabularyGroups.levelId, levelId));
  await db.delete(levels).where(eq(levels.id, levelId));
}

/** One vocabulary word. `partOfSpeech` defaults to the exact value Grammar Practice treats as a verb. */
export async function createVocabularyItem(
  db: DbClient,
  {
    languageId,
    levelId,
    groupId,
    term,
    partOfSpeech = "verb",
    status = "published",
    contentClassification = "safe",
  }: {
    languageId: string;
    levelId: string;
    groupId: string;
    term: string;
    partOfSpeech?: string;
    status?: CurriculumStatus;
    contentClassification?: "safe" | "nsfw";
  },
): Promise<string> {
  const position = nextPosition++;
  const [item] = await db
    .insert(learningItems)
    .values({
      languageId,
      levelId,
      type: "vocabulary",
      status,
      contentClassification,
      position,
      lessonPriority: position,
    })
    .returning({ id: learningItems.id });
  await db.insert(vocabularyItems).values({
    learningItemId: item!.id,
    vocabularyGroupId: groupId,
    term,
    primaryMeaning: `meaning of ${term}`,
    partOfSpeech,
  });
  return item!.id;
}

/** The learner's core vocabulary SRS row. `highest` defaults to the current stage, as a first enrollment would. */
export async function setCoreProgress(
  db: DbClient,
  {
    userId,
    languageId,
    learningItemId,
    stage,
    highest = stage,
  }: {
    userId: string;
    languageId: string;
    learningItemId: string;
    stage: SrsStage;
    highest?: SrsStage;
  },
): Promise<void> {
  await db.insert(userItemProgress).values({
    userId,
    languageId,
    learningItemId,
    srsStage: stage,
    highestSrsStageReached: highest,
  });
}

/** One verb at one stage, in a level the learner has unlocked: the common case for building an unlock count. */
export async function createLearnedVerb(
  db: DbClient,
  {
    userId,
    languageId,
    levelId,
    groupId,
    term,
    stage,
    highest = stage,
  }: {
    userId: string;
    languageId: string;
    levelId: string;
    groupId: string;
    term: string;
    stage: SrsStage;
    highest?: SrsStage;
  },
): Promise<string> {
  const learningItemId = await createVocabularyItem(db, {
    languageId,
    levelId,
    groupId,
    term,
  });
  await setCoreProgress(db, {
    userId,
    languageId,
    learningItemId,
    stage,
    highest,
  });
  return learningItemId;
}

/**
 * One verb's conjugation content for one tense. `subjectCodes` defaults to
 * every subject the language requires, i.e. complete content; pass fewer to
 * seed the incomplete case.
 */
export async function createConjugation(
  db: DbClient,
  {
    languageId,
    learningItemId,
    tenseCode = "present_indicative",
    classification = "regular",
    status = "published",
    subjectCodes,
  }: {
    languageId: string;
    learningItemId: string;
    tenseCode?: string;
    classification?: ConjugationClassification;
    status?: CurriculumStatus;
    subjectCodes?: readonly string[];
  },
): Promise<string> {
  const codes =
    subjectCodes ??
    getConjugationConfig(SPANISH_CODE)!.subjects.map((subject) => subject.code);
  const [conjugation] = await db
    .insert(verbConjugations)
    .values({ languageId, learningItemId, tenseCode, classification, status })
    .returning({ id: verbConjugations.id });
  if (codes.length > 0) {
    await db.insert(verbConjugationForms).values(
      codes.map((subjectCode) => ({
        conjugationId: conjugation!.id,
        subjectCode,
        form: `${subjectCode}-form`,
        origin: "authored" as const,
      })),
    );
  }
  return conjugation!.id;
}

export async function setConjugationProgress(
  db: DbClient,
  {
    userId,
    languageId,
    learningItemId,
    tenseCode = "present_indicative",
    stage,
    nextReviewAt = null,
  }: {
    userId: string;
    languageId: string;
    learningItemId: string;
    tenseCode?: string;
    stage: ConjugationStage;
    nextReviewAt?: Date | null;
  },
): Promise<void> {
  await db.insert(userConjugationProgress).values({
    userId,
    languageId,
    learningItemId,
    tenseCode,
    stage,
    nextReviewAt,
  });
}
