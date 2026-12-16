import { describe, expect, it } from "vitest";

import {
  deriveAttemptProgress,
  planAnswerRecording,
  type AttemptAnswer,
} from "./conjugation-attempt";

const SUBJECTS = ["yo", "tu", "el"] as const;

const right = (subjectCode: string, tryNumber = 1): AttemptAnswer => ({
  subjectCode,
  tryNumber,
  isCorrect: true,
});
const wrong = (subjectCode: string, tryNumber = 1): AttemptAnswer => ({
  subjectCode,
  tryNumber,
  isCorrect: false,
});

describe("deriveAttemptProgress", () => {
  it("starts with every subject pending, in the language's order", () => {
    expect(deriveAttemptProgress(SUBJECTS, [])).toMatchObject({
      pending: ["yo", "tu", "el"],
      done: [],
      isComplete: false,
      isClean: false,
    });
  });

  it("is complete and clean when every subject was right on its first try", () => {
    const progress = deriveAttemptProgress(SUBJECTS, [
      right("yo"),
      right("tu"),
      right("el"),
    ]);
    expect(progress).toMatchObject({
      pending: [],
      isComplete: true,
      isClean: true,
      missedFirstTry: [],
    });
  });

  it("brings a wrong answer back, after the subjects not yet tried", () => {
    const progress = deriveAttemptProgress(SUBJECTS, [wrong("yo")]);
    expect(progress.pending).toEqual(["tu", "el", "yo"]);
    expect(progress.isComplete).toBe(false);
  });

  it("orders several misses by when each was last missed", () => {
    const progress = deriveAttemptProgress(SUBJECTS, [
      right("el"),
      wrong("tu"),
      wrong("yo"),
    ]);
    expect(progress.pending).toEqual(["tu", "yo"]);
  });

  it("finishes once a miss is typed right, but never calls it clean — the first try decides", () => {
    const progress = deriveAttemptProgress(SUBJECTS, [
      wrong("yo"),
      right("tu"),
      right("el"),
      right("yo", 2),
    ]);
    expect(progress).toMatchObject({
      pending: [],
      isComplete: true,
      isClean: false,
      missedFirstTry: ["yo"],
    });
    expect(progress.tries).toEqual({ yo: 2, tu: 1, el: 1 });
  });

  it("is never complete for a language with no subjects", () => {
    expect(deriveAttemptProgress([], [])).toMatchObject({
      isComplete: false,
      isClean: false,
    });
  });
});

describe("planAnswerRecording — idempotent without a key", () => {
  const empty = deriveAttemptProgress(SUBJECTS, []);

  const submit = (subjectCode: string, tryNumber: number, answer = "x") => ({
    subjectCode,
    tryNumber,
    answer,
  });

  it("records a first answer as fresh", () => {
    const plan = planAnswerRecording(SUBJECTS, empty, [submit("yo", 1)]);
    expect(plan).toEqual({
      ok: true,
      fresh: [submit("yo", 1)],
      replayed: [],
    });
  });

  it("reports a try that is already on record again, without recording it twice", () => {
    const existing = deriveAttemptProgress(SUBJECTS, [wrong("yo")]);
    const plan = planAnswerRecording(SUBJECTS, existing, [submit("yo", 1)]);
    expect(plan).toEqual({
      ok: true,
      fresh: [],
      replayed: [submit("yo", 1)],
    });
  });

  it("takes the next try of a subject that is still pending", () => {
    const existing = deriveAttemptProgress(SUBJECTS, [wrong("yo")]);
    const plan = planAnswerRecording(SUBJECTS, existing, [submit("yo", 2)]);
    expect(plan).toMatchObject({ ok: true, fresh: [submit("yo", 2)] });
  });

  it("drops an answer for a subject that is already done", () => {
    const existing = deriveAttemptProgress(SUBJECTS, [right("yo")]);
    const plan = planAnswerRecording(SUBJECTS, existing, [submit("yo", 2)]);
    expect(plan).toEqual({ ok: true, fresh: [], replayed: [] });
  });

  it.each([
    ["a try more than one ahead", [submit("yo", 3)], "skipped_try"],
    [
      "a subject the language does not have",
      [submit("vos", 1)],
      "unknown_subject",
    ],
    [
      "the same subject twice in one submission",
      [submit("yo", 1), submit("yo", 1)],
      "duplicate_subject",
    ],
  ] as const)("refuses %s", (_label, submitted, reason) => {
    expect(planAnswerRecording(SUBJECTS, empty, submitted)).toEqual({
      ok: false,
      reason,
    });
  });
});
