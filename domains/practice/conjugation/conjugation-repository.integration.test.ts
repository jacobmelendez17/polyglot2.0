import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  conjugationLessons,
  learningItems,
  levels,
  userConjugationLessonCompletions,
  userConjugationProgress,
  userItemProgress,
  userLevelProgress,
  users,
  verbConjugationForms,
  verbConjugations,
  vocabularyGroups,
} from "@/db/schema";
import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";
import { getConjugationConfig } from "@/domains/curriculum/conjugation";
import { getPublishedConjugationSummaries } from "@/domains/curriculum/conjugation/conjugation-content-repository";

import { getConjugationQualifyingStages } from "./conjugation-eligibility";
import {
  countQualifyingVerbs,
  listConjugationProgress,
  listVerbCandidates,
} from "./conjugation-repository";
import {
  createConjugation,
  createIrregularLesson,
  createLearnedVerb,
  createLearner,
  createLevel,
  createSharedLesson,
  createUnsupportedLanguage,
  createVocabularyItem,
  deleteLevelFixture,
  recordLessonCompletion,
  setConjugationProgress,
  setCoreProgress,
  unlockLevelFor,
} from "./conjugation-test-fixtures";

const QUALIFYING = getConjugationQualifyingStages();
const SUBJECT_CODES = getConjugationConfig("es-MX")!.subjects.map(
  (subject) => subject.code,
);

/** One language, one learner, and one level the learner has unlocked. */
async function world(tx: TestTx) {
  const languageId = await createUnsupportedLanguage(tx);
  const userId = await createLearner(tx, languageId);
  const level = await createLevel(tx, { languageId, unlockedFor: [userId] });
  const scope = (overrides: { includeNsfw?: boolean } = {}) => ({
    userId,
    languageId,
    verbPartOfSpeech: "verb",
    includeNsfw: false,
    ...overrides,
  });
  return { languageId, userId, ...level, scope };
}

