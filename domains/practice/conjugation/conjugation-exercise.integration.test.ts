import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  practiceSessions,
  userConjugationAnswers,
  userConjugationAttempts,
  userConjugationProgress,
  userItemProgress,
  userLevelProgress,
} from "@/db/schema";
import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";
import { getConjugationConfig } from "@/domains/curriculum/conjugation";

import {
  applyConjugationVacationSchedulingAdjustment,
  listConjugationStatistics,
} from "./conjugation-attempt-repository";
import {
  recordConjugationSession,
  startConjugationExercise,
  startConjugationSession,
  submitConjugationExerciseAnswers,
} from "./conjugation-exercise-service";
import { getVerbGrammarProgress } from "./conjugation-service";
import {
  HABLAR_FORMS,
  createConjugation,
  createLearnedVerb,
  createLearner,
  createLevel,
  createSentence,
  createSentenceSet,
  createSharedLesson,
  createVocabularyItem,
  ensureSpanish,
  recordLessonCompletion,
  setConjugationProgress,
} from "./conjugation-test-fixtures";
import type { ConjugationSetupParams } from "./conjugation-types";

/**
 * Spec 28 §9 against the real database: an exercise is its recorded answers.
 * The pure rules (what is clean, what the schedule says, which sentence comes
 * next) have unit tests; what only a database can show is here — what is
 * recorded, once, for one learner, what a refusal leaves behind, and that the
 * stage moves exactly once, in the transaction that records the last right
 * answer.
 */

const PRESENT = "present_indicative";
const NOW = new Date("2026-12-15T12:00:00.000Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SUBJECT_CODES = getConjugationConfig("es-MX")!.subjects.map(
  (subject) => subject.code,
);
const PARAMS: ConjugationSetupParams = {
  mode: "new",
  tense: "all",
  type: "all",
  verbIds: [],
};

type World = Awaited<ReturnType<typeof world>>;

/**
 * A Spanish learner with seven qualifying verbs (the unlock), the -AR lesson
 * already completed, and `hablar` ready for its first chart.
 */
async function world(
  tx: TestTx,
  {
    lessonDone = true,
    chartVariations = {},
  }: {
    lessonDone?: boolean;
    /** Other answers approved for `hablar`'s chart cells, by subject code. */
    chartVariations?: Readonly<Record<string, readonly string[]>>;
  } = {},
) {
  const languageId = await ensureSpanish(tx);
  const userId = await createLearner(tx, languageId);
  const level = await createLevel(tx, { languageId, unlockedFor: [userId] });
  const learn = (term: string) =>
    createLearnedVerb(tx, {
      userId,
      languageId,
      levelId: level.levelId,
      groupId: level.groupId,
      term,
      stage: "familiar_1",
    });
  for (let n = 1; n <= 7; n++) await learn(`filler-${n}`);

  const lessonId = await createSharedLesson(tx, {
    languageId,
    groupCode: "ar",
  });
  if (lessonDone) {
    await recordLessonCompletion(tx, { userId, languageId, lessonId });
  }
  const hablarId = await learn("hablar");
  await createConjugation(tx, {
    languageId,
    learningItemId: hablarId,
    forms: HABLAR_FORMS,
    acceptedVariations: chartVariations,
  });

  return {
    tx,
    userId,
    languageId,
    level,
    learn,
    hablarId,
    scope: { userId, languageId, includeNsfw: false },
  };
}

const startFor = (
  w: World,
  extra: {
    learningItemId?: string;
    supplementalKind?: "chart" | "simple" | "complex";
    now?: Date;
    random?: () => number;
  } = {},
) =>
  startConjugationExercise(w.tx, {
    ...w.scope,
    learningItemId: extra.learningItemId ?? w.hablarId,
    tenseCode: PRESENT,
    now: extra.now ?? NOW,
    supplementalKind: extra.supplementalKind,
    random: extra.random,
  });

const submit = (
  w: World,
  attemptId: string,
  answers: { subjectCode: string; tryNumber: number; answer: string }[],
  now: Date = NOW,
) =>
  submitConjugationExerciseAnswers(w.tx, {
    ...w.scope,
    attemptId,
    answers,
    now,
  });

