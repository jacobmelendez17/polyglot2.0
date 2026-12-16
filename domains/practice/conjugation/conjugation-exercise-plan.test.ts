import { describe, expect, it } from "vitest";

import {
  buildStepId,
  exercisesForItem,
  selectSessionItems,
  type SessionPoolItem,
} from "./conjugation-exercise-plan";

const at = (iso: string) => new Date(iso);

type Named = SessionPoolItem & { name: string };
const item = (
  name: string,
  state: SessionPoolItem["state"],
  nextReviewAt: Date | null = null,
  stage: SessionPoolItem["stage"] = null,
): Named => ({ name, state, stage, nextReviewAt });

describe("selectSessionItems", () => {
  it("puts due items first (oldest first), then new items in curriculum order, then Mastered", () => {
    const pool = [
      item("new-a", "new"),
      item("mastered", "mastered"),
      item("due-late", "reviewable", at("2026-12-14T10:00:00Z"), "stage_2"),
      item("new-b", "new"),
      item("due-early", "reviewable", at("2026-12-13T10:00:00Z"), "stage_1"),
    ];
    expect(selectSessionItems(pool, 10).map((i) => i.name)).toEqual([
      "due-early",
      "due-late",
      "new-a",
      "new-b",
      "mastered",
    ]);
  });

  it("treats a due item with no date as the one that has waited longest", () => {
    const pool = [
      item("dated", "reviewable", at("2026-12-01T00:00:00Z"), "stage_1"),
      item("undated", "reviewable", null, "stage_1"),
    ];
    expect(selectSessionItems(pool, 10).map((i) => i.name)).toEqual([
      "undated",
      "dated",
    ]);
  });

  it("keeps curriculum order between items it cannot tell apart", () => {
    const same = at("2026-12-13T10:00:00Z");
    const pool = [
      item("first", "reviewable", same, "stage_1"),
      item("second", "reviewable", same, "stage_1"),
    ];
    expect(selectSessionItems(pool, 10).map((i) => i.name)).toEqual([
      "first",
      "second",
    ]);
  });

  it("cuts the session to its size, dropping the lowest priority", () => {
    const pool = [
      item("n1", "new"),
      item("due", "reviewable", null, "stage_1"),
    ];
    expect(selectSessionItems(pool, 1).map((i) => i.name)).toEqual(["due"]);
    expect(selectSessionItems(pool, 0)).toEqual([]);
  });
});

describe("exercisesForItem", () => {
  const none = new Set<"chart" | "simple" | "complex">();

  it("gives a new item its first chart", () => {
    expect(exercisesForItem(item("n", "new"), "chart", none)).toEqual([
      "chart",
    ]);
  });

  it.each([
    ["stage_1", "chart"],
    ["stage_2", "simple"],
    ["stage_3", "complex"],
  ] as const)("gives a due %s item its %s exercise", (stage, kind) => {
    expect(
      exercisesForItem(item("d", "reviewable", null, stage), "chart", none),
    ).toEqual([kind]);
  });

  it("gives a Mastered item the chosen exercise", () => {
    const sentences = new Set(["simple", "complex"] as const);
    expect(
      exercisesForItem(item("m", "mastered"), "simple", sentences),
    ).toEqual(["simple"]);
  });

  it("gives all three on request, leaving out a sentence exercise with no published set", () => {
    expect(
      exercisesForItem(item("m", "mastered"), "all", new Set(["simple"])),
    ).toEqual(["chart", "simple"]);
    expect(exercisesForItem(item("m", "mastered"), "all", none)).toEqual([
      "chart",
    ]);
  });

  it("gives nothing for a sentence exercise that has no content, rather than faking one", () => {
    expect(exercisesForItem(item("m", "mastered"), "complex", none)).toEqual(
      [],
    );
  });
});

describe("buildStepId", () => {
  it("names the verb, the tense and the exercise", () => {
    expect(buildStepId("verb-1", "present_indicative", "chart")).toBe(
      "verb-1:present_indicative:chart",
    );
  });
});
