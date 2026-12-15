import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  conjugationLessons,
  userConjugationLessonCompletions,
  users,
  verbConjugationForms,
  verbConjugations,
} from "@/db/schema";
import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";
import {
  getPublishedConjugationForms,
  getPublishedLesson,
  listPublishedLessonIdentities,
} from "@/domains/curriculum/conjugation/lesson-content-repository";

import {
  getVerbCandidate,
  insertLessonCompletion,
  listCompletedLessonIdentities,
} from "./conjugation-repository";
import {
  PUBLISHABLE_LESSON_CONTENT,
  createConjugation,
  createIrregularLesson,
  createLearnedVerb,
  createLearner,
  createLevel,
  createSharedLesson,
  createUnsupportedLanguage,
  createVocabularyItem,
  recordLessonCompletion,
} from "./conjugation-test-fixtures";

/**
 * The lesson tables and the reads built on them (spec 28 §8), against the real
 * database. A language of the test's own is used throughout: nothing here
 * depends on a configured language, and counting rows is only meaningful in a
 * scope the test owns.
 */

const PRESENT = "present_indicative";

/** One language, one learner, and one level the learner has unlocked. */
async function world(tx: TestTx) {
  const languageId = await createUnsupportedLanguage(tx);
  const userId = await createLearner(tx, languageId);
  const level = await createLevel(tx, { languageId, unlockedFor: [userId] });
  return { languageId, userId, ...level };
}
type World = Awaited<ReturnType<typeof world>>;

/** A published verb with a conjugation (regular or irregular), and the id of each. */
async function verbWithConjugation(
  tx: TestTx,
  w: World,
  term: string,
  options: {
    classification?: "regular" | "irregular";
    status?: "pending" | "published" | "archived";
  } = {},
) {
  const learningItemId = await createVocabularyItem(tx, { ...w, term });
  const conjugationId = await createConjugation(tx, {
    languageId: w.languageId,
    learningItemId,
    ...options,
  });
  return { learningItemId, conjugationId };
}

/**
 * Runs one statement that is expected to be refused, inside a savepoint: a
 * failed statement aborts a PostgreSQL transaction, and this keeps the test's
 * transaction usable for the next check.
 */
const refused = (
  tx: TestTx,
  run: (inner: TestTx) => PromiseLike<unknown>,
): Promise<void> =>
  expect(
    tx.transaction(async (inner) => {
      await run(inner);
    }),
  ).rejects.toThrow();