/** One first-try answer per subject, from `forms`, with `wrong` overriding some. */
const firstTries = (
  forms: Readonly<Record<string, string>>,
  wrong: Readonly<Record<string, string>> = {},
) =>
  SUBJECT_CODES.map((subjectCode) => ({
    subjectCode,
    tryNumber: 1,
    answer: wrong[subjectCode] ?? forms[subjectCode]!,
  }));

const progressOf = async (w: World, learningItemId = w.hablarId) => {
  const [row] = await w.tx
    .select()
    .from(userConjugationProgress)
    .where(
      and(
        eq(userConjugationProgress.userId, w.userId),
        eq(userConjugationProgress.learningItemId, learningItemId),
      ),
    );
  return row ?? null;
};

const attemptsOf = (w: World) =>
  w.tx
    .select()
    .from(userConjugationAttempts)
    .where(eq(userConjugationAttempts.userId, w.userId));

const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => error as { code?: string },
  );

/** Stage 2, due an hour ago: what a learner who cleared the chart yesterday has. */
const dueAtStage = (w: World, stage: "stage_1" | "stage_2" | "stage_3") =>
  setConjugationProgress(w.tx, {
    userId: w.userId,
    languageId: w.languageId,
    learningItemId: w.hablarId,
    stage,
    nextReviewAt: new Date(NOW.getTime() - HOUR),
  });

/* -------------------------------------------------------------------------- */

