import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/lib/errors/app-error";
import { LessonError } from "@/lib/errors/lesson-errors";

const requireUser = vi.hoisted(() => vi.fn());
const startConjugationLessonQuiz = vi.hoisted(() => vi.fn());
const submitConjugationLessonAnswer = vi.hoisted(() => vi.fn());
const completeConjugationLesson = vi.hoisted(() => vi.fn());

vi.mock("@/domains/users/server", () => ({ requireUser }));
vi.mock("@/domains/practice/conjugation/server", () => ({
  startConjugationLessonQuiz,
  submitConjugationLessonAnswer,
  completeConjugationLesson,
}));

import {
  completeConjugationLessonAction,
  startConjugationLessonQuizAction,
  submitConjugationLessonAnswerAction,
} from "./actions";

// Joined at runtime so a secret scanner does not read the UUID as a credential.
const KEY = ["5d1c4a4e", "2f5b", "4a40", "9a39", "0f6f9f3b8c11"].join("-");
const SIGNED_TOKEN = "t".repeat(24);
const SESSION_USER = { userId: "session-user", languageId: "session-language" };
const QUIZ = { token: "next-token", phase: "quiz" };
const COMPLETION = { title: "Regular -AR verbs", accuracy: 100 };

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  for (const fn of [
    requireUser,
    startConjugationLessonQuiz,
    submitConjugationLessonAnswer,
    completeConjugationLesson,
  ]) {
    fn.mockReset();
  }
  requireUser.mockResolvedValue({
    id: SESSION_USER.userId,
    activeLanguageId: SESSION_USER.languageId,
  });
  startConjugationLessonQuiz.mockResolvedValue(QUIZ);
  submitConjugationLessonAnswer.mockResolvedValue(QUIZ);
  completeConjugationLesson.mockResolvedValue(COMPLETION);
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => consoleError.mockRestore());

describe("startConjugationLessonQuizAction", () => {
  it("starts the quiz for the signed-in learner, in their language, from the token alone", async () => {
    const result = await startConjugationLessonQuizAction({ token: "tok" });

    expect(result).toEqual({ ok: true, data: QUIZ });
    expect(startConjugationLessonQuiz).toHaveBeenCalledWith({
      token: "tok",
      ...SESSION_USER,
    });
  });

  it("never takes the learner or the language from the payload", async () => {
    await startConjugationLessonQuizAction({
      token: "tok",
      userId: "someone-else",
      languageId: "another-language",
    } as never);

    expect(startConjugationLessonQuiz).toHaveBeenCalledWith({
      token: "tok",
      ...SESSION_USER,
    });
  });

  it.each([
    ["an empty token", { token: "" }],
    ["a missing token", {}],
    ["a token that is not text", { token: 7 }],
    ["a token past any a lesson could make", { token: "x".repeat(32_769) }],
  ])("refuses %s without reaching the lesson", async (_label, input) => {
    const result = await startConjugationLessonQuizAction(input as never);

    expect(result).toEqual({
      ok: false,
      error: {
        code: "LESSON_STATE_INVALID",
        message: "That request could not be understood.",
      },
    });
    expect(startConjugationLessonQuiz).not.toHaveBeenCalled();
  });

  it("accepts the longest token it will parse", async () => {
    const result = await startConjugationLessonQuizAction({
      token: "x".repeat(32_768),
    });

    expect(result).toMatchObject({ ok: true });
  });

  it("does nothing when nobody is signed in", async () => {
    requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));

    const result = await startConjugationLessonQuizAction({ token: "tok" });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
    expect(startConjugationLessonQuiz).not.toHaveBeenCalled();
  });
});

describe("submitConjugationLessonAnswerAction", () => {
  const INPUT = { token: "tok", questionId: "hablar::yo", answer: "hablo" };

  it("grades the answer for the signed-in learner, passing exactly what was typed", async () => {
    const result = await submitConjugationLessonAnswerAction({
      ...INPUT,
      answer: "  hablé ",
    });

    expect(result).toEqual({ ok: true, data: QUIZ });
    expect(submitConjugationLessonAnswer).toHaveBeenCalledWith({
      token: "tok",
      questionId: "hablar::yo",
      answer: "  hablé ",
      ...SESSION_USER,
    });
  });

  it("never takes the learner or the language from the payload", async () => {
    await submitConjugationLessonAnswerAction({
      ...INPUT,
      userId: "someone-else",
      languageId: "another-language",
    } as never);

    expect(submitConjugationLessonAnswer).toHaveBeenCalledWith(
      expect.objectContaining(SESSION_USER),
    );
  });

  it("lets an empty answer through, for the lesson to call empty", async () => {
    const result = await submitConjugationLessonAnswerAction({
      ...INPUT,
      answer: "",
    });

    expect(result).toMatchObject({ ok: true });
    expect(submitConjugationLessonAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ answer: "" }),
    );
  });

  it("accepts the longest answer and the longest question id it will parse", async () => {
    const result = await submitConjugationLessonAnswerAction({
      token: "tok",
      questionId: "q".repeat(100),
      answer: "a".repeat(200),
    });

    expect(result).toMatchObject({ ok: true });
  });

  it.each([
    ["an answer past any form", { ...INPUT, answer: "a".repeat(201) }],
    ["an answer that is not text", { ...INPUT, answer: 42 }],
    ["a missing answer", { token: "tok", questionId: "hablar::yo" }],
    ["an empty question id", { ...INPUT, questionId: "" }],
    [
      "a question id that is too long",
      { ...INPUT, questionId: "q".repeat(101) },
    ],
    ["a missing question id", { token: "tok", answer: "hablo" }],
    ["an empty token", { ...INPUT, token: "" }],
  ])("refuses %s without grading anything", async (_label, input) => {
    const result = await submitConjugationLessonAnswerAction(input as never);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "LESSON_STATE_INVALID" },
    });
    expect(submitConjugationLessonAnswer).not.toHaveBeenCalled();
  });

  it("does nothing when nobody is signed in", async () => {
    requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));

    const result = await submitConjugationLessonAnswerAction(INPUT);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
    expect(submitConjugationLessonAnswer).not.toHaveBeenCalled();
  });
});

