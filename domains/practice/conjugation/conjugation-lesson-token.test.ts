import { describe, expect, it } from "vitest";

import { signState } from "@/lib/signed-state";

import type { ConjugationLessonState } from "./conjugation-lesson-state";
import {
  signConjugationLessonState,
  verifyConjugationLessonState,
} from "./conjugation-lesson-token";

// The same placeholder `vitest.config.mts` gives every unit test.
const LESSON_SECRET = process.env.LESSON_STATE_SECRET!;

const NOW = Date.parse("2026-12-14T12:00:00Z");

function makeState(
  overrides: Partial<ConjugationLessonState> = {},
): ConjugationLessonState {
  return {
    purpose: "conjugation-lesson",
    sessionId: "session-1",
    userId: "user-1",
    languageId: "lang-1",
    languageCode: "es-MX",
    params: { mode: "new", tense: "all", type: "all", verbIds: [] },
    lesson: {
      kind: "shared",
      tenseCode: "present_indicative",
      groupCode: "ar",
      teachingVerb: {
        learningItemId: "verb-1",
        infinitive: "hablar",
        meaning: "to speak",
      },
    },
    phase: "study",
    issuedAt: NOW,
    expiresAt: NOW + 60 * 60 * 1000,
    ...overrides,
  };
}

const verify = (token: string, overrides = {}) =>
  verifyConjugationLessonState({
    token,
    userId: "user-1",
    languageId: "lang-1",
    now: NOW,
    ...overrides,
  });

describe("conjugation lesson token", () => {
  it("round-trips a signed state, quiz and all", async () => {
    const state = makeState({
      phase: "quiz",
      quiz: {
        questions: [
          { id: "q:yo", subjectCode: "yo" },
          { id: "q:tu", subjectCode: "tu" },
        ],
        satisfiedQuestionIds: ["q:yo"],
        queue: ["q:tu"],
        attempts: 2,
        correctAttempts: 1,
      },
    });
    expect(await verify(await signConjugationLessonState(state))).toEqual(
      state,
    );
  });

  it("refuses a malformed token", async () => {
    await expect(verify("not-a-token")).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
    });
  });

  it("refuses a token whose payload was changed", async () => {
    const token = await signConjugationLessonState(makeState());
    const [payload, signature] = token.split(".");
    const tampered =
      payload.slice(0, -2) +
      (payload.at(-2) === "A" ? "B" : "A") +
      payload.at(-1);
    await expect(verify(`${tampered}.${signature}`)).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
    });
  });

  it("refuses another learner's token", async () => {
    const token = await signConjugationLessonState(makeState());
    await expect(verify(token, { userId: "user-2" })).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
    });
  });

  it("refuses a token for another language", async () => {
    const token = await signConjugationLessonState(makeState());
    await expect(verify(token, { languageId: "lang-2" })).rejects.toMatchObject(
      {
        code: "LESSON_STATE_INVALID",
      },
    );
  });

  it("refuses an expired token with its own code", async () => {
    const token = await signConjugationLessonState(makeState());
    await expect(
      verify(token, { now: NOW + 60 * 60 * 1000 }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_EXPIRED" });
    await expect(
      verify(token, { now: NOW + 60 * 60 * 1000 - 1 }),
    ).resolves.toBeDefined();
  });

  it("refuses a state signed with the right key but the wrong shape", async () => {
    // A vocabulary lesson's state, say: signed by this server, not ours.
    const vocabularyState = {
      sessionId: "s",
      userId: "user-1",
      languageId: "lang-1",
      languageCode: "es-MX",
      batch: [{ itemId: "x", itemType: "vocabulary" }],
      viewedItemIds: [],
      phase: "study",
      issuedAt: NOW,
      expiresAt: NOW + 1000,
    };
    const token = await signState(LESSON_SECRET, vocabularyState);
    await expect(verify(token)).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
    });
  });

  it("refuses a state without this purpose, however well formed otherwise", async () => {
    const token = await signState(LESSON_SECRET, {
      ...makeState(),
      purpose: "something-else",
    });
    await expect(verify(token)).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
    });
  });

  it("refuses a state signed with another key", async () => {
    const token = await signState("some-other-secret-0123456789", makeState());
    await expect(verify(token)).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
    });
  });
});