describe("a chart exercise", () => {
  it("clean on every first try: the item enters Stage 2, due in a day, and the exercise is finished once", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const coreBefore = await tx
        .select()
        .from(userItemProgress)
        .where(eq(userItemProgress.userId, w.userId));

      const view = await startFor(w);
      expect(view).toMatchObject({
        kind: "chart",
        stageLabel: "Stage 1 · Chart",
        requiredCount: 6,
        doneCount: 0,
        isFinished: false,
      });
      // Nothing is recorded as progress until the exercise is finished.
      expect(await progressOf(w)).toBeNull();

      const result = await submit(w, view.attemptId, firstTries(HABLAR_FORMS));

      expect(result.exercise.isFinished).toBe(true);
      expect(result.exercise.outcome).toMatchObject({
        isClean: true,
        direction: "advanced",
        stageLabel: "Stage 2 · Simple sentences",
        firstTryCorrectCount: 6,
      });
      expect(result.results.every((entry) => entry.isCorrect)).toBe(true);
      const progress = await progressOf(w);
      expect(progress).toMatchObject({ stage: "stage_2" });
      expect(progress?.nextReviewAt).toEqual(new Date(NOW.getTime() + DAY));

      const [attempt] = await attemptsOf(w);
      expect(attempt).toMatchObject({
        status: "finished",
        isClean: true,
        stageBefore: "stage_1",
        stageAfter: "stage_2",
      });
      // Practice never touches core vocabulary SRS.
      expect(
        await tx
          .select()
          .from(userItemProgress)
          .where(eq(userItemProgress.userId, w.userId)),
      ).toEqual(coreBefore);
    });
  });

  it("a wrong answer comes back until it is typed right, and the first try decides: Stage 1 again in 4 hours", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);

      const first = await submit(
        w,
        view.attemptId,
        firstTries(HABLAR_FORMS, { yo: "hablé" }),
      );
      expect(first.exercise.isFinished).toBe(false);
      expect(first.exercise.queue).toEqual(["yo"]);
      expect(first.results.find((r) => r.subjectCode === "yo")).toMatchObject({
        isCorrect: false,
        entered: "hablé",
        expected: "hablo",
      });
      // The five right answers carry no expected form: it is revealed only for a miss.
      expect(
        first.results
          .filter((r) => r.subjectCode !== "yo")
          .every((r) => r.expected === null),
      ).toBe(true);
      expect(await progressOf(w)).toBeNull();

      const second = await submit(w, view.attemptId, [
        { subjectCode: "yo", tryNumber: 2, answer: "hablo" },
      ]);
      expect(second.exercise.isFinished).toBe(true);
      expect(second.exercise.outcome).toMatchObject({
        isClean: false,
        direction: "held",
        stageLabel: "Stage 1 · Chart",
        firstTryCorrectCount: 5,
      });
      const progress = await progressOf(w);
      expect(progress).toMatchObject({ stage: "stage_1" });
      expect(progress?.nextReviewAt).toEqual(
        new Date(NOW.getTime() + 4 * HOUR),
      );
    });
  });

  it("grades exactly: accents matter and a near miss is a miss", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      const result = await submit(
        w,
        view.attemptId,
        firstTries(HABLAR_FORMS, { yo: "hablò", tu: "hablass", el: " HABLA " }),
      );
      const byCode = Object.fromEntries(
        result.results.map((entry) => [entry.subjectCode, entry.isCorrect]),
      );
      expect(byCode).toMatchObject({ yo: false, tu: false, el: true });
    });
  });

  it("accepts an answer an Admin approved as a variation — for that subject only", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx, { chartVariations: { tu: ["hablás"] } });
      const view = await startFor(w);
      const result = await submit(
        w,
        view.attemptId,
        firstTries(HABLAR_FORMS, { tu: "hablás", yo: "hablás" }),
      );
      const byCode = Object.fromEntries(
        result.results.map((entry) => [entry.subjectCode, entry.isCorrect]),
      );
      expect(byCode).toMatchObject({ tu: true, yo: false });
    });
  });

  it("an empty cell is recorded as a miss, so the learner is shown the form they did not know", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      const result = await submit(
        w,
        view.attemptId,
        firstTries(HABLAR_FORMS, { yo: "" }),
      );
      expect(result.results.find((r) => r.subjectCode === "yo")).toMatchObject({
        isCorrect: false,
        expected: "hablo",
      });
    });
  });

  it("a try already on record is replayed, never recorded twice", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      const answers = firstTries(HABLAR_FORMS, { yo: "hablé" });

      const once = await submit(w, view.attemptId, answers);
      const again = await submit(w, view.attemptId, answers);

      expect(again.results).toEqual(once.results);
      const rows = await tx
        .select()
        .from(userConjugationAnswers)
        .where(eq(userConjugationAnswers.attemptId, view.attemptId));
      expect(rows).toHaveLength(6);
    });
  });

  it("refuses a try that skips ahead, and answers for a subject the language does not have", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      expect(
        await refusal(
          submit(w, view.attemptId, [
            { subjectCode: "yo", tryNumber: 3, answer: "hablo" },
          ]),
        ),
      ).toMatchObject({ code: "LESSON_STATE_INVALID" });
      expect(
        await refusal(
          submit(w, view.attemptId, [
            { subjectCode: "vosotros", tryNumber: 1, answer: "habláis" },
          ]),
        ),
      ).toMatchObject({ code: "LESSON_STATE_INVALID" });
    });
  });

  it("takes no more answers once finished: a late answer is dropped and the stage does not move again", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      await submit(w, view.attemptId, firstTries(HABLAR_FORMS));
      const finished = await progressOf(w);

      // A screen that was out of date sends a miss for a form already done.
      const late = await submit(w, view.attemptId, [
        { subjectCode: "yo", tryNumber: 2, answer: "hablé" },
      ]);

      expect(late.exercise.isFinished).toBe(true);
      expect(late.results).toEqual([]);
      expect(await progressOf(w)).toEqual(finished);
      const rows = await tx
        .select()
        .from(userConjugationAnswers)
        .where(eq(userConjugationAnswers.attemptId, view.attemptId));
      expect(rows).toHaveLength(6);
    });
  });
});

describe("leaving an exercise halfway", () => {
  it("keeps the answers, changes nothing, and carries on within a day", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      await submit(w, view.attemptId, firstTries(HABLAR_FORMS).slice(0, 2));
      expect(await progressOf(w)).toBeNull();

      const resumed = await startFor(w, {
        now: new Date(NOW.getTime() + 23 * HOUR),
      });
      expect(resumed.attemptId).toBe(view.attemptId);
      expect(resumed.doneCount).toBe(2);
    });
  });

  it("starts again after a day, discarding the stale answers", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      await submit(w, view.attemptId, firstTries(HABLAR_FORMS).slice(0, 2));

      const fresh = await startFor(w, {
        now: new Date(NOW.getTime() + 25 * HOUR),
      });
      expect(fresh.attemptId).not.toBe(view.attemptId);
      expect(fresh.doneCount).toBe(0);
      expect(await attemptsOf(w)).toHaveLength(1);
    });
  });

  it("refuses answers to an exercise that has been left for more than a day", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      expect(
        await refusal(
          submit(
            w,
            view.attemptId,
            firstTries(HABLAR_FORMS),
            new Date(NOW.getTime() + 25 * HOUR),
          ),
        ),
      ).toMatchObject({ code: "LESSON_STATE_EXPIRED" });
    });
  });
});

