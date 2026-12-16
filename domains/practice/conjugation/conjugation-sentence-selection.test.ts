import { describe, expect, it } from "vitest";

import { chooseSentenceSet } from "./conjugation-sentence-selection";

const SUBJECTS = ["yo", "tu"];

describe("chooseSentenceSet", () => {
  it("picks one sentence per subject", () => {
    const set = chooseSentenceSet({
      subjects: SUBJECTS,
      candidates: [
        { id: "a", subjectCode: "yo" },
        { id: "b", subjectCode: "tu" },
      ],
      lastShown: new Map(),
      random: () => 0,
    });
    expect(set).toEqual([
      { subjectCode: "yo", sentenceId: "a" },
      { subjectCode: "tu", sentenceId: "b" },
    ]);
  });

  it("avoids the sentence shown last time when another fits", () => {
    const set = chooseSentenceSet({
      subjects: ["yo"],
      candidates: [
        { id: "a", subjectCode: "yo" },
        { id: "b", subjectCode: "yo" },
      ],
      lastShown: new Map([["yo", "a"]]),
      random: () => 0,
    });
    expect(set).toEqual([{ subjectCode: "yo", sentenceId: "b" }]);
  });

  it("repeats the last sentence when it is the only one there is", () => {
    const set = chooseSentenceSet({
      subjects: ["yo"],
      candidates: [{ id: "a", subjectCode: "yo" }],
      lastShown: new Map([["yo", "a"]]),
    });
    expect(set).toEqual([{ subjectCode: "yo", sentenceId: "a" }]);
  });

  it("uses the injected random to choose among several", () => {
    const candidates = [
      { id: "a", subjectCode: "yo" },
      { id: "b", subjectCode: "yo" },
      { id: "c", subjectCode: "yo" },
    ];
    const pick = (random: () => number) =>
      chooseSentenceSet({
        subjects: ["yo"],
        candidates,
        lastShown: new Map(),
        random,
      })?.[0]?.sentenceId;
    expect(pick(() => 0)).toBe("a");
    expect(pick(() => 0.5)).toBe("b");
    // A random of exactly 1 must not run off the end of the list.
    expect(pick(() => 1)).toBe("c");
  });

  it("refuses to build an exercise from a partial set", () => {
    expect(
      chooseSentenceSet({
        subjects: SUBJECTS,
        candidates: [{ id: "a", subjectCode: "yo" }],
        lastShown: new Map(),
      }),
    ).toBeNull();
  });
});