describe("countQualifyingVerbs", () => {
  it("counts verbs that reached Familiar 1 or higher, and no others", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const learn = (
        term: string,
        stage: Parameters<typeof createLearnedVerb>[1]["stage"],
      ) => createLearnedVerb(tx, { ...w, term, stage });
      await learn("a", "familiar_1");
      await learn("b", "familiar_2");
      await learn("c", "intermediate");
      await learn("d", "master");
      await learn("e", "fluent");
      await learn("f", "beginner_4");
      await learn("g", "beginner_1");
      // Present in the curriculum but never enrolled.
      await createVocabularyItem(tx, { ...w, term: "h" });

      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(5);
    });
  });

  it("counts by the highest stage ever reached, so ordinary demotion never removes a verb (spec 28 §5.1, §5.2)", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      // Reached Master once, now back at Beginner 2 after incorrect reviews.
      await createLearnedVerb(tx, {
        ...w,
        term: "hablar",
        stage: "beginner_2",
        highest: "master",
      });

      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(1);
    });
  });

  it("stops counting a verb whose high-water mark an explicit reset moved back (decision 2026-12-13: resets can re-lock)", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const verbId = await createLearnedVerb(tx, {
        ...w,
        term: "hablar",
        stage: "master",
      });
      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(1);

      // What the Danger Zone reset does to a verb.
      await tx
        .update(userItemProgress)
        .set({ srsStage: "beginner_1", highestSrsStageReached: "beginner_1" })
        .where(eq(userItemProgress.learningItemId, verbId));

      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(0);
    });
  });

  it("counts only a part of speech of exactly 'verb', ignoring case and surrounding spaces", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const learn = async (term: string, partOfSpeech: string) => {
        const id = await createVocabularyItem(tx, { ...w, term, partOfSpeech });
        await setCoreProgress(tx, {
          ...w,
          learningItemId: id,
          stage: "master",
        });
      };
      await learn("verb-1", "verb");
      await learn("verb-2", "Verb");
      await learn("verb-3", " verb ");
      await learn("not-1", "verb (imperative)");
      await learn("not-2", "noun");
      await learn("not-3", "adverb");

      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(3);
    });
  });

  it("ignores words that are not published and levels that are not published", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const draftLevel = await createLevel(tx, {
        languageId: w.languageId,
        status: "draft",
        unlockedFor: [w.userId],
      });
      for (const status of ["draft", "pending", "archived"] as const) {
        const id = await createVocabularyItem(tx, {
          ...w,
          term: `item-${status}`,
          status,
        });
        await setCoreProgress(tx, {
          ...w,
          learningItemId: id,
          stage: "master",
        });
      }
      await createLearnedVerb(tx, {
        userId: w.userId,
        languageId: w.languageId,
        levelId: draftLevel.levelId,
        groupId: draftLevel.groupId,
        term: "in-draft-level",
        stage: "master",
      });
      await createLearnedVerb(tx, { ...w, term: "published", stage: "master" });

      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(1);
    });
  });

  it("ignores verbs in levels the learner has not unlocked", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      // A published level this learner never reached.
      const locked = await createLevel(tx, { languageId: w.languageId });
      await createLearnedVerb(tx, {
        userId: w.userId,
        languageId: w.languageId,
        levelId: locked.levelId,
        groupId: locked.groupId,
        term: "future-level",
        stage: "master",
      });
      await createLearnedVerb(tx, { ...w, term: "reached", stage: "master" });

      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(1);
    });
  });

  it("hides NSFW words unless the learner opted in", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const nsfw = await createVocabularyItem(tx, {
        ...w,
        term: "nsfw-verb",
        contentClassification: "nsfw",
      });
      await setCoreProgress(tx, {
        ...w,
        learningItemId: nsfw,
        stage: "master",
      });
      await createLearnedVerb(tx, { ...w, term: "safe-verb", stage: "master" });

      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(1);
      expect(
        await countQualifyingVerbs(
          tx,
          w.scope({ includeNsfw: true }),
          QUALIFYING,
        ),
      ).toBe(2);
    });
  });

  it("is scoped to the learner and to the language", async () => {
    await withTestTransaction(async (tx) => {
      const mine = await world(tx);
      const theirs = await world(tx);
      await createLearnedVerb(tx, { ...mine, term: "mine", stage: "master" });
      await createLearnedVerb(tx, {
        ...theirs,
        term: "theirs",
        stage: "master",
      });
      // A different learner with the same level unlocked but no progress of their own counts nothing.
      const sharedUserId = await createLearner(tx, mine.languageId);
      await unlockLevelFor(tx, sharedUserId, mine.levelId);

      expect(await countQualifyingVerbs(tx, mine.scope(), QUALIFYING)).toBe(1);
      expect(await countQualifyingVerbs(tx, theirs.scope(), QUALIFYING)).toBe(
        1,
      );
      expect(
        await countQualifyingVerbs(
          tx,
          { ...mine.scope(), userId: sharedUserId },
          QUALIFYING,
        ),
      ).toBe(0);
      // The same learner, asked about a language they have no verbs in.
      expect(
        await countQualifyingVerbs(
          tx,
          { ...mine.scope(), languageId: theirs.languageId },
          QUALIFYING,
        ),
      ).toBe(0);
    });
  });

  it("counts every verb, however many the setup list is allowed to show", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      for (const term of ["a", "b", "c"]) {
        await createLearnedVerb(tx, { ...w, term, stage: "familiar_1" });
      }

      expect(await countQualifyingVerbs(tx, w.scope(), QUALIFYING)).toBe(3);
      const { verbs, isTruncated } = await listVerbCandidates(tx, w.scope(), 2);
      expect(verbs).toHaveLength(2);
      expect(isTruncated).toBe(true);
    });
  });

  it("is zero when there are no qualifying stages", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await createLearnedVerb(tx, { ...w, term: "a", stage: "master" });

      expect(await countQualifyingVerbs(tx, w.scope(), [])).toBe(0);
    });
  });
});