describe("what may be practiced", () => {
  it("never lets an item be reviewed early: a scheduled item cannot be started", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      await submit(w, view.attemptId, firstTries(HABLAR_FORMS));

      expect(await refusal(startFor(w))).toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
    });
  });

  it("waits for its lesson: a new item whose lesson is not done cannot be started", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx, { lessonDone: false });
      expect(await refusal(startFor(w))).toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
    });
  });

  it("refuses a verb the learner has not unlocked, with the same answer as any other refusal", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const lowVerb = await createLearnedVerb(tx, {
        userId: w.userId,
        languageId: w.languageId,
        levelId: w.level.levelId,
        groupId: w.level.groupId,
        term: "hablar-beginner",
        stage: "beginner_1",
      });
      await createConjugation(tx, {
        languageId: w.languageId,
        learningItemId: lowVerb,
      });
      expect(
        await refusal(startFor(w, { learningItemId: lowVerb })),
      ).toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
    });
  });

  it("will not let one learner answer another's exercise", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);

      const other = await createLearner(tx, w.languageId);
      for (let n = 1; n <= 7; n++) {
        await createLearnedVerb(tx, {
          userId: other,
          languageId: w.languageId,
          levelId: w.level.levelId,
          groupId: w.level.groupId,
          term: `other-${n}`,
          stage: "familiar_1",
        });
      }
      await tx
        .insert(userLevelProgress)
        .values({ userId: other, levelId: w.level.levelId, unlockedAt: NOW });

      expect(
        await refusal(
          submitConjugationExerciseAnswers(tx, {
            userId: other,
            languageId: w.languageId,
            includeNsfw: false,
            attemptId: view.attemptId,
            answers: firstTries(HABLAR_FORMS),
            now: NOW,
          }),
        ),
      ).toMatchObject({ code: "LESSON_STATE_INVALID" });
      expect(await progressOf(w)).toBeNull();
    });
  });
});

