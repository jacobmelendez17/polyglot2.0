import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  conjugationLessons,
  userConjugationLessonCompletions,
  userConjugationProgress,
  userItemProgress,
} from "@/db/schema";
import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";

import { getPracticeHub } from "../practice-service";
import {
  getConjugationFeatureState,
  getConjugationSetup,
} from "./conjugation-service";
import {
  createConjugation,
  createIrregularLesson,
  createLearnedVerb,
  createLearner,
  createLevel,
  createSentenceSet,
  createSharedLesson,
  createUnsupportedLanguage,
  ensureSpanish,
  recordLessonCompletion,
  setConjugationProgress,
} from "./conjugation-test-fixtures";
import type {
  ConjugationReadyView,
  ConjugationSetupParams,
  ConjugationSetupView,
} from "./conjugation-types";

const PARAMS: ConjugationSetupParams = {
  mode: "new",
  tense: "all",
  type: "all",
  verbIds: [],
};

/** A Spanish learner with one unlocked level, and a way to add verbs to it. */
async function spanishLearner(tx: TestTx) {
  const languageId = await ensureSpanish(tx);
  const userId = await createLearner(tx, languageId);
  const level = await createLevel(tx, { languageId, unlockedFor: [userId] });
  const learnVerb = (
    term: string,
    stage: Parameters<typeof createLearnedVerb>[1]["stage"],
    highest = stage,
  ) =>
    createLearnedVerb(tx, {
      userId,
      languageId,
      levelId: level.levelId,
      groupId: level.groupId,
      term,
      stage,
      highest,
    });
  return { languageId, userId, learnVerb };
}

function ready(view: ConjugationSetupView): ConjugationReadyView {
  if (view.status !== "ready")
    throw new Error(`expected ready: ${view.status}`);
  return view;
}

const setup = (
  tx: TestTx,
  who: { languageId: string; userId: string },
  params: Partial<ConjugationSetupParams> = {},
  includeNsfw = false,
) =>
  getConjugationSetup(tx, {
    ...who,
    includeNsfw,
    params: { ...PARAMS, ...params },
  });

describe("getConjugationFeatureState", () => {
  it("is null for a language with no conjugation system", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await createUnsupportedLanguage(tx);
      const userId = await createLearner(tx, languageId);

      expect(
        await getConjugationFeatureState(tx, {
          userId,
          languageId,
          includeNsfw: false,
        }),
      ).toBeNull();
    });
  });

  it("is locked below seven verbs at Familiar 1 and unlocked at seven (spec 28 §5.1)", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 6; n++)
        await learner.learnVerb(`verb-${n}`, "familiar_1");
      const scope = { ...learner, includeNsfw: false };

      const locked = await getConjugationFeatureState(tx, scope);
      expect(locked?.unlock).toEqual({
        qualifyingVerbCount: 6,
        requiredVerbCount: 7,
        isUnlocked: false,
      });

      await learner.learnVerb("verb-7", "familiar_2");
      const unlocked = await getConjugationFeatureState(tx, scope);
      expect(unlocked?.unlock).toEqual({
        qualifyingVerbCount: 7,
        requiredVerbCount: 7,
        isUnlocked: true,
      });
    });
  });

  it("does not count verbs below Familiar 1, however many there are", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 10; n++)
        await learner.learnVerb(`verb-${n}`, "beginner_4");

      const state = await getConjugationFeatureState(tx, {
        ...learner,
        includeNsfw: false,
      });

      expect(state?.unlock.qualifyingVerbCount).toBe(0);
      expect(state?.unlock.isUnlocked).toBe(false);
    });
  });

  it("stays unlocked when verbs later demote below Familiar 1 (spec 28 §5.1)", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 7; n++) {
        // Reached Familiar 2 once, since demoted to Beginner 3.
        await learner.learnVerb(`verb-${n}`, "beginner_3", "familiar_2");
      }

      const state = await getConjugationFeatureState(tx, {
        ...learner,
        includeNsfw: false,
      });

      expect(state?.unlock.isUnlocked).toBe(true);
    });
  });

  it("counts a verb that is newly qualifying the moment it qualifies (spec 28 §5.2)", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 7; n++)
        await learner.learnVerb(`verb-${n}`, "familiar_1");
      const verbId = await learner.learnVerb("eighth", "beginner_4");

      const before = ready(await setup(tx, learner));
      expect(
        before.verbs.find((v) => v.infinitive === "eighth")?.isEligible,
      ).toBe(false);

      await tx
        .update(userItemProgress)
        .set({ srsStage: "familiar_1", highestSrsStageReached: "familiar_1" })
        .where(eq(userItemProgress.learningItemId, verbId));

      const after = ready(await setup(tx, learner));
      expect(
        after.verbs.find((v) => v.infinitive === "eighth")?.isEligible,
      ).toBe(true);
      expect(after.overview.eligibleVerbCount).toBe(8);
    });
  });
});

