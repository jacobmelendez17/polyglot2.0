import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  conjugationLessons,
  userConjugationLessonCompletions,
  userConjugationProgress,
  userItemProgress,
  verbConjugations,
} from "@/db/schema";
import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";

import {
  completeConjugationLesson,
  getConjugationLessonReplay,
  startConjugationLessonQuiz,
  startConjugationLessonSession,
  submitConjugationLessonAnswer,
} from "./conjugation-lesson-service";
import type { ConjugationLessonQuizResult } from "./conjugation-lesson-types";
import { buildConjugationSessionHref } from "./conjugation-setup-params";
import {
  HABLAR_FORMS,
  PUBLISHABLE_LESSON_CONTENT,
  TENER_FORMS,
  createConjugation,
  createIrregularLesson,
  createLearnedVerb,
  createLearner,
  createLevel,
  createSharedLesson,
  ensureSpanish,
  recordLessonCompletion,
} from "./conjugation-test-fixtures";
import type { ConjugationSetupParams } from "./conjugation-types";

/**
 * Spec 28 §8 against the real database: a lesson is read, quizzed and
 * recorded, and every claim the signed token makes is checked again against
 * what is published *now* before anything is written. The grading and token
 * rules have unit tests; what only a database can show is here — what is
 * recorded, once, for one learner, and what a refusal leaves behind.
 */

const PARAMS: ConjugationSetupParams = {
  mode: "new",
  tense: "all",
  type: "all",
  verbIds: [],
};
const PRESENT = "present_indicative";

const COMER_FORMS = {
  yo: "como",
  tu: "comes",
  el: "come",
  nosotros: "comemos",
  ustedes: "comen",
  ellos: "comen",
} as const;

type World = Awaited<ReturnType<typeof world>>;

/** A Spanish learner with seven qualifying verbs (the unlock), and a way to add the verbs under test. */
async function world(tx: TestTx) {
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

  const verb = async (
    term: string,
    {
      classification = "regular",
      forms,
    }: {
      classification?: "regular" | "irregular";
      forms?: Readonly<Record<string, string>>;
    } = {},
  ) => {
    const learningItemId = await learn(term);
    const conjugationId = await createConjugation(tx, {
      languageId,
      learningItemId,
      classification,
      forms,
    });
    return { learningItemId, conjugationId };
  };

  return {
    tx,
    userId,
    languageId,
    verb,
    who: { userId, languageId },
    scope: { userId, languageId, includeNsfw: false },
  };
}

const start = (w: World, params: ConjugationSetupParams = PARAMS) =>
  startConjugationLessonSession(w.tx, { ...w.scope, params });

async function session(w: World) {
  const result = await start(w);
  if (result.kind !== "session") {
    throw new Error(`expected a session, got ${result.kind}`);
  }
  return result;
}

/** Answers every question of a quiz with `forms[subject]`, and returns the finished quiz. */
async function passQuiz(
  w: World,
  token: string,
  forms: Readonly<Record<string, string>>,
): Promise<ConjugationLessonQuizResult> {
  let result = await startConjugationLessonQuiz(w.tx, { token, ...w.who });
  while (result.phase === "quiz") {
    const question = result.currentQuestion!;
    result = await submitConjugationLessonAnswer(w.tx, {
      token: result.token,
      ...w.who,
      questionId: question.questionId,
      answer: forms[question.subjectCode]!,
    });
  }
  return result;
}

const complete = (w: World, token: string, idempotencyKey?: string) =>
  completeConjugationLesson(w.tx, {
    token,
    ...w.who,
    includeNsfw: false,
    idempotencyKey: idempotencyKey ?? crypto.randomUUID(),
  });

const completions = (w: World) =>
  w.tx
    .select()
    .from(userConjugationLessonCompletions)
    .where(eq(userConjugationLessonCompletions.userId, w.userId));