describe("sentence exercises", () => {
  it("an item due at Stage 2 waits, never skipped, until a full published set exists for the learner", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await dueAtStage(w, "stage_2");

      // Nothing written yet.
      expect(await refusal(startFor(w))).toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
      // Five of six subjects: still not a set.
      for (const code of SUBJECT_CODES.slice(0, 5)) {
        await createSentence(tx, {
          languageId: w.languageId,
          learningItemId: w.hablarId,
          subjectCode: code,
          kind: "simple",
          answer: HABLAR_FORMS[code as keyof typeof HABLAR_FORMS],
        });
      }
      expect(await refusal(startFor(w))).toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
      // A complete set, but held back to a level this learner has not reached.
      await createSentenceSet(tx, {
        languageId: w.languageId,
        learningItemId: w.hablarId,
        kind: "simple",
        forms: HABLAR_FORMS,
        availableFromLevel: w.level.levelNumber + 1,
      });
      expect(await refusal(startFor(w))).toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
      // A pending set is not approved.
      await createSentenceSet(tx, {
        languageId: w.languageId,
        learningItemId: w.hablarId,
        kind: "simple",
        forms: HABLAR_FORMS,
        status: "pending",
      });
      expect(await refusal(startFor(w))).toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
      // The item has waited at its stage the whole time.
      expect(await progressOf(w)).toMatchObject({ stage: "stage_2" });

      await createSentence(tx, {
        languageId: w.languageId,
        learningItemId: w.hablarId,
        subjectCode: SUBJECT_CODES[5]!,
        kind: "simple",
        answer: HABLAR_FORMS[SUBJECT_CODES[5] as keyof typeof HABLAR_FORMS],
      });
      const view = await startFor(w);
      expect(view).toMatchObject({
        kind: "simple",
        stageLabel: "Stage 2 · Simple sentences",
      });
    });
  });

  it("a clean simple exercise moves the item to Stage 3, due in three days", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await dueAtStage(w, "stage_2");
      await createSentenceSet(tx, {
        languageId: w.languageId,
        learningItemId: w.hablarId,
        kind: "simple",
        forms: HABLAR_FORMS,
      });

      const view = await startFor(w, { random: () => 0 });
      expect(view.cells.every((cell) => cell.sentence !== null)).toBe(true);
      expect(view.cells[0]!.sentence).toMatchObject({
        hint: "hablar",
        translation: "yo translated",
      });
      // The answers are not in what the browser is given.
      expect(JSON.stringify(view)).not.toContain("hablamos");

      const result = await submit(w, view.attemptId, firstTries(HABLAR_FORMS));
      expect(result.exercise.outcome).toMatchObject({
        isClean: true,
        stageLabel: "Stage 3 · Complex sentences",
      });
      const progress = await progressOf(w);
      expect(progress).toMatchObject({ stage: "stage_3" });
      expect(progress?.nextReviewAt).toEqual(new Date(NOW.getTime() + 3 * DAY));
    });
  });

  it("accepts a variation an Admin approved for a sentence: typing it first time keeps the exercise clean", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await dueAtStage(w, "stage_2");
      await createSentenceSet(tx, {
        languageId: w.languageId,
        learningItemId: w.hablarId,
        kind: "simple",
        forms: HABLAR_FORMS,
        acceptedVariations: { tu: ["hablás"] },
      });

      const view = await startFor(w);
      const result = await submit(
        w,
        view.attemptId,
        firstTries(HABLAR_FORMS, { tu: "hablás" }),
      );
      expect(result.exercise.outcome).toMatchObject({ isClean: true });
      expect(await progressOf(w)).toMatchObject({ stage: "stage_3" });
    });
  });

  it("a miss at Stage 3 drops the item to Stage 2 in 8 hours; a clean Stage 3 masters it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await dueAtStage(w, "stage_3");
      await createSentenceSet(tx, {
        languageId: w.languageId,
        learningItemId: w.hablarId,
        kind: "complex",
        forms: HABLAR_FORMS,
      });

      const missed = await startFor(w);
      await submit(
        w,
        missed.attemptId,
        firstTries(HABLAR_FORMS, { yo: "hablé" }),
      );
      const done = await submit(w, missed.attemptId, [
        { subjectCode: "yo", tryNumber: 2, answer: "hablo" },
      ]);
      expect(done.exercise.outcome).toMatchObject({ direction: "dropped" });
      const dropped = await progressOf(w);
      expect(dropped).toMatchObject({ stage: "stage_2" });
      expect(dropped?.nextReviewAt).toEqual(new Date(NOW.getTime() + 8 * HOUR));

      // Back at Stage 3 and clean: mastered, with nothing left to schedule.
      await tx
        .update(userConjugationProgress)
        .set({ stage: "stage_3", nextReviewAt: new Date(NOW.getTime() - HOUR) })
        .where(eq(userConjugationProgress.userId, w.userId));
      const clean = await startFor(w, { now: new Date(NOW.getTime() + DAY) });
      const mastered = await submit(
        w,
        clean.attemptId,
        firstTries(HABLAR_FORMS),
        new Date(NOW.getTime() + DAY),
      );
      expect(mastered.exercise.outcome).toMatchObject({
        stageLabel: "Mastered",
        nextReviewLabel: null,
      });
      expect(await progressOf(w)).toMatchObject({
        stage: "mastered",
        nextReviewAt: null,
      });
    });
  });

  it("never moves an item off Mastered, even by an exercise that was already open when it was mastered", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await dueAtStage(w, "stage_3");
      await createSentenceSet(tx, {
        languageId: w.languageId,
        learningItemId: w.hablarId,
        kind: "complex",
        forms: HABLAR_FORMS,
      });
      const open = await startFor(w);

      // Meanwhile the item becomes Mastered (set directly: this is the guard's
      // job, whatever way it happened).
      await tx
        .update(userConjugationProgress)
        .set({ stage: "mastered", nextReviewAt: null })
        .where(eq(userConjugationProgress.userId, w.userId));

      // A first-try miss, corrected: on its own it drops a Stage 3 item to Stage 2.
      await submit(
        w,
        open.attemptId,
        firstTries(HABLAR_FORMS, { yo: "hablé" }),
      );
      await submit(w, open.attemptId, [
        { subjectCode: "yo", tryNumber: 2, answer: "hablo" },
      ]);

      expect(await progressOf(w)).toMatchObject({
        stage: "mastered",
        nextReviewAt: null,
      });
      const [attempt] = await attemptsOf(w);
      expect(attempt).toMatchObject({
        status: "finished",
        isClean: false,
        stageAfter: null,
      });
    });
  });
});