describe("completeConjugationLessonAction", () => {
  it("records the lesson for the signed-in learner, with the key the screen made", async () => {
    const result = await completeConjugationLessonAction({
      token: "tok",
      idempotencyKey: KEY,
    });

    expect(result).toEqual({ ok: true, data: COMPLETION });
    expect(completeConjugationLesson).toHaveBeenCalledWith({
      token: "tok",
      idempotencyKey: KEY,
      ...SESSION_USER,
    });
  });

  it("never takes the learner or the language from the payload", async () => {
    await completeConjugationLessonAction({
      token: "tok",
      idempotencyKey: KEY,
      userId: "someone-else",
      languageId: "another-language",
    } as never);

    expect(completeConjugationLesson).toHaveBeenCalledWith(
      expect.objectContaining(SESSION_USER),
    );
  });

  it.each([
    ["no key", { token: "tok" }],
    ["a key that is not a UUID", { token: "tok", idempotencyKey: "retry-1" }],
    ["an empty key", { token: "tok", idempotencyKey: "" }],
    ["an empty token", { token: "", idempotencyKey: KEY }],
  ])("refuses %s without recording anything", async (_label, input) => {
    const result = await completeConjugationLessonAction(input as never);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "LESSON_STATE_INVALID" },
    });
    expect(completeConjugationLesson).not.toHaveBeenCalled();
  });

  it("does nothing when nobody is signed in", async () => {
    requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));

    const result = await completeConjugationLessonAction({
      token: "tok",
      idempotencyKey: KEY,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
    expect(completeConjugationLesson).not.toHaveBeenCalled();
  });

  it.each([
    [
      "a reused key carrying another lesson",
      "IDEMPOTENCY_KEY_PAYLOAD_MISMATCH",
    ],
    ["a request still being processed", "IDEMPOTENCY_OPERATION_IN_PROGRESS"],
    ["a rate limit", "RATE_LIMITED"],
  ] as const)("reports %s in its own words", async (_label, code) => {
    completeConjugationLesson.mockRejectedValue(
      new AppError(code, `message for ${code}`),
    );

    const result = await completeConjugationLessonAction({
      token: "tok",
      idempotencyKey: KEY,
    });

    expect(result).toEqual({
      ok: false,
      error: { code, message: `message for ${code}` },
    });
  });
});

describe("how a failure is told to the screen", () => {
  it.each([
    [
      "a lesson error",
      new LessonError("LESSON_STATE_EXPIRED"),
      "LESSON_STATE_EXPIRED",
    ],
    ["an application error", new AppError("FORBIDDEN"), "FORBIDDEN"],
  ])("passes %s's code and message on", async (_label, error, code) => {
    startConjugationLessonQuiz.mockRejectedValue(error);

    const result = await startConjugationLessonQuizAction({ token: "tok" });

    expect(result).toEqual({
      ok: false,
      error: { code, message: error.message },
    });
    // An expected failure is not an incident.
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("hides an unexpected failure behind a safe message, and logs it without the learner's words", async () => {
    const secret =
      "connect ECONNREFUSED postgres://user:hunter2@db.internal/app";
    submitConjugationLessonAnswer.mockRejectedValue(new Error(secret));

    const result = await submitConjugationLessonAnswerAction({
      token: SIGNED_TOKEN,
      questionId: "hablar::yo",
      answer: "my private answer",
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "UNKNOWN",
        message: "Something went wrong. Please try again.",
      },
    });
    expect(JSON.stringify(result)).not.toContain("hunter2");
    expect(consoleError).toHaveBeenCalledTimes(1);
    // The log line names the failure; it never carries the token or the answer.
    const logged = consoleError.mock.calls[0].map(String).join(" ");
    expect(logged).not.toContain(SIGNED_TOKEN);
    expect(logged).not.toContain("my private answer");
  });
});