describe("listVerbCandidates", () => {
  it("lists a learner's verbs in curriculum order, including locked and unenrolled ones", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const second = await createLevel(tx, {
        languageId: w.languageId,
        unlockedFor: [w.userId],
      });
      // Created out of order on purpose: order must come from level, then position.
      await createLearnedVerb(tx, {
        userId: w.userId,
        languageId: w.languageId,
        levelId: second.levelId,
        groupId: second.groupId,
        term: "later-level",
        stage: "master",
      });
      await createLearnedVerb(tx, { ...w, term: "first", stage: "master" });
      await createLearnedVerb(tx, {
        ...w,
        term: "locked",
        stage: "beginner_2",
      });
      await createVocabularyItem(tx, { ...w, term: "unenrolled" });

      const { verbs, isTruncated } = await listVerbCandidates(
        tx,
        w.scope(),
        50,
      );

      expect(verbs.map((v) => v.infinitive)).toEqual([
        "first",
        "locked",
        "unenrolled",
        "later-level",
      ]);
      expect(verbs.map((v) => v.highestSrsStageReached)).toEqual([
        "master",
        "beginner_2",
        null,
        "master",
      ]);
      expect(verbs[0]?.levelNumber).toBe(w.levelNumber);
      expect(verbs[0]?.meaning).toBe("meaning of first");
      expect(isTruncated).toBe(false);
    });
  });

  it("never lists a verb from a level the learner has not unlocked, or from another language", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const locked = await createLevel(tx, { languageId: w.languageId });
      await createVocabularyItem(tx, {
        languageId: w.languageId,
        levelId: locked.levelId,
        groupId: locked.groupId,
        term: "unreached",
      });
      const other = await world(tx);
      await createLearnedVerb(tx, {
        ...other,
        term: "other-language",
        stage: "master",
      });
      await createLearnedVerb(tx, { ...w, term: "visible", stage: "master" });

      const { verbs } = await listVerbCandidates(tx, w.scope(), 50);

      expect(verbs.map((v) => v.infinitive)).toEqual(["visible"]);
    });
  });

  it("does not report truncation at exactly the limit", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await createLearnedVerb(tx, { ...w, term: "a", stage: "master" });
      await createLearnedVerb(tx, { ...w, term: "b", stage: "master" });

      const result = await listVerbCandidates(tx, w.scope(), 2);

      expect(result.verbs).toHaveLength(2);
      expect(result.isTruncated).toBe(false);
    });
  });
});

describe("listConjugationProgress", () => {
  it("returns the learner's rows for the requested verbs and language only", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await createLearner(tx, w.languageId);
      const a = await createLearnedVerb(tx, {
        ...w,
        term: "a",
        stage: "master",
      });
      const b = await createLearnedVerb(tx, {
        ...w,
        term: "b",
        stage: "master",
      });
      const next = new Date("2026-11-01T00:00:00.000Z");
      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemId: a,
        stage: "stage_2",
        nextReviewAt: next,
      });
      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemId: b,
        stage: "mastered",
      });
      await setConjugationProgress(tx, {
        userId: other,
        languageId: w.languageId,
        learningItemId: a,
        stage: "stage_3",
      });

      const rows = await listConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemIds: [a],
      });

      expect(rows).toEqual([
        {
          learningItemId: a,
          tenseCode: "present_indicative",
          stage: "stage_2",
          nextReviewAt: next,
        },
      ]);
    });
  });

  it("asks nothing of the database for no verbs", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      expect(
        await listConjugationProgress(tx, {
          userId: w.userId,
          languageId: w.languageId,
          learningItemIds: [],
        }),
      ).toEqual([]);
    });
  });
});

describe("getPublishedConjugationSummaries", () => {
  const read = (tx: TestTx, languageId: string, ids: string[]) =>
    getPublishedConjugationSummaries(tx, {
      languageId,
      learningItemIds: ids,
      requiredSubjectCodes: SUBJECT_CODES,
    });

  it("returns complete, published content with its classification", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const a = await createVocabularyItem(tx, { ...w, term: "hablar" });
      const b = await createVocabularyItem(tx, { ...w, term: "tener" });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: a,
      });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: b,
        classification: "irregular",
      });

      const rows = await read(tx, w.languageId, [a, b]);

      expect(rows).toHaveLength(2);
      expect(rows).toContainEqual({
        learningItemId: a,
        tenseCode: "present_indicative",
        classification: "regular",
      });
      expect(rows).toContainEqual({
        learningItemId: b,
        tenseCode: "present_indicative",
        classification: "irregular",
      });
    });
  });

  it("omits content that is not published", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const ids: string[] = [];
      for (const status of ["draft", "pending", "archived"] as const) {
        const id = await createVocabularyItem(tx, { ...w, term: status });
        await createConjugation(tx, {
          languageId: w.languageId,
          learningItemId: id,
          status,
        });
        ids.push(id);
      }

      expect(await read(tx, w.languageId, ids)).toEqual([]);
    });
  });

  it("omits a conjugation that is missing any required subject — never a half-built chart", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const missingOne = await createVocabularyItem(tx, { ...w, term: "a" });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: missingOne,
        subjectCodes: SUBJECT_CODES.slice(1),
      });
      const noForms = await createVocabularyItem(tx, { ...w, term: "b" });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: noForms,
        subjectCodes: [],
      });

      expect(await read(tx, w.languageId, [missingOne, noForms])).toEqual([]);
    });
  });

  it("is not fooled by an extra or unknown subject standing in for a missing one", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });
      // Six forms, but one is `vosotros`, which Mexican Spanish does not teach.
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: id,
        subjectCodes: [...SUBJECT_CODES.slice(1), "vosotros"],
      });

      expect(await read(tx, w.languageId, [id])).toEqual([]);
    });
  });

  it("still counts as complete when an administrator added a form beyond the required ones", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: id,
        subjectCodes: [...SUBJECT_CODES, "vosotros"],
      });

      expect(await read(tx, w.languageId, [id])).toHaveLength(1);
    });
  });

  it("reads only the verbs it is asked about, in the language it is asked about", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await world(tx);
      const mine = await createVocabularyItem(tx, { ...w, term: "mine" });
      const notAsked = await createVocabularyItem(tx, {
        ...w,
        term: "not-asked",
      });
      const theirs = await createVocabularyItem(tx, {
        ...other,
        term: "theirs",
      });
      for (const [languageId, learningItemId] of [
        [w.languageId, mine],
        [w.languageId, notAsked],
        [other.languageId, theirs],
      ] as const) {
        await createConjugation(tx, { languageId, learningItemId });
      }

      expect(
        (await read(tx, w.languageId, [mine, theirs])).map(
          (r) => r.learningItemId,
        ),
      ).toEqual([mine]);
    });
  });

  it("asks nothing of the database for no verbs or no required subjects", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: id,
      });

      expect(await read(tx, w.languageId, [])).toEqual([]);
      expect(
        await getPublishedConjugationSummaries(tx, {
          languageId: w.languageId,
          learningItemIds: [id],
          requiredSubjectCodes: [],
        }),
      ).toEqual([]);
    });
  });
});