describe("a shared lesson, from the study screen to the record", () => {
  it("teaches with the earliest verb of the ending, quizzes each form, and records the completion once", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await w.verb("hablar", { forms: HABLAR_FORMS });
      await w.verb("caminar");
      const lessonId = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      const coreBefore = await tx
        .select()
        .from(userItemProgress)
        .where(eq(userItemProgress.userId, w.userId));

      const started = await session(w);
      expect(started.study).toMatchObject({
        kind: "shared",
        title: "Regular -AR verbs · Present indicative",
        verb: { infinitive: "hablar" },
        content: PUBLISHABLE_LESSON_CONTENT,
      });
      expect(started.study.chart?.map((row) => row.form)).toEqual([
        "hablo",
        "hablamos",
        "hablas",
        "hablan",
        "habla",
        "hablan",
      ]);
      expect(await completions(w)).toEqual([]);

      const quiz = await passQuiz(w, started.token, HABLAR_FORMS);
      expect(quiz.phase).toBe("complete");
      expect(quiz.quizStats).toMatchObject({
        requiredCount: 6,
        satisfiedCount: 6,
      });
      // Finishing the quiz is not the record: only the completion is.
      expect(await completions(w)).toEqual([]);

      const done = await complete(w, quiz.token);

      // No lesson is left, and hablar's chart is waiting: the session goes on
      // to its exercises (spec 28 Unit 5).
      expect(done).toEqual({
        title: "Regular -AR verbs · Present indicative",
        accuracy: 100,
        alreadyCompleted: false,
        remainingLessonCount: 0,
        nextStep: "exercises",
        nextHref: buildConjugationSessionHref(PARAMS),
      });
      expect(await completions(w)).toEqual([
        expect.objectContaining({ lessonId, languageId: w.languageId }),
      ]);
      // Completing a lesson enrolls nothing and moves no SRS value (spec 28 §8).
      expect(
        await tx
          .select()
          .from(userConjugationProgress)
          .where(eq(userConjugationProgress.userId, w.userId)),
      ).toEqual([]);
      expect(
        await tx
          .select()
          .from(userItemProgress)
          .where(eq(userItemProgress.userId, w.userId)),
      ).toEqual(coreBefore);
      // Both -AR verbs were taught by that one lesson: nothing is left to teach.
      expect((await start(w)).kind).toBe("empty");
    });
  });

  it("grades exactly, brings a wrong answer back until it is right, and reports the accuracy", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await w.verb("hablar", { forms: HABLAR_FORMS });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      const started = await session(w);

      let result = await startConjugationLessonQuiz(tx, {
        token: started.token,
        ...w.who,
      });
      expect(result.currentQuestion).toMatchObject({
        subjectCode: "yo",
        infinitive: "hablar",
      });
      // A form that is not the one asked for is wrong, whatever it resembles.
      result = await submitConjugationLessonAnswer(tx, {
        token: result.token,
        ...w.who,
        questionId: result.currentQuestion!.questionId,
        answer: "habla",
      });
      expect(result.feedback).toEqual({
        kind: "incorrect",
        userAnswer: "habla",
        expectedAnswer: "hablo",
      });
      expect(result.quizStats).toMatchObject({
        satisfiedCount: 0,
        attempts: 1,
        correctAttempts: 0,
      });

      while (result.phase === "quiz") {
        result = await submitConjugationLessonAnswer(tx, {
          token: result.token,
          ...w.who,
          questionId: result.currentQuestion!.questionId,
          answer:
            HABLAR_FORMS[
              result.currentQuestion!.subjectCode as keyof typeof HABLAR_FORMS
            ],
        });
      }

      // Six forms, one asked twice: six right answers in seven attempts.
      expect(result.quizStats).toMatchObject({
        requiredCount: 6,
        satisfiedCount: 6,
        attempts: 7,
        correctAttempts: 6,
      });
      expect((await complete(w, result.token)).accuracy).toBe(86);
    });
  });

  it("teaches one lesson at a time, and the next visit teaches the next", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await w.verb("hablar", { forms: HABLAR_FORMS });
      await w.verb("comer");
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "er",
      });

      const first = await session(w);
      expect(first.study.title).toBe("Regular -AR verbs · Present indicative");
      const done = await complete(
        w,
        (await passQuiz(w, first.token, HABLAR_FORMS)).token,
      );

      expect(done.remainingLessonCount).toBe(1);
      expect(done.nextHref).toBe("/practice/conjugation/session");

      const second = await session(w);
      expect(second.study.title).toBe("Regular -ER verbs · Present indicative");
      expect(second.study.verb?.infinitive).toBe("comer");
    });
  });

  it("shows a live lesson's published text, never the edit waiting to be published", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await w.verb("hablar", { forms: HABLAR_FORMS });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
        draft: { ...PUBLISHABLE_LESSON_CONTENT, tenseUsage: "Not yet public." },
      });

      const started = await session(w);

      expect(started.study.content.tenseUsage).toBe(
        PUBLISHABLE_LESSON_CONTENT.tenseUsage,
      );
    });
  });

  it("does not teach anything before Grammar Practice is unlocked", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await ensureSpanish(tx);
      const userId = await createLearner(tx, languageId);
      const level = await createLevel(tx, {
        languageId,
        unlockedFor: [userId],
      });
      const hablar = await createLearnedVerb(tx, {
        userId,
        languageId,
        levelId: level.levelId,
        groupId: level.groupId,
        term: "hablar",
        stage: "familiar_1",
      });
      await createConjugation(tx, { languageId, learningItemId: hablar });
      await createSharedLesson(tx, { languageId, groupCode: "ar" });

      expect(
        await startConjugationLessonSession(tx, {
          userId,
          languageId,
          includeNsfw: false,
          params: PARAMS,
        }),
      ).toEqual({ kind: "unavailable", reason: "locked" });
    });
  });
});

