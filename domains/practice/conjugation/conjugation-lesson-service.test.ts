import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DbClient } from "@/db/client";
import {
  EMPTY_CONJUGATION_LESSON_CONTENT,
  formatLessonKey,
  getConjugationConfig,
  type ConjugationLessonAddress,
  type ConjugationLessonContent,
  type ConjugationLessonIdentity,
  type PublishedConjugationForms,
} from "@/domains/curriculum/conjugation";
import type { SrsStage } from "@/domains/srs";
import { logger } from "@/lib/logging/logger";

/**
 * The lesson service's decisions, with the repositories replaced by fixed
 * data. What each query returns is proven against a real database in the
 * integration tests; what is proven here is what the service does with the
 * answers: which lesson it teaches, what it will and will not grade, when it
 * lets a quiz count as finished, and what it re-checks before it writes.
 */

const mocks = vi.hoisted(() => ({
  getPublishedLesson: vi.fn(),
  getPublishedConjugationForms: vi.fn(),
  getVerbCandidate: vi.fn(),
  insertLessonCompletion: vi.fn(),
  listCompletedLessonIdentities: vi.fn(),
  loadConjugationSetupInput: vi.fn(),
  getConjugationFeatureState: vi.fn(),
  withIdempotency: vi.fn(),
}));

vi.mock("@/domains/curriculum/conjugation/lesson-content-repository", () => ({
  getPublishedLesson: mocks.getPublishedLesson,
  getPublishedConjugationForms: mocks.getPublishedConjugationForms,
}));
vi.mock("./conjugation-repository", () => ({
  getVerbCandidate: mocks.getVerbCandidate,
  insertLessonCompletion: mocks.insertLessonCompletion,
  listCompletedLessonIdentities: mocks.listCompletedLessonIdentities,
}));
vi.mock("./conjugation-service", () => ({
  loadConjugationSetupInput: mocks.loadConjugationSetupInput,
  getConjugationFeatureState: mocks.getConjugationFeatureState,
}));
// Idempotency needs a database; its own tests prove the replay. Here it is a
// pass-through that hands the callback a recognisable transaction.
vi.mock("@/domains/idempotency", () => ({
  withIdempotency: mocks.withIdempotency,
}));

import {
  completeConjugationLesson,
  getConjugationLessonReplay,
  startConjugationLessonQuiz,
  startConjugationLessonSession,
  submitConjugationLessonAnswer,
} from "./conjugation-lesson-service";
import { lessonRefKey } from "./conjugation-lesson-plan";
import type { ConjugationLessonState } from "./conjugation-lesson-state";
import {
  signConjugationLessonState,
  verifyConjugationLessonState,
} from "./conjugation-lesson-token";
import type { ConjugationLessonQuizResult } from "./conjugation-lesson-types";
import { buildConjugationSessionHref } from "./conjugation-setup-params";
import type { ConjugationSetupInput } from "./conjugation-setup-view";
import type {
  ConjugationContentEntry,
  ConjugationSetupParams,
  ConjugationUnlockSummary,
  ConjugationVerbCandidate,
} from "./conjugation-types";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const CONFIG = getConjugationConfig("es-MX")!;
const PRESENT = "present_indicative";
/** Chart order — also the order a quiz asks in. */
const SUBJECT_CODES = CONFIG.subjects.map((subject) => subject.code);
const QUESTION_IDS = SUBJECT_CODES.map((code) => `q:${code}`);

const db = { name: "db" } as unknown as DbClient;
const TX = { name: "transaction" } as unknown as DbClient;

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "99999999-9999-4999-8999-999999999999";
const LANGUAGE_ID = "22222222-2222-4222-8222-222222222222";
const KEY = "33333333-3333-4333-8333-333333333333";

const NOW_MS = Date.parse("2026-12-14T12:00:00Z");
const NOW = new Date(NOW_MS);
const TOKEN_LIFETIME_MS = 60 * 60 * 1000;

const scope = { userId: USER_ID, languageId: LANGUAGE_ID };

const PARAMS: ConjugationSetupParams = {
  mode: "new",
  tense: "all",
  type: "all",
  verbIds: [],
};

const UNLOCKED: ConjugationUnlockSummary = {
  qualifyingVerbCount: 7,
  requiredVerbCount: 7,
  isUnlocked: true,
};

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function verb(
  n: number,
  infinitive: string,
  stage: SrsStage | null = "familiar_1",
): ConjugationVerbCandidate {
  return {
    learningItemId: id(n),
    infinitive,
    meaning: `to ${infinitive}`,
    levelNumber: 1,
    highestSrsStageReached: stage,
  };
}

const VERBS = [
  verb(1, "hablar"),
  verb(2, "comer"),
  verb(3, "tener"),
  verb(4, "estar"),
];
/** The verbs the setup page offers. `estar` is only ever reached through a token built for it. */
const POOL_VERBS = VERBS.slice(0, 3);

function content(
  n: number,
  classification: ConjugationContentEntry["classification"] = "regular",
): ConjugationContentEntry {
  return { learningItemId: id(n), tenseCode: PRESENT, classification };
}

const HABLAR: Record<string, string> = {
  yo: "hablo",
  nosotros: "hablamos",
  tu: "hablas",
  ustedes: "hablan",
  el: "habla",
  ellos: "hablan",
};
const COMER: Record<string, string> = {
  yo: "como",
  nosotros: "comemos",
  tu: "comes",
  ustedes: "comen",
  el: "come",
  ellos: "comen",
};
const TENER: Record<string, string> = {
  yo: "tengo",
  nosotros: "tenemos",
  tu: "tienes",
  ustedes: "tienen",
  el: "tiene",
  ellos: "tienen",
};
const ESTAR: Record<string, string> = {
  yo: "estoy",
  nosotros: "estamos",
  tu: "estás",
  ustedes: "están",
  el: "está",
  ellos: "están",
};