describe("conjugation lesson schema integrity", () => {
  it("defaults a new lesson to pending at version 1, so nothing is learner-visible until an Admin publishes it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      const [row] = await tx
        .insert(conjugationLessons)
        .values({
          languageId: w.languageId,
          tenseCode: PRESENT,
          kind: "shared",
          groupCode: "ar",
          content: PUBLISHABLE_LESSON_CONTENT,
        })
        .returning();

      expect(row).toMatchObject({ status: "pending", version: 1, draft: null });
    });
  });

  it("allows one shared lesson per language, tense and ending — and another for a different ending or tense", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });

      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "er",
      });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
        tenseCode: "another_tense",
      });
      await refused(tx, (inner) =>
        createSharedLesson(inner, {
          languageId: w.languageId,
          groupCode: "ar",
        }),
      );
    });
  });

  it("allows one lesson per conjugation, and any number of irregular lessons beside the shared ones", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await verbWithConjugation(tx, w, "tener", {
        classification: "irregular",
      });
      const ser = await verbWithConjugation(tx, w, "ser", {
        classification: "irregular",
      });
      await createIrregularLesson(tx, {
        languageId: w.languageId,
        conjugationId: tener.conjugationId,
      });
      await createIrregularLesson(tx, {
        languageId: w.languageId,
        conjugationId: ser.conjugationId,
      });

      await refused(tx, (inner) =>
        createIrregularLesson(inner, {
          languageId: w.languageId,
          conjugationId: tener.conjugationId,
        }),
      );
    });
  });

  it("keeps the two shapes apart: a shared lesson names an ending and no verb, an irregular lesson a verb and no ending", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await verbWithConjugation(tx, w, "tener", {
        classification: "irregular",
      });
      const base = {
        languageId: w.languageId,
        tenseCode: PRESENT,
        content: PUBLISHABLE_LESSON_CONTENT,
      };

      await refused(tx, (inner) =>
        inner.insert(conjugationLessons).values({
          ...base,
          kind: "shared",
          groupCode: "ar",
          conjugationId: tener.conjugationId,
        }),
      );
      await refused(tx, (inner) =>
        inner.insert(conjugationLessons).values({ ...base, kind: "shared" }),
      );
      await refused(tx, (inner) =>
        inner.insert(conjugationLessons).values({ ...base, kind: "irregular" }),
      );
      await refused(tx, (inner) =>
        inner.insert(conjugationLessons).values({
          ...base,
          kind: "irregular",
          groupCode: "ar",
          conjugationId: tener.conjugationId,
        }),
      );
      await refused(tx, (inner) =>
        inner
          .insert(conjugationLessons)
          .values({ ...base, kind: "shared", groupCode: "   " }),
      );
    });
  });

  it("holds content and a draft to being one JSON object each", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const base = {
        languageId: w.languageId,
        tenseCode: PRESENT,
        kind: "shared" as const,
        groupCode: "ar",
      };

      await refused(tx, (inner) =>
        inner
          .insert(conjugationLessons)
          .values({ ...base, content: ["not", "an", "object"] }),
      );
      await refused(tx, (inner) =>
        inner
          .insert(conjugationLessons)
          .values({ ...base, content: {}, draft: "text" }),
      );
    });
  });

  it("will not delete a conjugation that has a lesson, so a verb's lesson cannot be orphaned", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await verbWithConjugation(tx, w, "tener", {
        classification: "irregular",
      });
      await createIrregularLesson(tx, {
        languageId: w.languageId,
        conjugationId: tener.conjugationId,
      });

      await refused(tx, (inner) =>
        inner
          .delete(verbConjugations)
          .where(eq(verbConjugations.id, tener.conjugationId)),
      );
    });
  });

  it("keeps one completion per learner and lesson", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const lessonId = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, { ...w, lessonId });

      await refused(tx, (inner) =>
        recordLessonCompletion(inner, { ...w, lessonId }),
      );
    });
  });

  it("makes a completion whose language disagrees with its lesson's unrepresentable", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await world(tx);
      const lessonId = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });

      await refused(tx, (inner) =>
        recordLessonCompletion(inner, {
          userId: w.userId,
          languageId: other.languageId,
          lessonId,
        }),
      );
    });
  });

  it("will not delete a lesson somebody completed — an Admin archives it, and the learner keeps their completion", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const lessonId = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, { ...w, lessonId });

      await refused(tx, (inner) =>
        inner
          .delete(conjugationLessons)
          .where(eq(conjugationLessons.id, lessonId)),
      );
    });
  });

  it("deletes a learner's completions with the learner", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const lessonId = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, { ...w, lessonId });

      await tx.delete(users).where(eq(users.id, w.userId));

      expect(
        await tx
          .select()
          .from(userConjugationLessonCompletions)
          .where(eq(userConjugationLessonCompletions.userId, w.userId)),
      ).toEqual([]);
      // The lesson itself is not the learner's to take with them.
      expect(
        await tx
          .select()
          .from(conjugationLessons)
          .where(eq(conjugationLessons.id, lessonId)),
      ).toHaveLength(1);
    });
  });
});

