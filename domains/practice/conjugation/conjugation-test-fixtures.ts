import { eq, inArray } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import {
  conjugationLessons,
  conjugationSentences,
  languages,
  learningItems,
  levels,
  userConjugationAttempts,
  userConjugationLessonCompletions,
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
import {
  getConjugationConfig,
  type ConjugationLessonContent,
} from "@/domains/curriculum/conjugation";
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
    // Exercises (their answers go with them) and sentences reference the
    // verb with `restrict`, like the progress below.
    await db
      .delete(userConjugationAttempts)
      .where(inArray(userConjugationAttempts.learningItemId, itemIds));
    await db
      .delete(conjugationSentences)
      .where(inArray(conjugationSentences.learningItemId, itemIds));
    await db
      .delete(userConjugationProgress)
      .where(inArray(userConjugationProgress.learningItemId, itemIds));
    // A verb's own (irregular) lesson and anyone's completion of it reference
    // its conjugation, so they go first. Shared lessons belong to a language,
    // not a level: a test that made one removes it with
    // `deleteLessonFixtures`.
    const conjugations = await db
      .select({ id: verbConjugations.id })
      .from(verbConjugations)
      .where(inArray(verbConjugations.learningItemId, itemIds));
    const conjugationIds = conjugations.map((conjugation) => conjugation.id);
    if (conjugationIds.length > 0) {
      const lessons = await db
        .select({ id: conjugationLessons.id })
        .from(conjugationLessons)
        .where(inArray(conjugationLessons.conjugationId, conjugationIds));
      const lessonIds = lessons.map((lesson) => lesson.id);
      if (lessonIds.length > 0) {
        await db
          .delete(userConjugationLessonCompletions)
          .where(inArray(userConjugationLessonCompletions.lessonId, lessonIds));
        await db
          .delete(conjugationLessons)
          .where(inArray(conjugationLessons.id, lessonIds));
      }
    }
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
 * seed the incomplete case. `forms` gives the text of the forms by subject
 * code (a quiz needs real answers to type); a subject it leaves out gets a
 * placeholder.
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
    forms = {},
    acceptedVariations = {},
  }: {
    languageId: string;
    learningItemId: string;
    tenseCode?: string;
    classification?: ConjugationClassification;
    status?: CurriculumStatus;
    subjectCodes?: readonly string[];
    forms?: Readonly<Record<string, string>>;
    /** Other approved answers, by subject code. */
    acceptedVariations?: Readonly<Record<string, readonly string[]>>;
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
        form: forms[subjectCode] ?? `${subjectCode}-form`,
        origin: "authored" as const,
        acceptedVariations: [...(acceptedVariations[subjectCode] ?? [])],
      })),
    );
  }
  return conjugation!.id;
}

/** Every present-indicative form of `hablar`, by subject code. */
export const HABLAR_FORMS = {
  yo: "hablo",
  tu: "hablas",
  el: "habla",
  nosotros: "hablamos",
  ustedes: "hablan",
  ellos: "hablan",
} as const;

/** Every present-indicative form of `tener`, by subject code. */
export const TENER_FORMS = {
  yo: "tengo",
  tu: "tienes",
  el: "tiene",
  nosotros: "tenemos",
  ustedes: "tienen",
  ellos: "tienen",
} as const;

/** A lesson's text with everything publishing requires, and nothing more. */
export const PUBLISHABLE_LESSON_CONTENT: ConjugationLessonContent = {
  tenseUsage: "Use the present indicative for what is true now.",
  explanation: "Drop the infinitive ending and add the ending for the subject.",
  examples: [
    { sentence: "Yo hablo español.", translation: "I speak Spanish." },
  ],
  commonMistakes: [],
  usageNotes: [],
  stemChanges: null,
  spellingChanges: null,
  irregularEndings: null,
  similarPatterns: null,
};

type LessonSeed = {
  languageId: string;
  tenseCode?: string;
  status?: CurriculumStatus;
  content?: ConjugationLessonContent;
  draft?: ConjugationLessonContent | null;
};

/** A shared lesson for one regular ending (`ar`) — the one lesson every regular verb of that ending is taught with. */
export async function createSharedLesson(
  db: DbClient,
  {
    languageId,
    groupCode,
    tenseCode = "present_indicative",
    status = "published",
    content = PUBLISHABLE_LESSON_CONTENT,
    draft = null,
  }: LessonSeed & { groupCode: string },
): Promise<string> {
  const [lesson] = await db
    .insert(conjugationLessons)
    .values({
      languageId,
      tenseCode,
      kind: "shared",
      groupCode,
      status,
      content,
      draft,
    })
    .returning({ id: conjugationLessons.id });
  return lesson!.id;
}

