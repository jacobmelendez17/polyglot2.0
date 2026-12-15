import { describe, expect, it } from "vitest";

import { SRS_STAGE_ORDER, type SrsStage } from "@/domains/srs";

import {
  CONJUGATION_MINIMUM_VERB_STAGE,
  describeConjugationUnlockRequirement,
} from "./conjugation-config";
import {
  getConjugationQualifyingStages,
  isVerbEligibleForConjugation,
  resolveConjugationItemState,
  summarizeConjugationUnlock,
} from "./conjugation-eligibility";

describe("getConjugationQualifyingStages", () => {
  it("is Familiar 1 and everything above it, in SRS order", () => {
    expect(getConjugationQualifyingStages()).toEqual([
      "familiar_1",
      "familiar_2",
      "intermediate",
      "master",
      "fluent",
    ]);
  });
});

describe("isVerbEligibleForConjugation", () => {
  it("is false for a verb the learner has not enrolled", () => {
    expect(isVerbEligibleForConjugation(null)).toBe(false);
  });

  it.each(SRS_STAGE_ORDER.map((stage, index) => [stage, index] as const))(
    "%s is eligible only from Familiar 1 up",
    (stage) => {
      const atOrAbove =
        SRS_STAGE_ORDER.indexOf(stage) >=
        SRS_STAGE_ORDER.indexOf(CONJUGATION_MINIMUM_VERB_STAGE);
      expect(isVerbEligibleForConjugation(stage)).toBe(atOrAbove);
    },
  );

  it("judges the highest stage ever reached, so a verb that demoted since stays eligible (spec 28 §5.2)", () => {
    // The repository supplies `highest_srs_stage_reached`, which a review only
    // ever raises. A verb that reached Master and fell to Beginner 4 is
    // therefore presented here as "master".
    const highestReached: SrsStage = "master";
    expect(isVerbEligibleForConjugation(highestReached)).toBe(true);
  });
});

describe("summarizeConjugationUnlock", () => {
  it.each([
    [0, false],
    [6, false],
    [7, true],
    [8, true],
    [40, true],
  ])("%i qualifying verbs → unlocked: %s", (count, isUnlocked) => {
    expect(summarizeConjugationUnlock(count)).toEqual({
      qualifyingVerbCount: count,
      requiredVerbCount: 7,
      isUnlocked,
    });
  });

  it("honors an explicit threshold", () => {
    expect(summarizeConjugationUnlock(2, 3).isUnlocked).toBe(false);
    expect(summarizeConjugationUnlock(3, 3).isUnlocked).toBe(true);
  });
});

describe("describeConjugationUnlockRequirement", () => {
  it("uses spec 28 §5.1's wording for the configured threshold", () => {
    expect(describeConjugationUnlockRequirement()).toBe(
      "Reach Familiar 1 with seven verbs to unlock conjugation practice.",
    );
  });

  it("follows the number it is given, and falls back to digits beyond the words it knows", () => {
    expect(describeConjugationUnlockRequirement(1)).toContain(
      "with one verb to",
    );
    expect(describeConjugationUnlockRequirement(12)).toContain("with 12 verbs");
  });
});

describe("resolveConjugationItemState", () => {
  const NOW = new Date("2026-10-20T12:00:00.000Z");
  const PAST = new Date("2026-10-19T12:00:00.000Z");
  const FUTURE = new Date("2026-10-23T12:00:00.000Z");

  const resolve = (
    overrides: Partial<Parameters<typeof resolveConjugationItemState>[0]>,
  ) =>
    resolveConjugationItemState({
      isVerbEligible: true,
      hasContent: true,
      lesson: "needed",
      progress: null,
      now: NOW,
      ...overrides,
    });

  it("is locked for an ineligible verb whatever else exists for it", () => {
    expect(resolve({ isVerbEligible: false })).toBe("locked");
    expect(
      resolve({
        isVerbEligible: false,
        progress: { stage: "mastered", nextReviewAt: null },
      }),
    ).toBe("locked");
  });

  it("is unavailable, not new, when there is no content", () => {
    expect(resolve({ hasContent: false })).toBe("unavailable");
  });

  it("is new for an eligible verb with content and no progress, whether its lesson is ahead or done", () => {
    expect(resolve({})).toBe("new");
    expect(resolve({ lesson: "needed" })).toBe("new");
    expect(resolve({ lesson: "done" })).toBe("new");
  });

  it("is unavailable, not new, when no lesson can teach it", () => {
    expect(resolve({ lesson: "not_ready" })).toBe("unavailable");
  });

  it("never lets a missing lesson hold back an item already in the progression", () => {
    // The learner has been past the gate; withdrawing or lacking the lesson
    // must not take reviews or a mastered item away from them.
    expect(
      resolve({
        lesson: "not_ready",
        progress: { stage: "stage_1", nextReviewAt: PAST },
      }),
    ).toBe("reviewable");
    expect(
      resolve({
        lesson: "not_ready",
        progress: { stage: "stage_3", nextReviewAt: FUTURE },
      }),
    ).toBe("scheduled");
    expect(
      resolve({
        lesson: "not_ready",
        progress: { stage: "mastered", nextReviewAt: null },
      }),
    ).toBe("mastered");
  });

  it("is locked before anything else, whatever its lesson", () => {
    expect(resolve({ isVerbEligible: false, lesson: "done" })).toBe("locked");
  });

  it("is reviewable once the review time has passed", () => {
    expect(
      resolve({ progress: { stage: "stage_1", nextReviewAt: PAST } }),
    ).toBe("reviewable");
  });

  it("is reviewable at exactly the review time (due means now or earlier)", () => {
    expect(resolve({ progress: { stage: "stage_2", nextReviewAt: NOW } })).toBe(
      "reviewable",
    );
  });

  it("is scheduled while the review time is in the future", () => {
    expect(
      resolve({ progress: { stage: "stage_3", nextReviewAt: FUTURE } }),
    ).toBe("scheduled");
  });

  it("treats a stage with no review time as due rather than unreachable", () => {
    expect(
      resolve({ progress: { stage: "stage_1", nextReviewAt: null } }),
    ).toBe("reviewable");
  });

  it("is mastered, even if its content was withdrawn later", () => {
    expect(
      resolve({ progress: { stage: "mastered", nextReviewAt: null } }),
    ).toBe("mastered");
    expect(
      resolve({
        hasContent: false,
        progress: { stage: "mastered", nextReviewAt: null },
      }),
    ).toBe("mastered");
  });

  it("is unavailable for in-progress work whose content was withdrawn (never advanced without content)", () => {
    expect(
      resolve({
        hasContent: false,
        progress: { stage: "stage_2", nextReviewAt: PAST },
      }),
    ).toBe("unavailable");
  });
});
