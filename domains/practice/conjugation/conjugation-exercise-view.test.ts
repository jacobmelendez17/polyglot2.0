import { describe, expect, it } from "vitest";

import { getConjugationConfig } from "@/domains/curriculum/conjugation";
import type { PublishedSentence } from "@/domains/curriculum/conjugation/sentence-content-repository";
import { LessonError } from "@/lib/errors/lesson-errors";

import type {
  StoredAnswer,
  StoredAttempt,
} from "./conjugation-attempt-repository";
import { buildExerciseView } from "./conjugation-exercise-view";

const config = getConjugationConfig("es-MX")!;
const SUBJECTS = config.subjects.map((subject) => subject.code);
const NOW = new Date("2026-12-15T12:00:00.000Z");

function attempt(overrides: Partial<StoredAttempt> = {}): StoredAttempt {
  return {
    id: "attempt-1",
    userId: "user-1",
    languageId: "lang-1",
    learningItemId: "verb-1",
    tenseCode: "present_indicative",
    kind: "chart",
    isSupplemental: false,
    stageBefore: "stage_1",
    status: "in_progress",
    prompts: null,
    isClean: null,
    stageAfter: null,
    nextReviewAt: null,
    finishedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

const answer = (
  sequence: number,
  subjectCode: string,
  tryNumber: number,
  text: string,
  isCorrect: boolean,
): StoredAnswer => ({
  sequence,
  subjectCode,
  tryNumber,
  answer: text,
  isCorrect,
});

const expected = new Map(SUBJECTS.map((code) => [code, `${code}-form`]));

const view = (
  parts: Partial<Parameters<typeof buildExerciseView>[0]> & {
    attempt: StoredAttempt;
  },
) =>
  buildExerciseView({
    config,
    tenseCode: "present_indicative",
    verb: { infinitive: "hablar", meaning: "to speak" },
    answers: [],
    expected,
    sentences: new Map(),
    now: NOW,
    ...parts,
  });

describe("buildExerciseView — a chart", () => {
  it("is every subject pending and unanswered, with nothing revealed", () => {
    const result = view({ attempt: attempt() });
    expect(result.stageLabel).toBe("Stage 1 · Chart");
    expect(result.cells.map((cell) => cell.subjectCode)).toEqual(SUBJECTS);
    expect(result.cells.every((cell) => cell.status === "pending")).toBe(true);
    expect(result.cells.every((cell) => cell.lastMiss === null)).toBe(true);
    expect(result.cells.every((cell) => cell.sentence === null)).toBe(true);
    expect(result.queue).toEqual(SUBJECTS);
    expect(result.outcome).toBeNull();
  });

  it("reveals the expected form only for a cell answered wrong, and asks for the next try", () => {
    const result = view({
      attempt: attempt(),
      answers: [
        answer(1, "yo", 1, "hablo", true),
        answer(2, "tu", 1, "hablo", false),
      ],
    });
    const yo = result.cells.find((cell) => cell.subjectCode === "yo")!;
    const tu = result.cells.find((cell) => cell.subjectCode === "tu")!;
    const el = result.cells.find((cell) => cell.subjectCode === "el")!;
    expect(yo).toMatchObject({
      status: "done",
      doneAnswer: "hablo",
      lastMiss: null,
    });
    expect(tu).toMatchObject({
      status: "pending",
      tryNumber: 2,
      lastMiss: { entered: "hablo", expected: "tu-form" },
    });
    expect(el).toMatchObject({ lastMiss: null, tryNumber: 1 });
    expect(result.doneCount).toBe(1);
  });
});

describe("buildExerciseView — sentences", () => {
  const sentence = (subject: string, text: string): PublishedSentence => ({
    id: `sentence-${subject}`,
    subjectCode: subject,
    kind: "simple",
    text,
    translation: `${subject} translated`,
    answer: "x",
    acceptedVariations: [],
  });
  const sentences = new Map(
    SUBJECTS.map((code) => [code, sentence(code, `${code} ___ ahora.`)]),
  );

  it("splits each sentence at its blank and carries the verb as the hint", () => {
    const result = view({
      attempt: attempt({ kind: "simple", stageBefore: "stage_2" }),
      sentences,
    });
    expect(result.stageLabel).toBe("Stage 2 · Simple sentences");
    expect(result.cells[0]!.sentence).toEqual({
      before: "yo ",
      after: " ahora.",
      hint: "hablar",
      translation: "yo translated",
    });
  });

  it.each([
    ["a missing sentence", new Map()],
    [
      "a sentence with no blank",
      new Map(SUBJECTS.map((code) => [code, sentence(code, "No blank here.")])),
    ],
  ])("refuses to build the exercise from %s", (_label, broken) => {
    expect(() =>
      view({
        attempt: attempt({ kind: "simple", stageBefore: "stage_2" }),
        sentences: broken,
      }),
    ).toThrow(LessonError);
  });
});

describe("buildExerciseView — a finished exercise", () => {
  const finished = (overrides: Partial<StoredAttempt> = {}) =>
    attempt({
      status: "finished",
      isClean: true,
      stageAfter: "stage_2",
      nextReviewAt: new Date(NOW.getTime() + 24 * 3_600_000),
      finishedAt: NOW,
      ...overrides,
    });
  const allRight = SUBJECTS.map((code, i) =>
    answer(i + 1, code, 1, "ok", true),
  );

  it("reports a clean run, the move and when it is next due", () => {
    const result = view({ attempt: finished(), answers: allRight });
    expect(result.isFinished).toBe(true);
    expect(result.outcome).toMatchObject({
      isClean: true,
      subjectCount: SUBJECTS.length,
      firstTryCorrectCount: SUBJECTS.length,
      stageLabel: "Stage 2 · Simple sentences",
      direction: "advanced",
      missed: [],
    });
    expect(result.outcome?.nextReviewLabel).toBe("tomorrow");
  });

  it("lists what was missed on the first try, even though it was corrected after", () => {
    const result = view({
      attempt: finished({
        isClean: false,
        stageAfter: "stage_1",
        nextReviewAt: new Date(NOW.getTime() + 4 * 3_600_000),
      }),
      answers: [
        answer(1, "yo", 1, "hablé", false),
        ...SUBJECTS.slice(1).map((code, i) =>
          answer(i + 2, code, 1, "ok", true),
        ),
        answer(SUBJECTS.length + 1, "yo", 2, "hablo", true),
      ],
    });
    expect(result.outcome).toMatchObject({
      isClean: false,
      firstTryCorrectCount: SUBJECTS.length - 1,
      direction: "held",
      missed: [{ subjectLabel: "yo", entered: "hablé", expected: "yo-form" }],
    });
  });

  it("says supplemental practice changed nothing: no stage, no move, no due date", () => {
    const result = view({
      attempt: finished({
        isSupplemental: true,
        stageBefore: "mastered",
        stageAfter: null,
        nextReviewAt: null,
      }),
      answers: allRight,
    });
    expect(result.stageLabel).toBe("Mastered · supplemental practice");
    expect(result.outcome).toMatchObject({
      isSupplemental: true,
      stageLabel: null,
      direction: null,
      nextReviewLabel: null,
    });
  });
});
