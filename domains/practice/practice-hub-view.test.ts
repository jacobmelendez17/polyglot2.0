import { describe, expect, it } from "vitest";

import type { ConjugationUnlockSummary } from "./conjugation/conjugation-types";
import {
  buildPracticeHubView as buildHubViewWith,
  countLitActivityDots,
  filterGroves,
  parsePracticeSkillFilter,
} from "./practice-hub-view";
import type {
  PracticeConjugationFeature,
  PracticeTypeActivity,
} from "./practice-types";

const NOW = new Date("2026-09-23T12:00:00.000Z");

function conjugationFeature(
  unlock: Partial<ConjugationUnlockSummary> = {},
): PracticeConjugationFeature {
  return {
    status: "supported",
    tenseLabels: ["Present indicative"],
    unlock: {
      qualifyingVerbCount: 0,
      requiredVerbCount: 7,
      isUnlocked: false,
      ...unlock,
    },
  };
}

/** Most hub tests are about activity, so they default to a learner who has not unlocked Grammar Practice. */
function buildPracticeHubView(
  activity: readonly PracticeTypeActivity[],
  now: Date,
  conjugation: PracticeConjugationFeature = conjugationFeature(),
) {
  return buildHubViewWith(activity, now, conjugation);
}

function activity(
  overrides: Partial<PracticeTypeActivity> &
    Pick<PracticeTypeActivity, "practiceType">,
): PracticeTypeActivity {
  return {
    recentSessionCount: 1,
    todaySessionCount: 0,
    lastCompletedAt: new Date("2026-09-21T12:00:00.000Z"),
    ...overrides,
  };
}