describe("supplemental practice of a mastered item", () => {
  it("never changes mastery or the schedule, whatever the answers, and is not counted in statistics", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemId: w.hablarId,
        stage: "mastered",
      });
      const before = await progressOf(w);

      const view = await startFor(w, { supplementalKind: "chart" });
      expect(view).toMatchObject({
        isSupplemental: true,
        stageLabel: "Mastered · supplemental practice",
      });
      await submit(w, view.attemptId, firstTries(HABLAR_FORMS, { yo: "x" }));
      const done = await submit(w, view.attemptId, [
        { subjectCode: "yo", tryNumber: 2, answer: "hablo" },
      ]);

      expect(done.exercise.isFinished).toBe(true);
      expect(done.exercise.outcome).toMatchObject({
        isSupplemental: true,
        stageLabel: null,
        direction: null,
      });
      expect(await progressOf(w)).toEqual(before);
      const [attempt] = await attemptsOf(w);
      expect(attempt).toMatchObject({ isSupplemental: true, stageAfter: null });
      expect(
        await listConjugationStatistics(tx, {
          userId: w.userId,
          learningItemId: w.hablarId,
        }),
      ).toEqual([]);
    });
  });

  it("is offered only for a mastered item, and only with an exercise that has content", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      // A new item: no supplemental practice.
      expect(
        await refusal(startFor(w, { supplementalKind: "chart" })),
      ).toMatchObject({ code: "LESSON_ITEM_NOT_ELIGIBLE" });

      await setConjugationProgress(tx, {
        userId: w.userId,
        languageId: w.languageId,
        learningItemId: w.hablarId,
        stage: "mastered",
      });
      // Mastered, but no complex sentences are published.
      expect(
        await refusal(startFor(w, { supplementalKind: "complex" })),
      ).toMatchObject({ code: "LESSON_ITEM_NOT_ELIGIBLE" });
    });
  });
});

describe("a session", () => {
  it("is its lesson first, then its exercises", async () => {
    await withTestTransaction(async (tx) => {
      const needsLesson = await world(tx, { lessonDone: false });
      const lesson = await startConjugationSession(tx, {
        ...needsLesson.scope,
        params: PARAMS,
      });
      expect(lesson.kind).toBe("session");
    });

    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const session = await startConjugationSession(tx, {
        ...w.scope,
        params: PARAMS,
      });
      expect(session).toMatchObject({
        kind: "exercises",
        steps: [
          {
            learningItemId: w.hablarId,
            kind: "chart",
            stageLabel: "Stage 1 · Chart",
            isSupplemental: false,
          },
        ],
      });
    });
  });

  it("logs a finished session once, and refuses to claim an exercise that is not finished", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const sessionId = crypto.randomUUID();
      const view = await startFor(w);

      expect(
        await refusal(
          recordConjugationSession(tx, {
            ...w.scope,
            sessionId,
            attemptIds: [view.attemptId],
            now: NOW,
          }),
        ),
      ).toMatchObject({ code: "LESSON_STATE_INVALID" });

      await submit(w, view.attemptId, firstTries(HABLAR_FORMS));
      const log = () =>
        recordConjugationSession(tx, {
          ...w.scope,
          sessionId,
          attemptIds: [view.attemptId],
          now: NOW,
        });
      expect(await log()).toEqual({ recorded: true });
      expect(await log()).toEqual({ recorded: false });

      const rows = await tx
        .select()
        .from(practiceSessions)
        .where(eq(practiceSessions.userId, w.userId));
      expect(rows).toEqual([
        expect.objectContaining({
          practiceType: "conjugation",
          languageId: w.languageId,
          sourceSessionId: sessionId,
        }),
      ]);
    });
  });
});