/** One verb's own lesson, for a verb whose conjugation is irregular. */
export async function createIrregularLesson(
  db: DbClient,
  {
    languageId,
    conjugationId,
    tenseCode = "present_indicative",
    status = "published",
    content = PUBLISHABLE_LESSON_CONTENT,
    draft = null,
  }: LessonSeed & { conjugationId: string },
): Promise<string> {
  const [lesson] = await db
    .insert(conjugationLessons)
    .values({
      languageId,
      tenseCode,
      kind: "irregular",
      conjugationId,
      status,
      content,
      draft,
    })
    .returning({ id: conjugationLessons.id });
  return lesson!.id;
}

/** That a learner has completed a lesson. */
export async function recordLessonCompletion(
  db: DbClient,
  {
    userId,
    languageId,
    lessonId,
    completedAt = new Date(),
  }: {
    userId: string;
    languageId: string;
    lessonId: string;
    completedAt?: Date;
  },
): Promise<void> {
  await db
    .insert(userConjugationLessonCompletions)
    .values({ userId, languageId, lessonId, completedAt });
}

/**
 * Removes the lessons a test made, by id, and every learner's completion of
 * them. A shared lesson belongs to a language rather than a level, so
 * `deleteLevelFixture` leaves it; the E2E database is not rolled back, and a
 * lesson left behind would be the next run's. Only the ids it is given are
 * touched, so a lesson an Admin made in the same database is safe.
 */
export async function deleteLessonFixtures(
  db: DbClient,
  lessonIds: readonly string[],
): Promise<void> {
  if (lessonIds.length === 0) return;
  await db
    .delete(userConjugationLessonCompletions)
    .where(inArray(userConjugationLessonCompletions.lessonId, [...lessonIds]));
  await db
    .delete(conjugationLessons)
    .where(inArray(conjugationLessons.id, [...lessonIds]));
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

/** One practice sentence for a verb, tense and subject. `text` must carry exactly one `___`. */
export async function createSentence(
  db: DbClient,
  {
    languageId,
    learningItemId,
    tenseCode = "present_indicative",
    subjectCode,
    kind,
    status = "published",
    text,
    translation = `${subjectCode} translated`,
    answer,
    acceptedVariations = [],
    availableFromLevel = 1,
  }: {
    languageId: string;
    learningItemId: string;
    tenseCode?: string;
    subjectCode: string;
    kind: "simple" | "complex";
    status?: CurriculumStatus;
    text?: string;
    translation?: string;
    answer: string;
    acceptedVariations?: readonly string[];
    availableFromLevel?: number;
  },
): Promise<string> {
  const [row] = await db
    .insert(conjugationSentences)
    .values({
      languageId,
      learningItemId,
      tenseCode,
      subjectCode,
      kind,
      status,
      text: text ?? `${subjectCode} ___ ahora.`,
      translation,
      answer,
      acceptedVariations: [...acceptedVariations],
      availableFromLevel,
    })
    .returning({ id: conjugationSentences.id });
  return row!.id;
}

/**
 * One sentence per subject — the set a Stage 2 or 3 exercise is built from.
 * `forms` gives the answer for each subject, so a test can type the right ones.
 */
export async function createSentenceSet(
  db: DbClient,
  {
    languageId,
    learningItemId,
    kind,
    forms,
    acceptedVariations = {},
    status = "published",
    availableFromLevel = 1,
    tenseCode = "present_indicative",
  }: {
    languageId: string;
    learningItemId: string;
    kind: "simple" | "complex";
    forms: Readonly<Record<string, string>>;
    /** Other approved answers, by subject code. */
    acceptedVariations?: Readonly<Record<string, readonly string[]>>;
    status?: CurriculumStatus;
    availableFromLevel?: number;
    tenseCode?: string;
  },
): Promise<string[]> {
  const ids: string[] = [];
  for (const subject of getConjugationConfig(SPANISH_CODE)!.subjects) {
    ids.push(
      await createSentence(db, {
        languageId,
        learningItemId,
        tenseCode,
        subjectCode: subject.code,
        kind,
        status,
        answer: forms[subject.code] ?? `${subject.code}-form`,
        acceptedVariations: acceptedVariations[subject.code] ?? [],
        availableFromLevel,
      }),
    );
  }
  return ids;
}