describe("listPublishedLessonIdentities", () => {
  it("lists the published lessons of the language, each by what it teaches and none of its text", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await verbWithConjugation(tx, w, "tener", {
        classification: "irregular",
      });
      const ar = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      const own = await createIrregularLesson(tx, {
        languageId: w.languageId,
        conjugationId: tener.conjugationId,
      });

      const lessons = await listPublishedLessonIdentities(tx, w.languageId);

      expect([...lessons].sort((a, b) => a.kind.localeCompare(b.kind))).toEqual(
        [
          {
            lessonId: own,
            kind: "irregular",
            tenseCode: PRESENT,
            groupCode: null,
            learningItemId: tener.learningItemId,
          },
          {
            lessonId: ar,
            kind: "shared",
            tenseCode: PRESENT,
            groupCode: "ar",
            learningItemId: null,
          },
        ],
      );
    });
  });

  it("leaves out a lesson that is pending or archived, and every other language's", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await world(tx);
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
        status: "pending",
      });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "er",
        status: "archived",
      });
      await createSharedLesson(tx, {
        languageId: other.languageId,
        groupCode: "ir",
      });

      expect(await listPublishedLessonIdentities(tx, w.languageId)).toEqual([]);
    });
  });
});

describe("getPublishedLesson", () => {
  it("reads a published shared lesson by its ending and tense", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const lessonId = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });

      const lesson = await getPublishedLesson(tx, {
        languageId: w.languageId,
        tenseCode: PRESENT,
        address: { kind: "shared", groupCode: "ar" },
      });

      expect(lesson).toMatchObject({
        lessonId,
        kind: "shared",
        groupCode: "ar",
        content: PUBLISHABLE_LESSON_CONTENT,
      });
      // Another ending, another tense: nothing.
      expect(
        await getPublishedLesson(tx, {
          languageId: w.languageId,
          tenseCode: PRESENT,
          address: { kind: "shared", groupCode: "er" },
        }),
      ).toBeNull();
      expect(
        await getPublishedLesson(tx, {
          languageId: w.languageId,
          tenseCode: "another_tense",
          address: { kind: "shared", groupCode: "ar" },
        }),
      ).toBeNull();
    });
  });

  it("reads a verb's own lesson by the verb", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await verbWithConjugation(tx, w, "tener", {
        classification: "irregular",
      });
      const other = await verbWithConjugation(tx, w, "ser", {
        classification: "irregular",
      });
      await createIrregularLesson(tx, {
        languageId: w.languageId,
        conjugationId: tener.conjugationId,
      });

      const lesson = await getPublishedLesson(tx, {
        languageId: w.languageId,
        tenseCode: PRESENT,
        address: { kind: "irregular", learningItemId: tener.learningItemId },
      });

      expect(lesson).toMatchObject({
        kind: "irregular",
        learningItemId: tener.learningItemId,
      });
      expect(
        await getPublishedLesson(tx, {
          languageId: w.languageId,
          tenseCode: PRESENT,
          address: { kind: "irregular", learningItemId: other.learningItemId },
        }),
      ).toBeNull();
    });
  });

  it("is null for a lesson that is pending or archived, which is also how a lesson that does not exist answers", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
        status: "pending",
      });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "er",
        status: "archived",
      });

      for (const groupCode of ["ar", "er", "ir"]) {
        expect(
          await getPublishedLesson(tx, {
            languageId: w.languageId,
            tenseCode: PRESENT,
            address: { kind: "shared", groupCode },
          }),
        ).toBeNull();
      }
    });
  });

  it("returns the live text and never the draft waiting beside it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
        draft: { ...PUBLISHABLE_LESSON_CONTENT, tenseUsage: "Not yet public." },
      });

      const lesson = await getPublishedLesson(tx, {
        languageId: w.languageId,
        tenseCode: PRESENT,
        address: { kind: "shared", groupCode: "ar" },
      });

      expect(lesson?.content.tenseUsage).toBe(
        PUBLISHABLE_LESSON_CONTENT.tenseUsage,
      );
      expect(JSON.stringify(lesson)).not.toContain("Not yet public.");
    });
  });

  it("fails loudly on a damaged row instead of showing a learner half a lesson", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
        content: { tenseUsage: "Only this." } as never,
      });

      await expect(
        getPublishedLesson(tx, {
          languageId: w.languageId,
          tenseCode: PRESENT,
          address: { kind: "shared", groupCode: "ar" },
        }),
      ).rejects.toThrow();
    });
  });
});