describe("a verb's item page", () => {
  it("shows its own Grammar Practice progress, apart from vocabulary", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const view = await startFor(w);
      await submit(w, view.attemptId, firstTries(HABLAR_FORMS, { yo: "x" }));
      await submit(w, view.attemptId, [
        { subjectCode: "yo", tryNumber: 2, answer: "hablo" },
      ]);

      const progress = await getVerbGrammarProgress(tx, {
        userId: w.userId,
        learningItemId: w.hablarId,
        includeNsfw: false,
        now: NOW,
      });
      expect(progress).toMatchObject({
        isEligible: true,
        tenses: [
          {
            tenseCode: PRESENT,
            state: "scheduled",
            progressLabel: "Stage 1 · Chart",
            exercisesFinished: 1,
            accuracyPercent: 83,
          },
        ],
      });
    });
  });

  it("is absent for a word that is not a verb the learner can practice", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const noun = await createVocabularyItem(tx, {
        languageId: w.languageId,
        levelId: w.level.levelId,
        groupId: w.level.groupId,
        term: "casa",
        partOfSpeech: "noun",
      });
      expect(
        await getVerbGrammarProgress(tx, {
          userId: w.userId,
          learningItemId: noun,
          includeNsfw: false,
          now: NOW,
        }),
      ).toBeNull();
    });
  });
});

describe("Vacation Mode", () => {
  it("shifts a review date by the vacation, restarts a wait begun during it, and leaves mastery, the anchor and everyone else's dates alone", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const vacationStart = new Date("2026-12-01T00:00:00.000Z");
      const vacationEnd = new Date("2026-12-11T00:00:00.000Z");
      const tenses = ["tense_before", "tense_during", "tense_mastered"];

      const rows = [
        // Wait began before the vacation: due date moves by its length (10 days).
        {
          tenseCode: tenses[0]!,
          stage: "stage_2" as const,
          nextReviewAt: new Date("2026-12-03T00:00:00.000Z"),
          updatedAt: new Date("2026-11-30T00:00:00.000Z"),
        },
        // Wait began during it (a 1-day interval, started 5 days in): counts from the end.
        {
          tenseCode: tenses[1]!,
          stage: "stage_2" as const,
          nextReviewAt: new Date("2026-12-07T00:00:00.000Z"),
          updatedAt: new Date("2026-12-06T00:00:00.000Z"),
        },
        {
          tenseCode: tenses[2]!,
          stage: "mastered" as const,
          nextReviewAt: null,
          updatedAt: new Date("2026-11-20T00:00:00.000Z"),
        },
      ];
      await tx.insert(userConjugationProgress).values(
        rows.map((row) => ({
          userId: w.userId,
          languageId: w.languageId,
          learningItemId: w.hablarId,
          ...row,
        })),
      );
      // Someone not on vacation, with exactly the date the first row has.
      const bystander = await createLearner(tx, w.languageId);
      await tx.insert(userConjugationProgress).values({
        userId: bystander,
        languageId: w.languageId,
        learningItemId: w.hablarId,
        ...rows[0]!,
      });

      await applyConjugationVacationSchedulingAdjustment(
        tx,
        w.userId,
        vacationStart,
        vacationEnd,
      );

      const after = new Map(
        (
          await tx
            .select()
            .from(userConjugationProgress)
            .where(eq(userConjugationProgress.userId, w.userId))
        ).map((row) => [row.tenseCode, row]),
      );
      expect(after.get("tense_before")?.nextReviewAt).toEqual(
        new Date("2026-12-13T00:00:00.000Z"),
      );
      expect(after.get("tense_during")?.nextReviewAt).toEqual(
        new Date("2026-12-12T00:00:00.000Z"),
      );
      expect(after.get("tense_mastered")?.nextReviewAt).toBeNull();
      for (const row of rows) {
        expect(after.get(row.tenseCode)?.updatedAt).toEqual(row.updatedAt);
      }

      const [other] = await tx
        .select()
        .from(userConjugationProgress)
        .where(eq(userConjugationProgress.userId, bystander));
      expect(other?.nextReviewAt).toEqual(rows[0]!.nextReviewAt);
    });
  });
});