function publishedForms(
  n: number,
  classification: "regular" | "irregular",
  spoken: Record<string, string>,
): PublishedConjugationForms {
  return {
    learningItemId: id(n),
    tenseCode: PRESENT,
    classification,
    forms: Object.fromEntries(
      Object.entries(spoken).map(([subject, form]) => [
        subject,
        { form, acceptedVariations: [] as string[] },
      ]),
    ),
  };
}

function defaultForms(): Record<string, PublishedConjugationForms> {
  return {
    [id(1)]: publishedForms(1, "regular", HABLAR),
    [id(2)]: publishedForms(2, "regular", COMER),
    [id(3)]: publishedForms(3, "irregular", TENER),
    [id(4)]: publishedForms(4, "irregular", ESTAR),
  };
}

const CONTENT: ConjugationLessonContent = {
  ...EMPTY_CONJUGATION_LESSON_CONTENT,
  tenseUsage: "For what is true now.",
  explanation: "Drop the ending and add the one for the subject.",
};

function identityFor(
  address: ConjugationLessonAddress,
): ConjugationLessonIdentity {
  return address.kind === "shared"
    ? {
        lessonId: `lesson-${address.groupCode}`,
        kind: "shared",
        tenseCode: PRESENT,
        groupCode: address.groupCode,
        learningItemId: null,
      }
    : {
        lessonId: `lesson-${address.learningItemId}`,
        kind: "irregular",
        tenseCode: PRESENT,
        groupCode: null,
        learningItemId: address.learningItemId,
      };
}

const AR: ConjugationLessonAddress = { kind: "shared", groupCode: "ar" };
const ER: ConjugationLessonAddress = { kind: "shared", groupCode: "er" };
const TENER_LESSON: ConjugationLessonAddress = {
  kind: "irregular",
  learningItemId: id(3),
};

const POOL_LESSONS = [AR, ER, TENER_LESSON].map(identityFor);

function setupInput(
  overrides: Partial<ConjugationSetupInput> = {},
): ConjugationSetupInput {
  return {
    config: CONFIG,
    unlock: UNLOCKED,
    verbs: POOL_VERBS,
    isVerbListTruncated: false,
    content: [content(1), content(2), content(3, "irregular")],
    progress: [],
    lessons: { published: POOL_LESSONS, completed: [] },
    params: PARAMS,
    now: NOW,
    ...overrides,
  };
}

const ready = (input: ConjugationSetupInput) => ({
  status: "ready" as const,
  input,
});

/** What the learner's records say once the `ar` lesson has been recorded. */
const AFTER_AR = () =>
  setupInput({
    lessons: { published: POOL_LESSONS, completed: [identityFor(AR)] },
  });

function studyState(
  overrides: Partial<ConjugationLessonState> = {},
): ConjugationLessonState {
  return {
    purpose: "conjugation-lesson",
    sessionId: "session-1",
    userId: USER_ID,
    languageId: LANGUAGE_ID,
    languageCode: "es-MX",
    params: PARAMS,
    lesson: {
      kind: "shared",
      tenseCode: PRESENT,
      groupCode: "ar",
      teachingVerb: {
        learningItemId: id(1),
        infinitive: "hablar",
        meaning: "to hablar",
      },
    },
    phase: "study",
    issuedAt: NOW_MS,
    expiresAt: NOW_MS + TOKEN_LIFETIME_MS,
    ...overrides,
  };
}

const IRREGULAR = (n: number, infinitive: string) =>
  ({
    kind: "irregular",
    tenseCode: PRESENT,
    groupCode: null,
    teachingVerb: {
      learningItemId: id(n),
      infinitive,
      meaning: `to ${infinitive}`,
    },
  }) as const;

/** A quiz the learner has answered in full. */
function finishedState(
  overrides: Partial<ConjugationLessonState> = {},
): ConjugationLessonState {
  return studyState({
    phase: "complete",
    quiz: {
      questions: SUBJECT_CODES.map((code) => ({
        id: `q:${code}`,
        subjectCode: code,
      })),
      satisfiedQuestionIds: [...QUESTION_IDS],
      queue: [],
      attempts: SUBJECT_CODES.length,
      correctAttempts: SUBJECT_CODES.length,
    },
    ...overrides,
  });
}

/* -------------------------------------------------------------------------- */
/* Doubles                                                                    */
/* -------------------------------------------------------------------------- */

let forms: Record<string, PublishedConjugationForms>;
/** Lesson keys (as the URL spells them) that are not published at the moment. */
let unpublished: Set<string>;

