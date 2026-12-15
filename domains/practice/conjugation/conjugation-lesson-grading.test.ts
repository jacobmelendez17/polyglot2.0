import { describe, expect, it } from "vitest";

import {
  gradeLessonQuizAnswer,
  normalizeLessonAnswer,
} from "./conjugation-lesson-grading";

const grade = (answer: string, acceptedForms: string[]) =>
  gradeLessonQuizAnswer({ answer, acceptedForms }).isCorrect;

describe("gradeLessonQuizAnswer — exact grading for a lesson quiz", () => {
  it("accepts the published form", () => {
    expect(grade("hablo", ["hablo"])).toBe(true);
  });

  it("accepts any published variation too", () => {
    expect(grade("hablás", ["hablas", "hablás"])).toBe(true);
  });

  it("ignores case and the space around and between words", () => {
    expect(grade("  Hablo ", ["hablo"])).toBe(true);
    expect(grade("ME   LAVO", ["me lavo"])).toBe(true);
  });

  it("treats a composed accent and a combining accent as the same letter", () => {
    expect(grade("habló", ["habló"])).toBe(true);
    expect(grade("habló", ["habló"])).toBe(true);
  });

  describe("accents matter", () => {
    it.each([
      ["hablo", ["habló"]],
      ["habló", ["hablo"]],
      ["hablá", ["habla"]],
      ["esta", ["está"]],
      ["tu", ["tú"]],
      ["canto", ["cantó"]],
    ])("refuses %s for %j", (answer, accepted) => {
      expect(grade(answer, accepted)).toBe(false);
    });
  });

  describe("a typo is a wrong answer", () => {
    // The vocabulary checker would forgive each of these (one letter away, more
    // than three letters long). A conjugation quiz must not: telling these
    // forms apart is the whole exercise.
    it.each([
      ["habla", ["hablas"]],
      ["hablas", ["habla"]],
      ["hablamo", ["hablamos"]],
      ["hablamoss", ["hablamos"]],
      ["hablan", ["hablas"]],
      ["hablen", ["hablan"]],
      ["comemos", ["comamos"]],
      ["tengo", ["tienes"]],
    ])("refuses %s for %j", (answer, accepted) => {
      expect(grade(answer, accepted)).toBe(false);
    });
  });

  it("never accepts an empty answer, even against an empty published form", () => {
    expect(grade("", ["hablo"])).toBe(false);
    expect(grade("   ", ["hablo"])).toBe(false);
    expect(grade("", [""])).toBe(false);
  });

  it("refuses everything when nothing is published", () => {
    expect(grade("hablo", [])).toBe(false);
  });

  it("does not accept a prefix or a longer answer", () => {
    expect(grade("habl", ["hablo"])).toBe(false);
    expect(grade("yo hablo", ["hablo"])).toBe(false);
  });
});

describe("normalizeLessonAnswer", () => {
  it("normalizes unicode, trims, collapses spaces and lower-cases", () => {
    expect(normalizeLessonAnswer("  ÉL   Habló ")).toBe("él habló");
  });
});