describe("getPublishedConjugationForms", () => {
  const SUBJECTS = ["yo", "tu"] as const;

  it("returns a published conjugation's forms with its classification, for exactly the subjects asked", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const verb = await verbWithConjugation(tx, w, "hablar");

      const forms = await getPublishedConjugationForms(tx, {
        languageId: w.languageId,
        learningItemId: verb.learningItemId,
        tenseCode: PRESENT,
        requiredSubjectCodes: SUBJECTS,
      });

      expect(forms).toEqual({
        learningItemId: verb.learningItemId,
        tenseCode: PRESENT,
        classification: "regular",
        forms: {
          yo: { form: "yo-form", acceptedVariations: [] },
          tu: { form: "tu-form", acceptedVariations: [] },
        },
      });
    });
  });

  it("is null unless the conjugation is published and has a form for every subject", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const pending = await verbWithConjugation(tx, w, "a", {
        status: "pending",
      });
      const archived = await verbWithConjugation(tx, w, "b", {
        status: "archived",
      });
      const partial = await createVocabularyItem(tx, { ...w, term: "c" });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: partial,
        subjectCodes: ["yo"],
      });

      for (const learningItemId of [
        pending.learningItemId,
        archived.learningItemId,
        partial,
        crypto.randomUUID(),
      ]) {
        expect(
          await getPublishedConjugationForms(tx, {
            languageId: w.languageId,
            learningItemId,
            tenseCode: PRESENT,
            requiredSubjectCodes: SUBJECTS,
          }),
        ).toBeNull();
      }
    });
  });

  it("is null for another language, another tense, or no required subjects", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await world(tx);
      const verb = await verbWithConjugation(tx, w, "hablar");
      const ask = (
        overrides: Partial<Parameters<typeof getPublishedConjugationForms>[1]>,
      ) =>
        getPublishedConjugationForms(tx, {
          languageId: w.languageId,
          learningItemId: verb.learningItemId,
          tenseCode: PRESENT,
          requiredSubjectCodes: SUBJECTS,
          ...overrides,
        });

      expect(await ask({})).not.toBeNull();
      expect(await ask({ languageId: other.languageId })).toBeNull();
      expect(await ask({ tenseCode: "another_tense" })).toBeNull();
      expect(await ask({ requiredSubjectCodes: [] })).toBeNull();
    });
  });

  it("keeps the accepted variations beside the form", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const verb = await verbWithConjugation(tx, w, "hablar");
      await tx
        .update(verbConjugationForms)
        .set({ acceptedVariations: ["hablo yo"] })
        .where(
          and(
            eq(verbConjugationForms.conjugationId, verb.conjugationId),
            eq(verbConjugationForms.subjectCode, "yo"),
          ),
        );

      const forms = await getPublishedConjugationForms(tx, {
        languageId: w.languageId,
        learningItemId: verb.learningItemId,
        tenseCode: PRESENT,
        requiredSubjectCodes: ["yo", "tu"],
      });

      expect(forms?.forms.yo).toEqual({
        form: "yo-form",
        acceptedVariations: ["hablo yo"],
      });
      expect(forms?.forms.tu?.acceptedVariations).toEqual([]);
    });
  });
});