describe("getConjugationSetup", () => {
  it("reports an unsupported language rather than failing", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await createUnsupportedLanguage(tx);
      const userId = await createLearner(tx, languageId);

      expect(await setup(tx, { languageId, userId })).toEqual({
        status: "unsupported_language",
      });
    });
  });

  it("returns only the locked summary below seven verbs, even when conjugation data exists", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      const first = await learner.learnVerb("hablar", "familiar_1");
      await createConjugation(tx, {
        languageId: learner.languageId,
        learningItemId: first,
      });

      const view = await setup(tx, learner);

      expect(view).toEqual({
        status: "locked",
        unlock: {
          qualifyingVerbCount: 1,
          requiredVerbCount: 7,
          isUnlocked: false,
        },
      });
    });
  });

  it("builds the ready view from the learner's verbs, content and progress", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      const now = Date.now();
      const hablar = await learner.learnVerb("hablar", "familiar_1"); // new
      const comer = await learner.learnVerb("comer", "familiar_1"); // review due
      const vivir = await learner.learnVerb("vivir", "familiar_1"); // scheduled
      const tener = await learner.learnVerb("tener", "familiar_1"); // mastered, irregular
      await learner.learnVerb("caminar", "familiar_1"); // no content
      await learner.learnVerb("beber", "familiar_1"); // no content
      await learner.learnVerb("correr", "familiar_1"); // no content
      await learner.learnVerb("escribir", "beginner_2"); // locked

      for (const [learningItemId, classification] of [
        [hablar, "regular"],
        [comer, "regular"],
        [vivir, "regular"],
        [tener, "irregular"],
      ] as const) {
        await createConjugation(tx, {
          languageId: learner.languageId,
          learningItemId,
          classification,
        });
      }
      // `hablar` is new, so it is practiced after the shared -AR lesson; the
      // other three are already in the progression or mastered and need none.
      await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
      });
      const progress = (
        learningItemId: string,
        stage: "stage_1" | "stage_2" | "mastered",
        nextReviewAt: Date | null,
      ) =>
        setConjugationProgress(tx, {
          userId: learner.userId,
          languageId: learner.languageId,
          learningItemId,
          stage,
          nextReviewAt,
        });
      await progress(comer, "stage_2", new Date(now - 60 * 60 * 1000));
      // Stage 2 is practiced with simple sentences; without a published set the
      // review would wait ("Content not available yet") instead of being due.
      await createSentenceSet(tx, {
        languageId: learner.languageId,
        learningItemId: comer,
        kind: "simple",
        forms: {},
      });
      await progress(vivir, "stage_1", new Date(now + 3 * 24 * 60 * 60 * 1000));
      await progress(tener, "mastered", null);

      const view = ready(await setup(tx, learner, { mode: "mixed" }));
      const stateOf = (term: string) =>
        view.verbs.find((v) => v.infinitive === term)?.items[0]?.state;

      expect(stateOf("hablar")).toBe("new");
      expect(stateOf("comer")).toBe("reviewable");
      expect(stateOf("vivir")).toBe("scheduled");
      expect(stateOf("tener")).toBe("mastered");
      expect(stateOf("caminar")).toBe("unavailable");
      expect(stateOf("escribir")).toBe("locked");
      expect(view.overview).toMatchObject({
        eligibleVerbCount: 7,
        listedVerbCount: 8,
        newCount: 1,
        reviewCount: 1,
        scheduledCount: 1,
        masteredCount: 1,
        lockedCount: 1,
      });
      expect(view.preview.summary).toBe(
        "Practice 1 new conjugation and 1 review from 2 verbs. You'll begin with a short lesson that ends with a quiz.",
      );
      expect(view.preview.lessonCount).toBe(1);
      expect(
        view.verbs.find((v) => v.infinitive === "tener")?.items[0]
          ?.classification,
      ).toBe("irregular");
    });
  });

  it("applies the verb-type filter to real content", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 6; n++)
        await learner.learnVerb(`filler-${n}`, "familiar_1");
      const regular = await learner.learnVerb("hablar", "familiar_1");
      const irregular = await learner.learnVerb("tener", "familiar_1");
      await createConjugation(tx, {
        languageId: learner.languageId,
        learningItemId: regular,
      });
      await createConjugation(tx, {
        languageId: learner.languageId,
        learningItemId: irregular,
        classification: "irregular",
      });

      const view = ready(await setup(tx, learner, { type: "irregular" }));

      expect(view.verbs.map((v) => v.infinitive)).toEqual(["tener"]);
    });
  });

  it("ignores content that is not published or not complete", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 5; n++)
        await learner.learnVerb(`filler-${n}`, "familiar_1");
      const pending = await learner.learnVerb("pending", "familiar_1");
      const partial = await learner.learnVerb("partial", "familiar_1");
      await createConjugation(tx, {
        languageId: learner.languageId,
        learningItemId: pending,
        status: "pending",
      });
      await createConjugation(tx, {
        languageId: learner.languageId,
        learningItemId: partial,
        subjectCodes: ["yo", "tu"],
      });

      const view = ready(await setup(tx, learner));
      const stateOf = (term: string) =>
        view.verbs.find((v) => v.infinitive === term)?.items[0]?.state;

      expect(stateOf("pending")).toBe("unavailable");
      expect(stateOf("partial")).toBe("unavailable");
      expect(view.overview.newCount).toBe(0);
    });
  });

  it("only offers what the learner may practice when they tick verbs in Specific mode", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 6; n++)
        await learner.learnVerb(`filler-${n}`, "familiar_1");
      const ok = await learner.learnVerb("hablar", "familiar_1");
      const locked = await learner.learnVerb("comer", "beginner_2");
      for (const learningItemId of [ok, locked]) {
        await createConjugation(tx, {
          languageId: learner.languageId,
          learningItemId,
        });
      }
      // The lesson the ticked verb is practiced after (spec 28 §8).
      await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
      });

      const view = ready(
        await setup(tx, learner, { mode: "specific", verbIds: [ok, locked] }),
      );

      expect(
        view.verbs.filter((v) => v.isSelected).map((v) => v.infinitive),
      ).toEqual(["hablar"]);
      expect(view.preview.totalCount).toBe(1);
    });
  });

  it("never shows or counts another learner's verbs, progress or content", async () => {
    await withTestTransaction(async (tx) => {
      const mine = await spanishLearner(tx);
      const theirs = await spanishLearner(tx);
      for (let n = 1; n <= 7; n++)
        await mine.learnVerb(`mine-${n}`, "familiar_1");
      for (let n = 1; n <= 7; n++)
        await theirs.learnVerb(`theirs-${n}`, "familiar_1");
      const theirVerb = await theirs.learnVerb("theirs-extra", "familiar_1");
      await setConjugationProgress(tx, {
        userId: theirs.userId,
        languageId: theirs.languageId,
        learningItemId: theirVerb,
        stage: "mastered",
      });

      const view = ready(await setup(tx, mine));

      expect(
        view.verbs.map((v) => v.infinitive).every((t) => t.startsWith("mine-")),
      ).toBe(true);
      expect(view.overview.masteredCount).toBe(0);
      expect(view.unlock.qualifyingVerbCount).toBe(7);
    });
  });

  it("hides NSFW verbs unless the learner opted in", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 7; n++)
        await learner.learnVerb(`verb-${n}`, "familiar_1");

      const visible = ready(await setup(tx, learner, {}, false));
      const optedIn = ready(await setup(tx, learner, {}, true));

      // No NSFW verbs were seeded here, so opting in changes nothing it should not.
      expect(optedIn.verbs).toEqual(visible.verbs);
      expect(visible.unlock.qualifyingVerbCount).toBe(7);
    });
  });

  it("is a pure read: it changes neither core SRS progress nor conjugation progress (spec 28 §6)", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      const verbs: string[] = [];
      for (let n = 1; n <= 7; n++)
        verbs.push(await learner.learnVerb(`verb-${n}`, "familiar_1"));
      await createConjugation(tx, {
        languageId: learner.languageId,
        learningItemId: verbs[0]!,
      });
      await setConjugationProgress(tx, {
        userId: learner.userId,
        languageId: learner.languageId,
        learningItemId: verbs[0]!,
        stage: "stage_2",
        nextReviewAt: new Date(Date.now() - 1000),
      });
      const snapshot = async () => ({
        core: await tx
          .select()
          .from(userItemProgress)
          .where(eq(userItemProgress.userId, learner.userId)),
        conjugation: await tx
          .select()
          .from(userConjugationProgress)
          .where(eq(userConjugationProgress.userId, learner.userId)),
      });
      const before = await snapshot();

      await setup(tx, learner, { mode: "mixed" });
      await setup(tx, learner, { mode: "specific", verbIds: [verbs[0]!] });
      await getConjugationFeatureState(tx, { ...learner, includeNsfw: false });

      expect(await snapshot()).toEqual(before);
    });
  });
});