describe("conjugation schema integrity", () => {
  it("allows one conjugation per verb and tense", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: id,
      });

      await expect(
        createConjugation(tx, { languageId: w.languageId, learningItemId: id }),
      ).rejects.toThrow();
    });
  });

  it("allows the same verb a conjugation in another tense", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: id,
      });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: id,
        tenseCode: "another_tense",
      });

      const rows = await tx
        .select()
        .from(verbConjugations)
        .where(eq(verbConjugations.learningItemId, id));
      expect(rows).toHaveLength(2);
    });
  });

  it("makes a conjugation whose language disagrees with its verb's unrepresentable", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });

      await expect(
        createConjugation(tx, {
          languageId: other.languageId,
          learningItemId: id,
        }),
      ).rejects.toThrow();
    });
  });

  it("defaults new content to pending, so nothing is learner-visible until it is published", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });
      const [row] = await tx
        .insert(verbConjugations)
        .values({
          languageId: w.languageId,
          learningItemId: id,
          tenseCode: "present_indicative",
          classification: "regular",
        })
        .returning();

      expect(row?.status).toBe("pending");
    });
  });

  it("rejects a blank form", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });
      const conjugationId = await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: id,
        subjectCodes: [],
      });

      await expect(
        tx.insert(verbConjugationForms).values({
          conjugationId,
          subjectCode: "yo",
          form: "   ",
          origin: "authored",
        }),
      ).rejects.toThrow();
    });
  });

  it("deletes a conjugation's forms with it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createVocabularyItem(tx, { ...w, term: "a" });
      const conjugationId = await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: id,
      });

      await tx
        .delete(verbConjugations)
        .where(eq(verbConjugations.id, conjugationId));

      expect(
        await tx
          .select()
          .from(verbConjugationForms)
          .where(eq(verbConjugationForms.conjugationId, conjugationId)),
      ).toEqual([]);
    });
  });

  it("keeps one progress row per learner, verb and tense, and lets tenses progress independently", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createLearnedVerb(tx, {
        ...w,
        term: "a",
        stage: "master",
      });
      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemId: id,
        stage: "stage_1",
      });
      // A second tense is a separate row (spec 28 §6: progress in one tense never advances another).
      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemId: id,
        tenseCode: "another_tense",
        stage: "mastered",
      });

      const rows = await listConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemIds: [id],
      });
      expect(rows.map((r) => [r.tenseCode, r.stage]).sort()).toEqual([
        ["another_tense", "mastered"],
        ["present_indicative", "stage_1"],
      ]);

      await expect(
        setConjugationProgress(tx, {
          userId: w.userId,
          languageId: w.languageId,
          learningItemId: id,
          stage: "stage_2",
        }),
      ).rejects.toThrow();
    });
  });

  it("makes a progress row whose language disagrees with its verb's unrepresentable", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await world(tx);
      const id = await createLearnedVerb(tx, {
        ...w,
        term: "a",
        stage: "master",
      });

      await expect(
        setConjugationProgress(tx, {
          userId: w.userId,
          languageId: other.languageId,
          learningItemId: id,
          stage: "stage_1",
        }),
      ).rejects.toThrow();
    });
  });

  it("deletes a learner's conjugation progress with the learner", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const id = await createLearnedVerb(tx, {
        ...w,
        term: "a",
        stage: "master",
      });
      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemId: id,
        stage: "stage_1",
      });

      await tx.delete(users).where(eq(users.id, w.userId));

      expect(
        await tx
          .select()
          .from(userConjugationProgress)
          .where(eq(userConjugationProgress.userId, w.userId)),
      ).toEqual([]);
    });
  });
});