describe("getVerbCandidate", () => {
  it("finds a verb the learner can see, with how far they have taken it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const learningItemId = await createLearnedVerb(tx, {
        ...w,
        term: "hablar",
        stage: "familiar_2",
      });

      expect(
        await getVerbCandidate(
          tx,
          {
            userId: w.userId,
            languageId: w.languageId,
            verbPartOfSpeech: "verb",
            includeNsfw: false,
          },
          learningItemId,
        ),
      ).toMatchObject({
        learningItemId,
        infinitive: "hablar",
        highestSrsStageReached: "familiar_2",
      });
    });
  });

  it("is null for what the learner cannot see: not a verb, not published, a level not reached, another learner's, an NSFW word they did not choose", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const stranger = await createLearner(tx, w.languageId);
      const locked = await createLevel(tx, { languageId: w.languageId });
      const make = (overrides: Parameters<typeof createVocabularyItem>[1]) =>
        createVocabularyItem(tx, overrides);
      const ids = {
        noun: await make({ ...w, term: "casa", partOfSpeech: "noun" }),
        pending: await make({ ...w, term: "a", status: "pending" }),
        lockedLevel: await make({
          ...w,
          levelId: locked.levelId,
          groupId: locked.groupId,
          term: "b",
        }),
        nsfw: await make({ ...w, term: "c", contentClassification: "nsfw" }),
      };
      const scope = (userId: string, includeNsfw = false) => ({
        userId,
        languageId: w.languageId,
        verbPartOfSpeech: "verb",
        includeNsfw,
      });

      for (const id of Object.values(ids)) {
        expect(await getVerbCandidate(tx, scope(w.userId), id)).toBeNull();
      }
      // The NSFW word is theirs to see only once they opt in.
      expect(
        await getVerbCandidate(tx, scope(w.userId, true), ids.nsfw),
      ).not.toBeNull();
      // And a learner whose levels do not include it sees none of them.
      expect(
        await getVerbCandidate(tx, scope(stranger, true), ids.nsfw),
      ).toBeNull();
    });
  });
});

describe("lesson completions", () => {
  it("records one once, and a second attempt leaves the first date standing", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const lessonId = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      const first = new Date("2026-01-01T10:00:00Z");

      const recorded = await insertLessonCompletion(tx, {
        ...w,
        lessonId,
        completedAt: first,
      });
      const again = await insertLessonCompletion(tx, {
        ...w,
        lessonId,
        completedAt: new Date("2026-02-02T10:00:00Z"),
      });

      expect(recorded).toBe(true);
      expect(again).toBe(false);
      const rows = await tx
        .select()
        .from(userConjugationLessonCompletions)
        .where(eq(userConjugationLessonCompletions.userId, w.userId));
      expect(rows.map((row) => row.completedAt)).toEqual([first]);
    });
  });

  it("lists the learner's own, whatever has become of the lesson since", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const stranger = await createLearner(tx, w.languageId);
      const tener = await verbWithConjugation(tx, w, "tener", {
        classification: "irregular",
      });
      const ar = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
        status: "archived",
      });
      const own = await createIrregularLesson(tx, {
        languageId: w.languageId,
        conjugationId: tener.conjugationId,
      });
      const er = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "er",
      });
      for (const lessonId of [ar, own]) {
        await recordLessonCompletion(tx, { ...w, lessonId });
      }
      await recordLessonCompletion(tx, {
        userId: stranger,
        languageId: w.languageId,
        lessonId: er,
      });

      const completed = await listCompletedLessonIdentities(tx, w);

      expect(completed.map((identity) => identity.lessonId).sort()).toEqual(
        [ar, own].sort(),
      );
      expect(
        completed.find((identity) => identity.lessonId === own),
      ).toMatchObject({
        kind: "irregular",
        learningItemId: tener.learningItemId,
        groupCode: null,
      });
    });
  });

  it("lists nothing for a learner with none, and nothing from another language", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await world(tx);
      const lessonId = await createSharedLesson(tx, {
        languageId: other.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, {
        userId: other.userId,
        languageId: other.languageId,
        lessonId,
      });

      expect(await listCompletedLessonIdentities(tx, w)).toEqual([]);
      expect(
        await listCompletedLessonIdentities(tx, {
          userId: other.userId,
          languageId: w.languageId,
        }),
      ).toEqual([]);
    });
  });
});