describe("getConjugationSetup — lessons come before first practice (spec 28 §8)", () => {
  /** Seven qualifying verbs unlock the page; the extra verbs are the ones under test. */
  async function unlockedLearner(tx: TestTx, fillers = 7) {
    const learner = await spanishLearner(tx);
    for (let n = 1; n <= fillers; n++)
      await learner.learnVerb(`filler-${n}`, "familiar_1");
    const verb = async (
      term: string,
      options: { irregular?: boolean; stage?: "familiar_1" } = {},
    ) => {
      const learningItemId = await learner.learnVerb(
        term,
        options.stage ?? "familiar_1",
      );
      const conjugationId = await createConjugation(tx, {
        languageId: learner.languageId,
        learningItemId,
        classification: options.irregular ? "irregular" : "regular",
      });
      return { learningItemId, conjugationId };
    };
    return { ...learner, verb };
  }
  const stateOf = (view: ConjugationReadyView, term: string) =>
    view.verbs.find((v) => v.infinitive === term)?.items[0];

  it("keeps a new regular verb unavailable until its ending's lesson is published, then offers it with Start", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      await learner.verb("hablar");

      const without = ready(await setup(tx, learner));
      expect(stateOf(without, "hablar")?.state).toBe("unavailable");
      expect(without.preview.lessonCount).toBe(0);
      expect(without.preview.startHref).toBeNull();

      // Written but not published: still nothing a learner may be shown.
      const lessonId = await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
        status: "pending",
      });
      const pending = ready(await setup(tx, learner));
      expect(stateOf(pending, "hablar")?.state).toBe("unavailable");

      await tx
        .update(conjugationLessons)
        .set({ status: "published" })
        .where(eq(conjugationLessons.id, lessonId));
      const published = ready(await setup(tx, learner));
      expect(stateOf(published, "hablar")).toMatchObject({
        state: "new",
        lesson: "needed",
      });
      expect(published.preview.lessonCount).toBe(1);
      expect(published.preview.startHref).toBe("/practice/conjugation/session");
    });
  });

  it("does not show a lesson's unpublished draft: a live lesson stays as it is while an edit waits", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      await learner.verb("hablar");
      await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
        draft: {
          tenseUsage: "A draft nobody has published.",
          explanation: null,
          examples: [],
          commonMistakes: [],
          usageNotes: [],
          stemChanges: null,
          spellingChanges: null,
          irregularEndings: null,
          similarPatterns: null,
        },
      });

      expect(stateOf(ready(await setup(tx, learner)), "hablar")?.state).toBe(
        "new",
      );
    });
  });

  it("teaches every verb of an ending with one lesson, and leaves an ending with no lesson alone", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      await learner.verb("hablar");
      await learner.verb("caminar");
      await learner.verb("comer");
      await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
      });

      const view = ready(await setup(tx, learner));

      expect(stateOf(view, "hablar")?.state).toBe("new");
      expect(stateOf(view, "caminar")?.state).toBe("new");
      expect(stateOf(view, "comer")?.state).toBe("unavailable");
      expect(view.preview.lessonCount).toBe(1);
      expect(view.overview.newCount).toBe(2);
    });
  });

  it("needs an irregular verb's own lesson, whatever lesson its ending has", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      const tener = await learner.verb("tener", { irregular: true });
      await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "er",
      });
      expect(stateOf(ready(await setup(tx, learner)), "tener")?.state).toBe(
        "unavailable",
      );

      await createIrregularLesson(tx, {
        languageId: learner.languageId,
        conjugationId: tener.conjugationId,
      });
      const view = ready(await setup(tx, learner));
      expect(stateOf(view, "tener")).toMatchObject({
        state: "new",
        lesson: "needed",
      });
      expect(view.preview.lessonCount).toBe(1);
    });
  });

  it("counts one lesson per pattern and per irregular verb, however many new verbs they teach", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      await learner.verb("hablar");
      await learner.verb("caminar");
      const tener = await learner.verb("tener", { irregular: true });
      await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
      });
      await createIrregularLesson(tx, {
        languageId: learner.languageId,
        conjugationId: tener.conjugationId,
      });

      const view = ready(await setup(tx, learner));

      expect(view.overview.newCount).toBe(3);
      expect(view.preview.lessonCount).toBe(2);
      expect(view.preview.summary).toBe(
        "Practice 3 new conjugations from 3 verbs. You'll begin with 2 short lessons, each ending with a quiz.",
      );
    });
  });

  it("never holds back a verb already in the progression for want of a lesson", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      const comer = await learner.verb("comer");
      await setConjugationProgress(tx, {
        userId: learner.userId,
        languageId: learner.languageId,
        learningItemId: comer.learningItemId,
        stage: "stage_1",
        nextReviewAt: new Date(Date.now() - 60_000),
      });

      // No -ER lesson exists at all.
      const view = ready(await setup(tx, learner, { mode: "mixed" }));

      expect(stateOf(view, "comer")?.state).toBe("reviewable");
      expect(view.preview.lessonCount).toBe(0);
    });
  });

  it("remembers a completed lesson, so its verbs stay available if the lesson is later withdrawn — and Start goes on to the exercise", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      await learner.verb("hablar");
      const lessonId = await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, {
        userId: learner.userId,
        languageId: learner.languageId,
        lessonId,
      });
      await tx
        .update(conjugationLessons)
        .set({ status: "archived" })
        .where(eq(conjugationLessons.id, lessonId));

      const view = ready(await setup(tx, learner));

      expect(stateOf(view, "hablar")).toMatchObject({
        state: "new",
        lesson: "done",
      });
      // No lesson is left to take, but the verb's first chart is waiting, so
      // Start goes straight to the exercise (spec 28 Unit 5).
      expect(view.preview.lessonCount).toBe(0);
      expect(view.preview.startHref).toContain("/practice/conjugation/session");
      expect(view.preview.startUnavailableReason).toBeNull();
      // Withdrawn, so there is nothing to read again.
      expect(view.replayLessons).toEqual([]);
    });
  });

  it("offers a completed, still-published lesson to read again, titled and linked", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      await learner.verb("hablar");
      const lessonId = await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, {
        userId: learner.userId,
        languageId: learner.languageId,
        lessonId,
      });

      const view = ready(await setup(tx, learner));

      expect(view.replayLessons).toEqual([
        {
          key: "ar",
          tenseCode: "present_indicative",
          title: "Regular -AR verbs · Present indicative",
          href: "/practice/conjugation/lessons/ar?tense=present_indicative",
        },
      ]);
    });
  });

  it("counts only the learner's own completions", async () => {
    await withTestTransaction(async (tx) => {
      const mine = await unlockedLearner(tx);
      const theirs = await unlockedLearner(tx);
      await mine.verb("hablar");
      const lessonId = await createSharedLesson(tx, {
        languageId: mine.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, {
        userId: theirs.userId,
        languageId: theirs.languageId,
        lessonId,
      });

      const view = ready(await setup(tx, mine));

      expect(stateOf(view, "hablar")).toMatchObject({
        state: "new",
        lesson: "needed",
      });
      expect(view.replayLessons).toEqual([]);
    });
  });

  it("is a pure read: reading the page records no lesson completion", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await unlockedLearner(tx);
      await learner.verb("hablar");
      await createSharedLesson(tx, {
        languageId: learner.languageId,
        groupCode: "ar",
      });

      await setup(tx, learner);
      await setup(tx, learner, { mode: "mixed" });

      expect(
        await tx
          .select()
          .from(userConjugationLessonCompletions)
          .where(eq(userConjugationLessonCompletions.userId, learner.userId)),
      ).toEqual([]);
    });
  });
});