describe("deleteLevelFixture (E2E cleanup)", () => {
  it("removes a level with its verbs, content, lessons and every learner's progress, and nothing else", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const other = await createLevel(tx, {
        languageId: w.languageId,
        unlockedFor: [w.userId],
      });
      const verb = await createLearnedVerb(tx, {
        ...w,
        term: "doomed",
        stage: "master",
      });
      const doomedConjugation = await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: verb,
        classification: "irregular",
      });
      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemId: verb,
        stage: "stage_2",
      });
      // The doomed verb's own lesson, completed by the learner; and a shared
      // lesson, which belongs to the language and so must be left alone.
      const ownLesson = await createIrregularLesson(tx, {
        languageId: w.languageId,
        conjugationId: doomedConjugation,
      });
      await recordLessonCompletion(tx, {
        userId: w.userId,
        languageId: w.languageId,
        lessonId: ownLesson,
      });
      const sharedLesson = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, {
        userId: w.userId,
        languageId: w.languageId,
        lessonId: sharedLesson,
      });
      const kept = await createLearnedVerb(tx, {
        ...w,
        levelId: other.levelId,
        groupId: other.groupId,
        term: "kept",
        stage: "master",
      });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: kept,
      });

      await deleteLevelFixture(tx, w.levelId);

      const idsIn = async (levelId: string) =>
        (
          await tx
            .select({ id: learningItems.id })
            .from(learningItems)
            .where(eq(learningItems.levelId, levelId))
        ).map((row) => row.id);
      expect(await idsIn(w.levelId)).toEqual([]);
      expect(
        await tx.select().from(levels).where(eq(levels.id, w.levelId)),
      ).toEqual([]);
      expect(
        await tx
          .select()
          .from(vocabularyGroups)
          .where(eq(vocabularyGroups.levelId, w.levelId)),
      ).toEqual([]);
      expect(
        await tx
          .select()
          .from(userLevelProgress)
          .where(eq(userLevelProgress.levelId, w.levelId)),
      ).toEqual([]);
      expect(
        await tx
          .select()
          .from(verbConjugations)
          .where(eq(verbConjugations.learningItemId, verb)),
      ).toEqual([]);
      expect(
        await tx
          .select()
          .from(userConjugationProgress)
          .where(eq(userConjugationProgress.learningItemId, verb)),
      ).toEqual([]);
      expect(
        await tx
          .select()
          .from(userItemProgress)
          .where(eq(userItemProgress.learningItemId, verb)),
      ).toEqual([]);
      // The verb's own lesson and the completion of it went with it...
      expect(
        await tx
          .select()
          .from(conjugationLessons)
          .where(eq(conjugationLessons.id, ownLesson)),
      ).toEqual([]);
      expect(
        await tx
          .select()
          .from(userConjugationLessonCompletions)
          .where(eq(userConjugationLessonCompletions.lessonId, ownLesson)),
      ).toEqual([]);
      // ...and the shared lesson, which no level owns, is still there with its completion.
      expect(
        await tx
          .select()
          .from(conjugationLessons)
          .where(eq(conjugationLessons.id, sharedLesson)),
      ).toHaveLength(1);
      expect(
        await tx
          .select()
          .from(userConjugationLessonCompletions)
          .where(eq(userConjugationLessonCompletions.lessonId, sharedLesson)),
      ).toHaveLength(1);

      // The other level, its verb, content and the learner's progress are intact.
      expect(await idsIn(other.levelId)).toEqual([kept]);
      expect(
        await tx
          .select()
          .from(verbConjugations)
          .where(eq(verbConjugations.learningItemId, kept)),
      ).toHaveLength(1);
      expect(
        await tx
          .select()
          .from(userItemProgress)
          .where(eq(userItemProgress.learningItemId, kept)),
      ).toHaveLength(1);
    });
  });

  it("is a no-op for a level with no items", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      await expect(deleteLevelFixture(tx, w.levelId)).resolves.toBeUndefined();
      expect(
        await tx.select().from(levels).where(eq(levels.id, w.levelId)),
      ).toEqual([]);
    });
  });
});