beforeEach(() => {
  vi.resetAllMocks();
  // Keep the output readable; the one log line that matters is asserted below.
  for (const level of ["debug", "info", "warn", "error"] as const) {
    vi.spyOn(logger, level).mockImplementation(() => undefined);
  }

  forms = defaultForms();
  unpublished = new Set();

  mocks.getPublishedLesson.mockImplementation(
    async (_client: DbClient, input: { address: ConjugationLessonAddress }) =>
      unpublished.has(formatLessonKey(input.address))
        ? null
        : { ...identityFor(input.address), content: CONTENT },
  );
  mocks.getPublishedConjugationForms.mockImplementation(
    async (_client: DbClient, input: { learningItemId: string }) =>
      forms[input.learningItemId] ?? null,
  );
  mocks.getVerbCandidate.mockImplementation(
    async (_client: DbClient, _scope: unknown, learningItemId: string) =>
      VERBS.find((candidate) => candidate.learningItemId === learningItemId) ??
      null,
  );
  mocks.insertLessonCompletion.mockResolvedValue(true);
  mocks.listCompletedLessonIdentities.mockResolvedValue([identityFor(AR)]);
  // Inside the transaction the learner's records include the lesson just
  // recorded; outside, they do not.
  mocks.loadConjugationSetupInput.mockImplementation(async (client: DbClient) =>
    ready(client === TX ? AFTER_AR() : setupInput()),
  );
  mocks.getConjugationFeatureState.mockResolvedValue({
    config: CONFIG,
    unlock: UNLOCKED,
  });
  mocks.withIdempotency.mockImplementation(
    async (
      _client: DbClient,
      _input: unknown,
      run: (tx: DbClient) => Promise<unknown>,
    ) => run(TX),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function startSession(
  overrides: Partial<Parameters<typeof startConjugationLessonSession>[1]> = {},
) {
  return startConjugationLessonSession(db, {
    ...scope,
    includeNsfw: true,
    params: PARAMS,
    nowMs: NOW_MS,
    ...overrides,
  });
}

/** The token of the lesson a session begins with. */
async function begin(): Promise<string> {
  const result = await startSession();
  if (result.kind !== "session") throw new Error(`expected a session`);
  return result.token;
}

function startQuiz(
  token: string,
  overrides: { now?: number; userId?: string } = {},
) {
  return startConjugationLessonQuiz(db, {
    token,
    userId: overrides.userId ?? USER_ID,
    languageId: LANGUAGE_ID,
    now: overrides.now ?? NOW_MS,
  });
}

/** Answers whichever question the previous result is asking. */
function answerCurrent(
  previous: ConjugationLessonQuizResult,
  answer: string,
  overrides: { questionId?: string; now?: number; userId?: string } = {},
) {
  return submitConjugationLessonAnswer(db, {
    token: previous.token,
    userId: overrides.userId ?? USER_ID,
    languageId: LANGUAGE_ID,
    now: overrides.now ?? NOW_MS,
    questionId: overrides.questionId ?? previous.currentQuestion!.questionId,
    answer,
  });
}

/** Plays a quiz on `hablar` to its end, missing the first `misses` questions once each. */
async function quizToTheEnd(misses = 0): Promise<ConjugationLessonQuizResult> {
  let result = await startQuiz(await begin());
  let toMiss = misses;
  while (result.phase === "quiz") {
    const miss = toMiss > 0;
    if (miss) toMiss -= 1;
    result = await answerCurrent(
      result,
      miss ? "nope" : HABLAR[result.currentQuestion!.subjectCode]!,
    );
  }
  return result;
}

function verifyState(token: string) {
  return verifyConjugationLessonState({
    token,
    userId: USER_ID,
    languageId: LANGUAGE_ID,
    now: NOW_MS,
  });
}

function complete(
  token: string,
  overrides: { now?: Date; userId?: string; idempotencyKey?: string } = {},
) {
  return completeConjugationLesson(db, {
    token,
    userId: overrides.userId ?? USER_ID,
    languageId: LANGUAGE_ID,
    includeNsfw: true,
    idempotencyKey: overrides.idempotencyKey ?? KEY,
    now: overrides.now ?? NOW,
  });
}

/** The signed payload, readable — for proving what a token does not carry. */
function payloadOf(token: string): string {
  return Buffer.from(token.split(".")[0]!, "base64url").toString("utf8");
}

function expectNoAnswerIn(token: string, spoken: Record<string, string>) {
  const payload = payloadOf(token);
  for (const form of Object.values(spoken)) {
    expect(payload).not.toContain(`"${form}"`);
  }
}

/* -------------------------------------------------------------------------- */
/* Start                                                                      */
/* -------------------------------------------------------------------------- */

describe("startConjugationLessonSession", () => {
  it.each(["locked", "unsupported_language"] as const)(
    "is unavailable, saying why, when the setup is %s — and reads no lesson",
    async (status) => {
      mocks.loadConjugationSetupInput.mockResolvedValue(
        status === "locked"
          ? { status, unlock: { ...UNLOCKED, isUnlocked: false } }
          : { status },
      );

      await expect(startSession()).resolves.toEqual({
        kind: "unavailable",
        reason: status,
      });
      expect(mocks.getPublishedLesson).not.toHaveBeenCalled();
      expect(mocks.getPublishedConjugationForms).not.toHaveBeenCalled();
    },
  );

  it("builds the lesson from the learner's own records and the chosen filters, never from the request", async () => {
    await startSession({ includeNsfw: false });

    expect(mocks.loadConjugationSetupInput).toHaveBeenCalledWith(db, {
      userId: USER_ID,
      languageId: LANGUAGE_ID,
      includeNsfw: false,
      params: PARAMS,
    });
  });

  it("teaches the first lesson still ahead, with the earliest verb that needs it", async () => {
    const result = await startSession({ sessionId: "fixed-session" });

    expect(result).toMatchObject({
      kind: "session",
      sessionId: "fixed-session",
      languageCode: "es-MX",
      characterHelpers: ["á", "é", "í", "ó", "ú", "ü", "ñ"],
      study: {
        kind: "shared",
        title: "Regular -AR verbs · Present indicative",
        verb: { infinitive: "hablar", meaning: "to hablar" },
        content: CONTENT,
      },
    });
    if (result.kind !== "session") return;
    expect(result.study.chart?.map((row) => row.form)).toEqual(
      SUBJECT_CODES.map((code) => HABLAR[code]),
    );
  });

  it("signs a token for exactly that lesson, good for an hour, holding no answer", async () => {
    const result = await startSession({ sessionId: "fixed-session" });
    if (result.kind !== "session") throw new Error("expected a session");

    const state = await verifyState(result.token);
    expect(state).toEqual({
      purpose: "conjugation-lesson",
      sessionId: "fixed-session",
      userId: USER_ID,
      languageId: LANGUAGE_ID,
      languageCode: "es-MX",
      params: PARAMS,
      lesson: {
        kind: "shared",
        tenseCode: PRESENT,
        groupCode: "ar",
        teachingVerb: {
          learningItemId: id(1),
          infinitive: "hablar",
          meaning: "to hablar",
        },
      },
      phase: "study",
      issuedAt: NOW_MS,
      expiresAt: NOW_MS + TOKEN_LIFETIME_MS,
    });
    expectNoAnswerIn(result.token, HABLAR);
  });

  it("reads the teaching verb's forms for every subject of the chart, and nothing else", async () => {
    await startSession();

    expect(mocks.getPublishedConjugationForms).toHaveBeenCalledWith(db, {
      languageId: LANGUAGE_ID,
      learningItemId: id(1),
      tenseCode: PRESENT,
      requiredSubjectCodes: SUBJECT_CODES,
    });
  });

  it("passes over a lesson that has just been withdrawn and teaches the next", async () => {
    unpublished.add("ar");

    const result = await startSession();

    expect(result).toMatchObject({
      kind: "session",
      study: {
        title: "Regular -ER verbs · Present indicative",
        verb: { infinitive: "comer" },
      },
    });
  });

  it("passes over a lesson whose teaching verb no longer has a complete published conjugation", async () => {
    delete forms[id(1)];

    const result = await startSession();

    expect(result).toMatchObject({
      kind: "session",
      study: { title: "Regular -ER verbs · Present indicative" },
    });
  });

  it("teaches a verb's own lesson with that verb", async () => {
    mocks.loadConjugationSetupInput.mockResolvedValue(
      ready(
        setupInput({
          verbs: [VERBS[2]!],
          content: [content(3, "irregular")],
        }),
      ),
    );

    const result = await startSession();

    expect(result).toMatchObject({
      kind: "session",
      study: {
        kind: "irregular",
        title: "tener (irregular) · Present indicative",
        verb: { infinitive: "tener" },
      },
    });
    if (result.kind !== "session") return;
    expect((await verifyState(result.token)).lesson).toEqual({
      kind: "irregular",
      tenseCode: PRESENT,
      groupCode: null,
      teachingVerb: {
        learningItemId: id(3),
        infinitive: "tener",
        meaning: "to tener",
      },
    });
  });

  it("is empty when every lesson is done", async () => {
    mocks.loadConjugationSetupInput.mockResolvedValue(
      ready(
        setupInput({
          lessons: { published: POOL_LESSONS, completed: POOL_LESSONS },
        }),
      ),
    );

    await expect(startSession()).resolves.toEqual({ kind: "empty" });
    expect(mocks.getPublishedLesson).not.toHaveBeenCalled();
  });

  it("is empty, not an error, when every lesson ahead has just become untaughtable", async () => {
    unpublished.add("ar");
    unpublished.add("er");
    unpublished.add(id(3));

    await expect(startSession()).resolves.toEqual({ kind: "empty" });
  });
});

/* -------------------------------------------------------------------------- */
/* Quiz                                                                       */
/* -------------------------------------------------------------------------- */

describe("startConjugationLessonQuiz", () => {
  it("asks for the teaching verb's form for each subject, in chart order, starting with the first", async () => {
    const result = await startQuiz(await begin());

    const first = CONFIG.subjects[0]!;
    expect(result).toMatchObject({
      phase: "quiz",
      currentQuestion: {
        questionId: QUESTION_IDS[0],
        subjectCode: first.code,
        subjectLabel: first.label,
        infinitive: "hablar",
        meaning: "to hablar",
        tenseLabel: "Present indicative",
      },
      quizStats: {
        requiredCount: SUBJECT_CODES.length,
        satisfiedCount: 0,
        attempts: 0,
        correctAttempts: 0,
      },
      characterHelpers: ["á", "é", "í", "ó", "ú", "ü", "ñ"],
    });
    expect(result.feedback).toBeUndefined();

    const state = await verifyState(result.token);
    expect(state.phase).toBe("quiz");
    expect(state.quiz).toEqual({
      questions: SUBJECT_CODES.map((code) => ({
        id: `q:${code}`,
        subjectCode: code,
      })),
      satisfiedQuestionIds: [],
      queue: QUESTION_IDS,
      attempts: 0,
      correctAttempts: 0,
    });
  });

  it("puts no answer in the token it hands back", async () => {
    const result = await startQuiz(await begin());

    expectNoAnswerIn(result.token, HABLAR);
  });

  it("asks nothing it holds no published answer for", async () => {
    delete forms[id(1)]!.forms.ellos;

    const result = await startQuiz(await begin());

    expect(result.quizStats.requiredCount).toBe(SUBJECT_CODES.length - 1);
    expect((await verifyState(result.token)).quiz?.queue).not.toContain(
      "q:ellos",
    );
  });

  it("refuses when the verb's forms were withdrawn after the study screen opened", async () => {
    const token = await begin();
    delete forms[id(1)];

    await expect(startQuiz(token)).rejects.toMatchObject({
      code: "CURRICULUM_VALIDATION_FAILED",
    });
  });

  it("refuses a quiz that is already under way", async () => {
    const quiz = await startQuiz(await begin());

    await expect(startQuiz(quiz.token)).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
    });
  });

  it("refuses another learner's token, an expired one and a made-up one", async () => {
    const token = await begin();

    await expect(
      startQuiz(token, { userId: OTHER_USER_ID }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    await expect(
      startQuiz(token, { now: NOW_MS + TOKEN_LIFETIME_MS }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_EXPIRED" });
    await expect(startQuiz("not-a-token")).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
    });
  });
});

describe("submitConjugationLessonAnswer", () => {
  it("counts a right answer and moves to the next question", async () => {
    const quiz = await startQuiz(await begin());

    const result = await answerCurrent(quiz, "hablo");

    expect(result).toMatchObject({
      phase: "quiz",
      feedback: { kind: "correct" },
      currentQuestion: { questionId: QUESTION_IDS[1] },
      quizStats: {
        requiredCount: SUBJECT_CODES.length,
        satisfiedCount: 1,
        attempts: 1,
        correctAttempts: 1,
      },
    });
    expect(
      (await verifyState(result.token)).quiz?.satisfiedQuestionIds,
    ).toEqual([QUESTION_IDS[0]]);
  });

  it("reads the published form again for every answer, so what is graded is what is published now", async () => {
    const quiz = await startQuiz(await begin());
    forms[id(1)]!.forms[SUBJECT_CODES[0]!] = {
      form: "hablé",
      acceptedVariations: [],
    };

    const result = await answerCurrent(quiz, "hablé");

    expect(result.feedback).toEqual({ kind: "correct" });
  });

  it("ignores case and the space around an answer", async () => {
    const quiz = await startQuiz(await begin());

    const result = await answerCurrent(quiz, "  HABLO ");

    expect(result.feedback).toEqual({ kind: "correct" });
  });

  it("accepts a published variation as well as the form", async () => {
    forms[id(1)]!.forms.tu = { form: "hablas", acceptedVariations: ["hablás"] };
    let result = await startQuiz(await begin());
    result = await answerCurrent(result, "hablo"); // yo
    result = await answerCurrent(result, "hablamos"); // nosotros

    const viaVariation = await answerCurrent(result, "hablás"); // tú

    expect(viaVariation.feedback).toEqual({ kind: "correct" });
  });

  it("tells the learner what was expected only after a wrong answer, and puts the question back later", async () => {
    const quiz = await startQuiz(await begin());

    const result = await answerCurrent(quiz, "hablos");

    expect(result).toMatchObject({
      phase: "quiz",
      feedback: {
        kind: "incorrect",
        userAnswer: "hablos",
        expectedAnswer: "hablo",
      },
      quizStats: {
        satisfiedCount: 0,
        attempts: 1,
        correctAttempts: 0,
      },
      // The next question is a different one: no immediate repeat while
      // others are waiting.
      currentQuestion: { questionId: QUESTION_IDS[1] },
    });
    // At least three other questions first (spec 07 §33), then the missed one.
    expect((await verifyState(result.token)).quiz?.queue).toEqual([
      QUESTION_IDS[1],
      QUESTION_IDS[2],
      QUESTION_IDS[3],
      QUESTION_IDS[0],
      QUESTION_IDS[4],
      QUESTION_IDS[5],
    ]);
  });

  it("does not forgive a one-letter slip, even in a long word", async () => {
    let result = await startQuiz(await begin());
    result = await answerCurrent(result, "hablo"); // yo

    const slip = await answerCurrent(result, "hablamo"); // nosotros, a letter short

    expect(slip.feedback).toMatchObject({
      kind: "incorrect",
      expectedAnswer: "hablamos",
    });
  });

  it("treats a missing accent as a wrong answer", async () => {
    let result = await startQuiz(
      await signConjugationLessonState(
        studyState({ lesson: IRREGULAR(4, "estar") }),
      ),
    );
    result = await answerCurrent(result, "estoy"); // yo
    result = await answerCurrent(result, "estamos"); // nosotros

    const missed = await answerCurrent(result, "estas"); // tú, without the accent

    expect(missed.feedback).toEqual({
      kind: "incorrect",
      userAnswer: "estas",
      expectedAnswer: "estás",
    });
    expect(missed.quizStats).toMatchObject({
      satisfiedCount: 2,
      attempts: 3,
      correctAttempts: 2,
    });
  });

  it("takes an answer with the accent, whichever way the accent was typed", async () => {
    let result = await startQuiz(
      await signConjugationLessonState(
        studyState({ lesson: IRREGULAR(4, "estar") }),
      ),
    );
    result = await answerCurrent(result, "estoy");
    result = await answerCurrent(result, "estamos");

    const composed = await answerCurrent(result, "estás");

    expect(composed.feedback).toEqual({ kind: "correct" });
  });

  it("makes an empty answer no attempt: nothing changes, nothing is read, the token stays", async () => {
    const quiz = await startQuiz(await begin());
    mocks.getPublishedConjugationForms.mockClear();

    const result = await answerCurrent(quiz, "   ");

    expect(result).toEqual({
      token: quiz.token,
      phase: "quiz",
      currentQuestion: quiz.currentQuestion,
      quizStats: quiz.quizStats,
      feedback: { kind: "empty" },
      characterHelpers: quiz.characterHelpers,
    });
    expect(mocks.getPublishedConjugationForms).not.toHaveBeenCalled();
  });

  it("refuses an answer to a question other than the one being asked", async () => {
    const quiz = await startQuiz(await begin());

    await expect(
      answerCurrent(quiz, "hablas", { questionId: QUESTION_IDS[2] }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    await expect(
      answerCurrent(quiz, "hablo", { questionId: "q:made-up" }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
  });

  it("refuses an answer before the quiz has started", async () => {
    const token = await begin();

    await expect(
      submitConjugationLessonAnswer(db, {
        token,
        ...scope,
        now: NOW_MS,
        questionId: QUESTION_IDS[0]!,
        answer: "hablo",
      }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
  });

  it("refuses another learner's token and an expired one", async () => {
    const quiz = await startQuiz(await begin());

    await expect(
      answerCurrent(quiz, "hablo", { userId: OTHER_USER_ID }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    await expect(
      answerCurrent(quiz, "hablo", { now: NOW_MS + TOKEN_LIFETIME_MS }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_EXPIRED" });
  });

  it("refuses to grade when the forms were withdrawn mid-quiz", async () => {
    const quiz = await startQuiz(await begin());
    delete forms[id(1)];

    await expect(answerCurrent(quiz, "hablo")).rejects.toMatchObject({
      code: "CURRICULUM_VALIDATION_FAILED",
    });
  });

  it("asks a missed question again at once when it is the only one left", async () => {
    let result = await startQuiz(await begin());
    for (const code of SUBJECT_CODES.slice(0, -1)) {
      result = await answerCurrent(result, HABLAR[code]!);
    }

    const missed = await answerCurrent(result, "nope");

    expect(missed.phase).toBe("quiz");
    expect(missed.currentQuestion?.questionId).toBe(QUESTION_IDS.at(-1));
    expect(missed.quizStats.satisfiedCount).toBe(SUBJECT_CODES.length - 1);
  });

  it("finishes only when every question has been answered right", async () => {
    let result = await startQuiz(await begin());
    for (const code of SUBJECT_CODES) {
      expect(result.phase).toBe("quiz");
      result = await answerCurrent(result, HABLAR[code]!);
    }

    expect(result).toMatchObject({
      phase: "complete",
      feedback: { kind: "correct" },
      quizStats: {
        requiredCount: SUBJECT_CODES.length,
        satisfiedCount: SUBJECT_CODES.length,
        attempts: SUBJECT_CODES.length,
        correctAttempts: SUBJECT_CODES.length,
      },
    });
    expect(result.currentQuestion).toBeUndefined();
    expect(await verifyState(result.token)).toMatchObject({
      phase: "complete",
      quiz: { queue: [] },
    });
  });

  it("keeps asking a missed question until it is right", async () => {
    const result = await quizToTheEnd(2);

    expect(result.phase).toBe("complete");
    expect(result.quizStats).toMatchObject({
      satisfiedCount: SUBJECT_CODES.length,
      attempts: SUBJECT_CODES.length + 2,
      correctAttempts: SUBJECT_CODES.length,
    });
  });

  it("refuses an answer once the quiz is over", async () => {
    const finished = await quizToTheEnd();

    await expect(
      submitConjugationLessonAnswer(db, {
        token: finished.token,
        ...scope,
        now: NOW_MS,
        questionId: QUESTION_IDS[0]!,
        answer: "hablo",
      }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
  });
});

/* -------------------------------------------------------------------------- */
/* Completion                                                                 */
/* -------------------------------------------------------------------------- */

describe("completeConjugationLesson", () => {
  it("records the lesson once the quiz is done, and says what comes next", async () => {
    const finished = await quizToTheEnd();

    const result = await complete(finished.token);

    expect(result).toEqual({
      title: "Regular -AR verbs · Present indicative",
      accuracy: 100,
      alreadyCompleted: false,
      // `er` and the verb with its own lesson are still ahead.
      remainingLessonCount: 2,
      nextStep: "lesson",
      nextHref: buildConjugationSessionHref(PARAMS),
    });
    expect(mocks.insertLessonCompletion).toHaveBeenCalledTimes(1);
    expect(mocks.insertLessonCompletion).toHaveBeenCalledWith(TX, {
      userId: USER_ID,
      languageId: LANGUAGE_ID,
      lessonId: "lesson-ar",
      completedAt: NOW,
    });
  });

  it("runs under the learner's idempotency key, keyed by the lesson it records", async () => {
    await complete((await quizToTheEnd()).token);

    expect(mocks.withIdempotency).toHaveBeenCalledWith(
      db,
      {
        userId: USER_ID,
        operation: "conjugation_lesson.complete",
        key: KEY,
        payload: {
          languageId: LANGUAGE_ID,
          lesson: lessonRefKey({ address: AR, tenseCode: PRESENT }),
        },
      },
      expect.any(Function),
    );
  });

  it("checks everything again, and counts what is left, inside the transaction", async () => {
    await complete((await quizToTheEnd()).token);

    expect(mocks.getPublishedLesson).toHaveBeenCalledWith(TX, {
      languageId: LANGUAGE_ID,
      tenseCode: PRESENT,
      address: AR,
    });
    expect(mocks.getVerbCandidate).toHaveBeenCalledWith(
      TX,
      {
        userId: USER_ID,
        languageId: LANGUAGE_ID,
        verbPartOfSpeech: CONFIG.verbPartOfSpeech,
        includeNsfw: true,
      },
      id(1),
    );
    expect(mocks.getPublishedConjugationForms).toHaveBeenCalledWith(TX, {
      languageId: LANGUAGE_ID,
      learningItemId: id(1),
      tenseCode: PRESENT,
      requiredSubjectCodes: SUBJECT_CODES,
    });
    expect(mocks.loadConjugationSetupInput).toHaveBeenCalledWith(TX, {
      userId: USER_ID,
      languageId: LANGUAGE_ID,
      includeNsfw: true,
      params: PARAMS,
      now: NOW,
    });
  });

  it("reports accuracy as the share of answers right first time", async () => {
    // Six questions and one miss: seven attempts, six of them right.
    const result = await complete((await quizToTheEnd(1)).token);

    expect(result.accuracy).toBe(86);
  });

  it("goes on to the session's exercises when no lesson is left", async () => {
    mocks.loadConjugationSetupInput.mockImplementation(
      async (client: DbClient) =>
        ready(
          client === TX
            ? setupInput({
                lessons: { published: POOL_LESSONS, completed: POOL_LESSONS },
              })
            : setupInput(),
        ),
    );

    const result = await complete((await quizToTheEnd()).token);

    // Each new verb's first chart comes straight after its lesson.
    expect(result).toMatchObject({
      remainingLessonCount: 0,
      nextStep: "exercises",
      nextHref: buildConjugationSessionHref(PARAMS),
    });
  });

  it("offers no next session when neither a lesson nor an exercise is left", async () => {
    mocks.loadConjugationSetupInput.mockImplementation(
      async (client: DbClient) =>
        ready(
          client === TX
            ? setupInput({
                verbs: [],
                content: [],
                lessons: { published: POOL_LESSONS, completed: POOL_LESSONS },
              })
            : setupInput(),
        ),
    );

    const result = await complete((await quizToTheEnd()).token);

    expect(result).toMatchObject({
      remainingLessonCount: 0,
      nextStep: null,
      nextHref: null,
    });
  });

  it("offers no next session when Grammar Practice is no longer open to the learner", async () => {
    mocks.loadConjugationSetupInput.mockImplementation(
      async (client: DbClient) =>
        client === TX
          ? { status: "locked", unlock: { ...UNLOCKED, isUnlocked: false } }
          : ready(setupInput()),
    );

    const result = await complete((await quizToTheEnd()).token);

    expect(result).toMatchObject({
      remainingLessonCount: 0,
      nextStep: null,
      nextHref: null,
    });
  });

  it("says so, and keeps the first date, when the lesson was already on record", async () => {
    mocks.insertLessonCompletion.mockResolvedValue(false);

    const result = await complete((await quizToTheEnd()).token);

    expect(result.alreadyCompleted).toBe(true);
    expect(result.title).toBe("Regular -AR verbs · Present indicative");
  });

  it("completes a verb's own lesson", async () => {
    const token = await signConjugationLessonState(
      finishedState({ lesson: IRREGULAR(3, "tener") }),
    );

    const result = await complete(token);

    expect(result.title).toBe("tener (irregular) · Present indicative");
    expect(mocks.insertLessonCompletion).toHaveBeenCalledWith(
      TX,
      expect.objectContaining({ lessonId: `lesson-${id(3)}` }),
    );
  });

  it("logs the safe facts of the completion and nothing the learner typed or read", async () => {
    await complete((await quizToTheEnd()).token);

    const logged = vi
      .mocked(logger.info)
      .mock.calls.map(([fields]) => fields)
      .find((fields) => fields.event === "conjugation_lesson.completed");
    expect(logged).toEqual({
      event: "conjugation_lesson.completed",
      userId: USER_ID,
      languageId: LANGUAGE_ID,
      lessonKind: "shared",
      tenseCode: PRESENT,
      accuracy: 100,
      alreadyCompleted: false,
    });
  });

  describe("refuses to record a lesson whose quiz is not finished", () => {
    it.each([
      ["reading", () => signConjugationLessonState(studyState())],
      [
        "partway through the quiz",
        async () => (await startQuiz(await begin())).token,
      ],
      [
        "marked complete with a question still waiting",
        () =>
          signConjugationLessonState(
            finishedState({
              quiz: {
                questions: [{ id: "q:yo", subjectCode: "yo" }],
                satisfiedQuestionIds: [],
                queue: ["q:yo"],
                attempts: 1,
                correctAttempts: 0,
              },
            }),
          ),
      ],
      [
        "marked complete with no quiz at all",
        () => signConjugationLessonState(studyState({ phase: "complete" })),
      ],
    ])("a lesson still %s", async (_label, makeToken) => {
      await expect(complete(await makeToken())).rejects.toMatchObject({
        code: "LESSON_QUIZ_NOT_READY",
      });
      expect(mocks.withIdempotency).not.toHaveBeenCalled();
      expect(mocks.insertLessonCompletion).not.toHaveBeenCalled();
    });
  });

  describe("refuses, writing nothing, when what was taught has changed since", () => {
    async function finishedToken() {
      return signConjugationLessonState(finishedState());
    }

    it("the lesson is no longer published", async () => {
      unpublished.add("ar");

      await expect(complete(await finishedToken())).rejects.toMatchObject({
        code: "CURRICULUM_VALIDATION_FAILED",
      });
      expect(mocks.insertLessonCompletion).not.toHaveBeenCalled();
    });

    it("the teaching verb is no longer one this learner can see", async () => {
      mocks.getVerbCandidate.mockResolvedValue(null);

      await expect(complete(await finishedToken())).rejects.toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
      expect(mocks.insertLessonCompletion).not.toHaveBeenCalled();
    });

    it("the teaching verb no longer qualifies for Grammar Practice", async () => {
      mocks.getVerbCandidate.mockResolvedValue(verb(1, "hablar", "beginner_1"));

      await expect(complete(await finishedToken())).rejects.toMatchObject({
        code: "LESSON_ITEM_NOT_ELIGIBLE",
      });
      expect(mocks.insertLessonCompletion).not.toHaveBeenCalled();
    });

    it("the teaching verb's conjugation is no longer complete and published", async () => {
      delete forms[id(1)];

      await expect(complete(await finishedToken())).rejects.toMatchObject({
        code: "CURRICULUM_VALIDATION_FAILED",
      });
      expect(mocks.insertLessonCompletion).not.toHaveBeenCalled();
    });

    it("the teaching verb was reclassified irregular, so it no longer shows the regular pattern", async () => {
      forms[id(1)] = publishedForms(1, "irregular", HABLAR);

      await expect(complete(await finishedToken())).rejects.toMatchObject({
        code: "CURRICULUM_VALIDATION_FAILED",
      });
      expect(mocks.insertLessonCompletion).not.toHaveBeenCalled();
    });

    it("a verb's own lesson now belongs to a regular verb", async () => {
      forms[id(3)] = publishedForms(3, "regular", TENER);
      const token = await signConjugationLessonState(
        finishedState({ lesson: IRREGULAR(3, "tener") }),
      );

      await expect(complete(token)).rejects.toMatchObject({
        code: "CURRICULUM_VALIDATION_FAILED",
      });
      expect(mocks.insertLessonCompletion).not.toHaveBeenCalled();
    });
  });

  it("refuses another learner's token and an expired one before touching the database", async () => {
    const token = await signConjugationLessonState(finishedState());

    await expect(
      complete(token, { userId: OTHER_USER_ID }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    await expect(
      complete(token, { now: new Date(NOW_MS + TOKEN_LIFETIME_MS) }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_EXPIRED" });
    expect(mocks.withIdempotency).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* Replay                                                                     */
/* -------------------------------------------------------------------------- */

describe("getConjugationLessonReplay", () => {
  function replay(lessonKey: string, tenseCode = PRESENT) {
    return getConjugationLessonReplay(db, {
      ...scope,
      includeNsfw: true,
      lessonKey,
      tenseCode,
    });
  }

  it("shows a completed lesson with its worked example, and says which language to speak it in", async () => {
    const result = await replay("ar");

    expect(result).toMatchObject({
      languageCode: "es-MX",
      study: {
        kind: "shared",
        title: "Regular -AR verbs · Present indicative",
        verb: { infinitive: "hablar" },
        content: CONTENT,
      },
    });
    expect(result?.study.chart?.map((row) => row.form)).toEqual(
      SUBJECT_CODES.map((code) => HABLAR[code]),
    );
  });

  it("picks the worked example from the whole tense, not from the learner's current filters", async () => {
    await replay("ar");

    expect(mocks.loadConjugationSetupInput).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        params: { mode: "new", tense: PRESENT, type: "all", verbIds: [] },
      }),
    );
  });

  it("shows a verb's own lesson, addressed by the verb", async () => {
    mocks.listCompletedLessonIdentities.mockResolvedValue([
      identityFor(TENER_LESSON),
    ]);

    const result = await replay(id(3));

    expect(result?.study).toMatchObject({
      kind: "irregular",
      title: "tener (irregular) · Present indicative",
    });
  });

  it("still reads a completed lesson when its example verb has been withdrawn, just without the chart", async () => {
    delete forms[id(1)];

    const result = await replay("ar");

    expect(result?.study).toMatchObject({
      title: "Regular -AR verbs · Present indicative",
      verb: null,
      chart: null,
      content: CONTENT,
    });
  });

  it("cannot title a verb's own lesson without its verb, so shows nothing", async () => {
    mocks.listCompletedLessonIdentities.mockResolvedValue([
      identityFor(TENER_LESSON),
    ]);
    mocks.loadConjugationSetupInput.mockResolvedValue(
      ready(setupInput({ verbs: [], content: [] })),
    );

    await expect(replay(id(3))).resolves.toBeNull();
  });

  describe("answers every kind of 'no' the same, and reads no further than it must", () => {
    it("a learner who has not unlocked Grammar Practice", async () => {
      mocks.getConjugationFeatureState.mockResolvedValue({
        config: CONFIG,
        unlock: { ...UNLOCKED, isUnlocked: false },
      });

      await expect(replay("ar")).resolves.toBeNull();
      expect(mocks.listCompletedLessonIdentities).not.toHaveBeenCalled();
    });

    it("a language without a conjugation chart", async () => {
      mocks.getConjugationFeatureState.mockResolvedValue(null);

      await expect(replay("ar")).resolves.toBeNull();
      expect(mocks.listCompletedLessonIdentities).not.toHaveBeenCalled();
    });

    it.each([
      ["a group the language does not have", "xx", PRESENT],
      ["something that is not a lesson at all", "../etc", PRESENT],
      ["a tense the language does not have", "ar", "preterite"],
    ])("%s", async (_label, key, tense) => {
      await expect(replay(key, tense)).resolves.toBeNull();
      expect(mocks.listCompletedLessonIdentities).not.toHaveBeenCalled();
    });

    it("a lesson the learner has not completed", async () => {
      await expect(replay("er")).resolves.toBeNull();
      expect(mocks.getPublishedLesson).not.toHaveBeenCalled();
    });

    it("a completed lesson that is no longer published", async () => {
      unpublished.add("ar");

      await expect(replay("ar")).resolves.toBeNull();
    });
  });
});