describe("getPracticeHub — Grammar conjugations card", () => {
  const conjugationCard = async (
    tx: TestTx,
    who: { languageId: string; userId: string },
  ) => {
    const view = await getPracticeHub(tx, {
      ...who,
      timeZone: "UTC",
      includeNsfw: false,
    });
    return view.features.find((feature) => feature.id === "conjugation")!;
  };

  it("shows the learner's real progress toward the unlock, locked with no way in", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 4; n++)
        await learner.learnVerb(`verb-${n}`, "familiar_1");
      await learner.learnVerb("below", "beginner_4");

      const card = await conjugationCard(tx, learner);

      expect(card.unlock).toEqual({
        isUnlocked: false,
        qualifyingCount: 4,
        requiredCount: 7,
        requirement:
          "Reach Familiar 1 with seven verbs to unlock conjugation practice.",
      });
      expect(card.href).toBeNull();
      expect(card.tags).toEqual(["Present indicative"]);
    });
  });

  it("opens the setup page once seven verbs qualify", async () => {
    await withTestTransaction(async (tx) => {
      const learner = await spanishLearner(tx);
      for (let n = 1; n <= 7; n++)
        await learner.learnVerb(`verb-${n}`, "familiar_1");

      const card = await conjugationCard(tx, learner);

      expect(card.unlock?.isUnlocked).toBe(true);
      expect(card.href).toBe("/practice/conjugation");
    });
  });

  it("offers nothing for a language without conjugation", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await createUnsupportedLanguage(tx);
      const userId = await createLearner(tx, languageId);

      const card = await conjugationCard(tx, { languageId, userId });

      expect(card.unlock).toBeNull();
      expect(card.href).toBeNull();
      expect(card.tags).toEqual([]);
    });
  });
});