describe("an irregular verb's own lesson", () => {
  it("is taught with that verb, and titled by it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await w.verb("tener", {
        classification: "irregular",
        forms: TENER_FORMS,
      });
      const lessonId = await createIrregularLesson(tx, {
        languageId: w.languageId,
        conjugationId: tener.conjugationId,
      });

      const started = await session(w);
      expect(started.study).toMatchObject({
        kind: "irregular",
        title: "tener (irregular) · Present indicative",
        verb: { infinitive: "tener" },
        endings: null,
      });

      const done = await complete(
        w,
        (await passQuiz(w, started.token, TENER_FORMS)).token,
      );

      expect(done.title).toBe("tener (irregular) · Present indicative");
      expect((await completions(w)).map((row) => row.lessonId)).toEqual([
        lessonId,
      ]);
    });
  });
});

describe("completing a lesson", () => {
  /** A finished -AR quiz, ready to be completed. */
  async function finishedQuiz(tx: TestTx) {
    const w = await world(tx);
    const hablar = await w.verb("hablar", { forms: HABLAR_FORMS });
    const lessonId = await createSharedLesson(tx, {
      languageId: w.languageId,
      groupCode: "ar",
    });
    const started = await session(w);
    const quiz = await passQuiz(w, started.token, HABLAR_FORMS);
    return { w, hablar, lessonId, token: quiz.token };
  }

  it("answers a retry with the same key as it answered the first, and records nothing twice", async () => {
    await withTestTransaction(async (tx) => {
      const { w, token } = await finishedQuiz(tx);
      const key = crypto.randomUUID();

      const first = await complete(w, token, key);
      const retry = await complete(w, token, key);

      expect(retry).toEqual(first);
      expect(await completions(w)).toHaveLength(1);
    });
  });

  it("refuses a key that was already used for a different lesson, recording nothing", async () => {
    await withTestTransaction(async (tx) => {
      const { w, token } = await finishedQuiz(tx);
      await w.verb("comer", { forms: COMER_FORMS });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "er",
      });
      const key = crypto.randomUUID();
      await complete(w, token, key);

      // The -ER lesson is the one still ahead; the same key cannot stand for it.
      const next = await session(w);
      const quiz = await passQuiz(w, next.token, COMER_FORMS);
      await expect(complete(w, quiz.token, key)).rejects.toMatchObject({
        code: "IDEMPOTENCY_KEY_PAYLOAD_MISMATCH",
      });
      expect(await completions(w)).toHaveLength(1);
    });
  });

  it("keeps the first completion when a second tab finishes the same lesson", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await w.verb("hablar", { forms: HABLAR_FORMS });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      // Two tabs open on the same lesson before either finishes.
      const tabA = await session(w);
      const tabB = await session(w);
      const quizA = await passQuiz(w, tabA.token, HABLAR_FORMS);
      const quizB = await passQuiz(w, tabB.token, HABLAR_FORMS);

      const first = await complete(w, quizA.token);
      const [recorded] = await completions(w);
      const second = await complete(w, quizB.token);

      expect(first.alreadyCompleted).toBe(false);
      expect(second.alreadyCompleted).toBe(true);
      const after = await completions(w);
      expect(after).toHaveLength(1);
      expect(after[0]?.completedAt).toEqual(recorded?.completedAt);
    });
  });

  it("refuses a lesson withdrawn since the study screen opened, recording nothing", async () => {
    await withTestTransaction(async (tx) => {
      const { w, lessonId, token } = await finishedQuiz(tx);
      await tx
        .update(conjugationLessons)
        .set({ status: "archived" })
        .where(eq(conjugationLessons.id, lessonId));

      await expect(complete(w, token)).rejects.toMatchObject({
        code: "CURRICULUM_VALIDATION_FAILED",
      });
      expect(await completions(w)).toEqual([]);
    });
  });

  it("refuses when the verb's forms were withdrawn since, so a quiz is never recorded against nothing", async () => {
    await withTestTransaction(async (tx) => {
      const { w, hablar, token } = await finishedQuiz(tx);
      await tx
        .update(verbConjugations)
        .set({ status: "archived" })
        .where(eq(verbConjugations.id, hablar.conjugationId));

      await expect(complete(w, token)).rejects.toMatchObject({
        code: "CURRICULUM_VALIDATION_FAILED",
      });
      expect(await completions(w)).toEqual([]);
    });
  });

  it("refuses when the verb was reclassified since, because the lesson it needs is now a different one", async () => {
    await withTestTransaction(async (tx) => {
      const { w, hablar, token } = await finishedQuiz(tx);
      await tx
        .update(verbConjugations)
        .set({ classification: "irregular" })
        .where(eq(verbConjugations.id, hablar.conjugationId));

      await expect(complete(w, token)).rejects.toMatchObject({
        code: "CURRICULUM_VALIDATION_FAILED",
      });
      expect(await completions(w)).toEqual([]);
    });
  });

  it("refuses when the verb is no longer one the learner may practice", async () => {
    await withTestTransaction(async (tx) => {
      const { w, hablar, token } = await finishedQuiz(tx);
      // What the Danger Zone reset does to a verb.
      await tx
        .update(userItemProgress)
        .set({ srsStage: "beginner_1", highestSrsStageReached: "beginner_1" })
        .where(eq(userItemProgress.learningItemId, hablar.learningItemId));

      await expect(complete(w, token)).rejects.toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
      expect(await completions(w)).toEqual([]);
    });
  });

  it("refuses a token issued to another learner", async () => {
    await withTestTransaction(async (tx) => {
      const { w, token } = await finishedQuiz(tx);
      const other = await world(tx);

      await expect(
        completeConjugationLesson(tx, {
          token,
          userId: other.userId,
          languageId: other.languageId,
          includeNsfw: false,
          idempotencyKey: crypto.randomUUID(),
        }),
      ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
      expect(await completions(w)).toEqual([]);
      expect(await completions(other)).toEqual([]);
    });
  });

  it("refuses a lesson whose quiz was not finished", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await w.verb("hablar", { forms: HABLAR_FORMS });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      const started = await session(w);

      await expect(complete(w, started.token)).rejects.toMatchObject({
        code: "LESSON_QUIZ_NOT_READY",
      });
      const midQuiz = await startConjugationLessonQuiz(tx, {
        token: started.token,
        ...w.who,
      });
      await expect(complete(w, midQuiz.token)).rejects.toMatchObject({
        code: "LESSON_QUIZ_NOT_READY",
      });
      expect(await completions(w)).toEqual([]);
    });
  });
});

