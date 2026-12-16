import { describe, expect, it } from "vitest";

import { buildVerbGrammarProgressView } from "./conjugation-item-progress";
import type { ConjugationItemView } from "./conjugation-types";

const tense = (
  overrides: Partial<ConjugationItemView> = {},
): ConjugationItemView => ({
  tenseCode: "present_indicative",
  tenseLabel: "Present indicative",
  state: "new",
  stage: null,
  classification: "regular",
  nextReviewLabel: null,
  lesson: "done",
  ...overrides,
});

const row = (items: ConjugationItemView[], isEligible = true) => ({
  learningItemId: "verb-1",
  isEligible,
  lockedReason: isEligible ? null : "Reach Familiar 1 to unlock it.",
  items,
});

describe("buildVerbGrammarProgressView", () => {
  it.each([
    ["locked", tense({ state: "locked" }), "Locked", null],
    ["unavailable", tense({ state: "unavailable" }), "No content yet", null],
    [
      "a new item whose lesson is done",
      tense({ state: "new", lesson: "done" }),
      "Not started",
      "Ready to practice",
    ],
    [
      "a new item whose lesson is ahead",
      tense({ state: "new", lesson: "needed" }),
      "Not started",
      "Lesson first",
    ],
    [
      "a due item",
      tense({ state: "reviewable", stage: "stage_2" }),
      "Stage 2 · Simple sentences",
      "Due now",
    ],
    [
      "a scheduled item",
      tense({
        state: "scheduled",
        stage: "stage_3",
        nextReviewLabel: "in 3 days",
      }),
      "Stage 3 · Complex sentences",
      "in 3 days",
    ],
    [
      "an item waiting for sentences",
      tense({ state: "waiting", stage: "stage_2" }),
      "Stage 2 · Simple sentences",
      "Content not available yet",
    ],
    [
      "a mastered item",
      tense({ state: "mastered", stage: "mastered" }),
      "Mastered",
      "Practice any time",
    ],
  ] as const)("words %s", (_label, item, progressLabel, nextPractice) => {
    const [view] = buildVerbGrammarProgressView(row([item]), []).tenses;
    expect(view).toMatchObject({ progressLabel, nextPractice });
  });

  it("reports accuracy as the share of first tries that were right, and exercises done", () => {
    const view = buildVerbGrammarProgressView(
      row([
        tense({
          state: "scheduled",
          stage: "stage_2",
          nextReviewLabel: "in 1 day",
        }),
      ]),
      [
        {
          tenseCode: "present_indicative",
          exercisesFinished: 2,
          firstTryAnswers: 12,
          firstTryCorrect: 9,
        },
      ],
    );
    expect(view.tenses[0]).toMatchObject({
      exercisesFinished: 2,
      accuracyPercent: 75,
    });
  });

  it("shows no accuracy before the first finished exercise", () => {
    const view = buildVerbGrammarProgressView(row([tense()]), []);
    expect(view.tenses[0]).toMatchObject({
      exercisesFinished: 0,
      accuracyPercent: null,
    });
  });

  it("carries a locked verb's reason and points at the setup page", () => {
    const view = buildVerbGrammarProgressView(
      row([tense({ state: "locked" })], false),
      [],
    );
    expect(view).toMatchObject({
      isEligible: false,
      lockedReason: "Reach Familiar 1 to unlock it.",
      practiceHref: "/practice/conjugation",
    });
  });
});
