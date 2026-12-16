import { describe, expect, it } from "vitest";

import {
  CONJUGATION_SCHEDULE,
  describeStageMove,
  exerciseKindForStage,
  resolveExerciseOutcome,
  stageForExerciseKind,
} from "./conjugation-schedule";

const NOW = new Date("2026-12-15T12:00:00.000Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("resolveExerciseOutcome — the Grammar Practice schedule", () => {
  it.each([
    ["stage_1", "stage_2", DAY],
    ["stage_2", "stage_3", 3 * DAY],
  ] as const)(
    "a clean %s exercise moves up to %s and waits",
    (before, after, delay) => {
      const outcome = resolveExerciseOutcome({
        stageBefore: before,
        isClean: true,
        now: NOW,
      });
      expect(outcome.stageAfter).toBe(after);
      expect(outcome.nextReviewAt?.getTime()).toBe(NOW.getTime() + delay);
      expect(outcome.direction).toBe("advanced");
    },
  );

  it("a clean Stage 3 exercise masters the item, with nothing scheduled", () => {
    const outcome = resolveExerciseOutcome({
      stageBefore: "stage_3",
      isClean: true,
      now: NOW,
    });
    expect(outcome).toEqual({
      stageAfter: "mastered",
      nextReviewAt: null,
      direction: "advanced",
    });
  });

  it.each([
    ["stage_1", "stage_1", 4 * HOUR, "held"],
    ["stage_2", "stage_1", 4 * HOUR, "dropped"],
    ["stage_3", "stage_2", 8 * HOUR, "dropped"],
  ] as const)(
    "an exercise missed on a first try leaves %s at %s, due in the owner's interval",
    (before, after, delay, direction) => {
      const outcome = resolveExerciseOutcome({
        stageBefore: before,
        isClean: false,
        now: NOW,
      });
      expect(outcome.stageAfter).toBe(after);
      expect(outcome.nextReviewAt?.getTime()).toBe(NOW.getTime() + delay);
      expect(outcome.direction).toBe(direction);
    },
  );

  it("keeps the whole table in one constant, so no other file restates a number", () => {
    expect(Object.keys(CONJUGATION_SCHEDULE.clean)).toEqual([
      "stage_1",
      "stage_2",
      "stage_3",
    ]);
    expect(Object.keys(CONJUGATION_SCHEDULE.missed)).toEqual([
      "stage_1",
      "stage_2",
      "stage_3",
    ]);
  });
});

describe("stages and exercises", () => {
  it("pairs each stage with the exercise it asks for, and Mastered with none", () => {
    expect(exerciseKindForStage("stage_1")).toBe("chart");
    expect(exerciseKindForStage("stage_2")).toBe("simple");
    expect(exerciseKindForStage("stage_3")).toBe("complex");
    expect(exerciseKindForStage("mastered")).toBeNull();
  });

  it("maps an exercise back to the stage it grades", () => {
    expect(stageForExerciseKind("chart")).toBe("stage_1");
    expect(stageForExerciseKind("simple")).toBe("stage_2");
    expect(stageForExerciseKind("complex")).toBe("stage_3");
  });

  it("names a move as advanced, held or dropped", () => {
    expect(describeStageMove("stage_1", "stage_2")).toBe("advanced");
    expect(describeStageMove("stage_1", "stage_1")).toBe("held");
    expect(describeStageMove("stage_3", "stage_2")).toBe("dropped");
    expect(describeStageMove("stage_3", "mastered")).toBe("advanced");
  });
});