describe("reading a completed lesson again", () => {
  const replay = (w: World, lessonKey = "ar", tenseCode = PRESENT) =>
    getConjugationLessonReplay(w.tx, { ...w.scope, lessonKey, tenseCode });

  it("is offered only once the lesson has been completed, and writes nothing", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await w.verb("hablar", { forms: HABLAR_FORMS });
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      expect(await replay(w)).toBeNull();

      const started = await session(w);
      await complete(w, (await passQuiz(w, started.token, HABLAR_FORMS)).token);
      const [recorded] = await completions(w);

      const read = await replay(w);
      expect(read).toMatchObject({
        languageCode: "es-MX",
        study: {
          title: "Regular -AR verbs · Present indicative",
          verb: { infinitive: "hablar" },
          content: PUBLISHABLE_LESSON_CONTENT,
        },
      });
      // Reading again neither repeats the record nor moves its date.
      expect(await completions(w)).toEqual([recorded]);
    });
  });

  it("answers the same way for a lesson that does not exist, that is not theirs, or that is gone", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await w.verb("hablar", { forms: HABLAR_FORMS });
      const lessonId = await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "ar",
      });
      await recordLessonCompletion(tx, { ...w.who, lessonId });
      expect(await replay(w)).not.toBeNull();

      // An address that names nothing, and a tense the language lacks.
      expect(await replay(w, "xx")).toBeNull();
      expect(await replay(w, "ar", "future")).toBeNull();
      // A lesson the learner has not completed.
      await createSharedLesson(tx, {
        languageId: w.languageId,
        groupCode: "er",
      });
      expect(await replay(w, "er")).toBeNull();
      // Another learner never sees it.
      const other = await world(tx);
      expect(await replay(other)).toBeNull();
      // And a lesson an Admin has since withdrawn.
      await tx
        .update(conjugationLessons)
        .set({ status: "archived" })
        .where(eq(conjugationLessons.id, lessonId));
      expect(await replay(w)).toBeNull();
    });
  });
});