describe("buildPracticeHubView", () => {
  it("groups practices under the four skills in a stable order", () => {
    const view = buildPracticeHubView([], NOW);

    expect(view.groves.map((grove) => grove.skill)).toEqual([
      "listening",
      "speaking",
      "reading",
      "writing",
    ]);
    expect(
      view.groves
        .find((grove) => grove.skill === "writing")
        ?.practices.map((practice) => practice.type),
    ).toEqual(["sentences", "journal"]);
  });

  it("shows a learner with no history as not tried yet, with zero sessions", () => {
    const view = buildPracticeHubView([], NOW);

    for (const grove of view.groves) {
      expect(grove.recentSessionCount).toBe(0);
      for (const practice of grove.practices) {
        expect(practice.lastPracticedLabel).toBeNull();
      }
    }
  });

  it("sums recent sessions across a skill's practices", () => {
    const view = buildPracticeHubView(
      [
        activity({ practiceType: "sentences", recentSessionCount: 3 }),
        activity({ practiceType: "journal", recentSessionCount: 1 }),
        activity({ practiceType: "listening", recentSessionCount: 2 }),
      ],
      NOW,
    );

    const count = (skill: string) =>
      view.groves.find((grove) => grove.skill === skill)?.recentSessionCount;
    expect(count("writing")).toBe(4);
    expect(count("listening")).toBe(2);
    expect(count("speaking")).toBe(0);
  });

  it("words the last-practiced time relative to the injected clock", () => {
    const view = buildPracticeHubView(
      [
        activity({
          practiceType: "sentences",
          lastCompletedAt: new Date("2026-09-21T12:00:00.000Z"),
        }),
      ],
      NOW,
    );

    const sentences = view.groves
      .flatMap((grove) => grove.practices)
      .find((practice) => practice.type === "sentences");
    expect(sentences?.lastPracticedLabel).toBe("2 days ago");
  });

  it("keeps conjugation out of the four groves and surfaces it as a feature", () => {
    const view = buildPracticeHubView(
      [activity({ practiceType: "conjugation", recentSessionCount: 9 })],
      NOW,
    );

    expect(
      view.groves.flatMap((grove) => grove.practices.map((p) => p.type)),
    ).not.toContain("conjugation");
    expect(view.groves.reduce((sum, g) => sum + g.recentSessionCount, 0)).toBe(
      0,
    );
    const conjugation = view.features.find((f) => f.id === "conjugation");
    expect(conjugation?.lastPracticedLabel).not.toBeNull();
  });

  it("tallies today's sessions per skill, with conjugation in the total only", () => {
    const { today } = buildPracticeHubView(
      [
        activity({ practiceType: "sentences", todaySessionCount: 2 }),
        activity({ practiceType: "journal", todaySessionCount: 1 }),
        activity({ practiceType: "listening", todaySessionCount: 1 }),
        activity({ practiceType: "conjugation", todaySessionCount: 4 }),
        // Practiced recently, but not today.
        activity({ practiceType: "speaking", recentSessionCount: 5 }),
      ],
      NOW,
    );

    expect(today.skills).toEqual([
      { skill: "listening", label: "Listening", sessionCount: 1 },
      { skill: "speaking", label: "Speaking", sessionCount: 0 },
      { skill: "reading", label: "Reading", sessionCount: 0 },
      { skill: "writing", label: "Writing", sessionCount: 3 },
    ]);
    expect(today.totalSessionCount).toBe(8);
  });

  it("starts a learner with no history at zero today", () => {
    const { today } = buildPracticeHubView([], NOW);

    expect(today.totalSessionCount).toBe(0);
    expect(today.skills.map((skill) => skill.sessionCount)).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it("sums the walk's minutes and does not offer it while its routes are unbuilt", () => {
    const { walk } = buildPracticeHubView([], NOW);

    expect(walk.totalMinutes).toBe(20);
    expect(walk.steps.map((step) => step.type)).toEqual([
      "listening",
      "sentences",
      "journal",
    ]);
    expect(walk.startHref).toBeNull();
  });
});

describe("parsePracticeSkillFilter", () => {
  it.each(["listening", "speaking", "reading", "writing"])(
    "accepts %s",
    (skill) => {
      expect(parsePracticeSkillFilter(skill)).toBe(skill);
    },
  );

  it.each([undefined, "", "all", "grammar", "LISTENING"])(
    "falls back to all for %s",
    (value) => {
      expect(parsePracticeSkillFilter(value)).toBe("all");
    },
  );
});

describe("filterGroves", () => {
  const { groves } = buildPracticeHubView([], NOW);

  it("returns every grove for all", () => {
    expect(filterGroves(groves, "all")).toHaveLength(4);
  });

  it("narrows to the chosen skill", () => {
    expect(filterGroves(groves, "reading").map((g) => g.skill)).toEqual([
      "reading",
    ]);
  });
});

describe("countLitActivityDots", () => {
  it.each([
    [0, 0],
    [1, 1],
    [5, 5],
    [12, 5],
    [-3, 0],
  ])("%i sessions light %i dots, capped at five", (sessions, lit) => {
    expect(countLitActivityDots(sessions)).toBe(lit);
  });
});

describe("buildPracticeHubView — Grammar conjugations card (spec 28 §5.1)", () => {
  const conjugationOf = (view: ReturnType<typeof buildPracticeHubView>) =>
    view.features.find((feature) => feature.id === "conjugation")!;

  it("is locked, with the requirement and progress, below seven verbs", () => {
    const card = conjugationOf(
      buildPracticeHubView(
        [],
        NOW,
        conjugationFeature({ qualifyingVerbCount: 4, isUnlocked: false }),
      ),
    );

    expect(card.unlock).toEqual({
      isUnlocked: false,
      qualifyingCount: 4,
      requiredCount: 7,
      requirement:
        "Reach Familiar 1 with seven verbs to unlock conjugation practice.",
    });
    // Locked means no way in from the hub.
    expect(card.href).toBeNull();
  });

  it("links to the setup page once unlocked", () => {
    const card = conjugationOf(
      buildPracticeHubView(
        [],
        NOW,
        conjugationFeature({ qualifyingVerbCount: 7, isUnlocked: true }),
      ),
    );

    expect(card.unlock?.isUnlocked).toBe(true);
    expect(card.href).toBe("/practice/conjugation");
  });

  it("takes its tags from the language's own tenses, not a hard-coded list", () => {
    const view = buildHubViewWith([], NOW, {
      status: "supported",
      tenseLabels: ["Present indicative", "Some later tense"],
      unlock: {
        qualifyingVerbCount: 0,
        requiredVerbCount: 7,
        isUnlocked: false,
      },
    });

    expect(conjugationOf(view).tags).toEqual([
      "Present indicative",
      "Some later tense",
    ]);
    expect(conjugationOf(view).tags).not.toContain("Preterite");
  });

  it("has no unlock rule, link or tags for a language without conjugation", () => {
    const card = conjugationOf(
      buildHubViewWith([], NOW, { status: "unsupported" }),
    );

    expect(card.unlock).toBeNull();
    expect(card.href).toBeNull();
    expect(card.tags).toEqual([]);
  });

  it("leaves Tests without an unlock rule", () => {
    const tests = buildPracticeHubView([], NOW).features.find(
      (feature) => feature.id === "tests",
    );

    expect(tests?.unlock).toBeNull();
  });

  it("words the requirement from the configured count, so it cannot disagree with the rule", () => {
    const card = conjugationOf(
      buildHubViewWith([], NOW, {
        status: "supported",
        tenseLabels: [],
        unlock: {
          qualifyingVerbCount: 0,
          requiredVerbCount: 3,
          isUnlocked: false,
        },
      }),
    );

    expect(card.unlock?.requirement).toBe(
      "Reach Familiar 1 with three verbs to unlock conjugation practice.",
    );
  });
});
