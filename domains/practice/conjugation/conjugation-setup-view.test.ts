import { describe, expect, it } from "vitest";

import {
  getConjugationConfig,
  regularGroupOfInfinitive,
  type ConjugationLessonIdentity,
} from "@/domains/curriculum/conjugation";
import type { SrsStage } from "@/domains/srs";

import {
  buildConjugationSetupView,
  planConjugationExerciseSession,
  planConjugationLessonSession,
  resolveConjugationItems,
  type ConjugationSetupInput,
} from "./conjugation-setup-view";
import type {
  ConjugationClassification,
  ConjugationContentEntry,
  ConjugationProgressEntry,
  ConjugationReadyView,
  ConjugationSetupParams,
  ConjugationSetupView,
  ConjugationStage,
  ConjugationUnlockSummary,
  ConjugationVerbCandidate,
} from "./conjugation-types";

const NOW = new Date("2026-10-20T12:00:00.000Z");
const PAST = new Date("2026-10-19T12:00:00.000Z");
const IN_THREE_DAYS = new Date("2026-10-23T12:00:00.000Z");

const CONFIG = getConjugationConfig("es-MX")!;
const PRESENT = "present_indicative";

const UNLOCKED: ConjugationUnlockSummary = {
  qualifyingVerbCount: 7,
  requiredVerbCount: 7,
  isUnlocked: true,
};

const DEFAULT_PARAMS: ConjugationSetupParams = {
  mode: "new",
  tense: "all",
  type: "all",
  verbIds: [],
};

/** Stable, valid-looking ids so tests can name a verb. */
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function verb(
  n: number,
  infinitive: string,
  highestSrsStageReached: SrsStage | null,
  levelNumber = 1,
): ConjugationVerbCandidate {
  return {
    learningItemId: id(n),
    infinitive,
    meaning: `meaning of ${infinitive}`,
    levelNumber,
    highestSrsStageReached,
  };
}

function content(
  n: number,
  classification: ConjugationClassification = "regular",
): ConjugationContentEntry {
  return { learningItemId: id(n), tenseCode: PRESENT, classification };
}

function progress(
  n: number,
  stage: ConjugationStage,
  nextReviewAt: Date | null,
): ConjugationProgressEntry {
  return { learningItemId: id(n), tenseCode: PRESENT, stage, nextReviewAt };
}

/** A shared lesson, published, for a regular group. */
function sharedLesson(groupCode: string): ConjugationLessonIdentity {
  return {
    lessonId: `lesson-shared-${groupCode}`,
    kind: "shared",
    tenseCode: PRESENT,
    groupCode,
    learningItemId: null,
  };
}

/** A verb's own lesson, published. */
function irregularLesson(n: number): ConjugationLessonIdentity {
  return {
    lessonId: `lesson-irregular-${n}`,
    kind: "irregular",
    tenseCode: PRESENT,
    groupCode: null,
    learningItemId: id(n),
  };
}

/**
 * Every lesson the content in play would need, already published. The default
 * for `build`, so a test about something other than lessons sees no lesson
 * gate; the tests about lessons pass their own.
 */
function publishedLessonsFor(
  verbs: readonly ConjugationVerbCandidate[],
  contents: readonly ConjugationContentEntry[],
): ConjugationLessonIdentity[] {
  const lessons = new Map<string, ConjugationLessonIdentity>();
  for (const entry of contents) {
    const candidate = verbs.find(
      (v) => v.learningItemId === entry.learningItemId,
    );
    if (!candidate) continue;
    if (entry.classification === "irregular") {
      lessons.set(`irregular:${candidate.learningItemId}`, {
        ...irregularLesson(0),
        lessonId: `lesson-irregular-${candidate.learningItemId}`,
        learningItemId: candidate.learningItemId,
      });
      continue;
    }
    const group = regularGroupOfInfinitive(CONFIG, candidate.infinitive);
    if (group) lessons.set(`shared:${group.code}`, sharedLesson(group.code));
  }
  return [...lessons.values()];
}

function build(
  overrides: Partial<Omit<ConjugationSetupInput, "params">> & {
    params?: Partial<ConjugationSetupParams>;
  } = {},
): ConjugationSetupView {
  return buildConjugationSetupView(input(overrides));
}

function input(
  overrides: Partial<Omit<ConjugationSetupInput, "params">> & {
    params?: Partial<ConjugationSetupParams>;
  } = {},
): ConjugationSetupInput {
  const { params, ...rest } = overrides;
  return {
    config: CONFIG,
    unlock: UNLOCKED,
    verbs: [],
    isVerbListTruncated: false,
    content: [],
    progress: [],
    lessons: {
      published: publishedLessonsFor(rest.verbs ?? [], rest.content ?? []),
      completed: [],
    },
    now: NOW,
    ...rest,
    params: { ...DEFAULT_PARAMS, ...params },
  };
}

function ready(view: ConjugationSetupView): ConjugationReadyView {
  if (view.status !== "ready")
    throw new Error(`expected ready, got ${view.status}`);
  return view;
}

/** A complete set of published practice sentences (one per subject) a learner may be given. */
function sentenceSet(n: number, kind: "simple" | "complex") {
  return { learningItemId: id(n), tenseCode: PRESENT, kind };
}

/** A learner with one verb in every state, in one tense. */
function everyState() {
  return {
    verbs: [
      verb(1, "hablar", "familiar_1"), // new
      verb(2, "comer", "familiar_2"), // review due
      verb(3, "vivir", "master"), // scheduled
      verb(4, "beber", "intermediate"), // mastered
      verb(5, "caminar", "familiar_1"), // eligible, no content
      verb(6, "escribir", "beginner_2"), // locked: below Familiar 1
      verb(7, "correr", null), // locked: never learned
    ],
    content: [content(1), content(2), content(3), content(4, "irregular")],
    progress: [
      progress(2, "stage_2", PAST),
      progress(3, "stage_1", IN_THREE_DAYS),
      progress(4, "mastered", null),
    ],
    // Stage 2 is practiced with simple sentences, so the item that is due has a
    // complete set of them: without one it would be waiting, not reviewable.
    sentenceSets: [sentenceSet(2, "simple")],
  };
}

function stateOf(view: ConjugationReadyView, n: number) {
  return view.verbs.find((v) => v.learningItemId === id(n))?.items[0]?.state;
}

describe("buildConjugationSetupView — locked", () => {
  it("returns only the unlock summary below the threshold, whatever data it was given", () => {
    const view = build({
      unlock: {
        qualifyingVerbCount: 4,
        requiredVerbCount: 7,
        isUnlocked: false,
      },
      ...everyState(),
    });

    expect(view).toEqual({
      status: "locked",
      unlock: {
        qualifyingVerbCount: 4,
        requiredVerbCount: 7,
        isUnlocked: false,
      },
    });
  });
});

describe("buildConjugationSetupView — item states", () => {
  it("distinguishes locked, unavailable, new, reviewable, scheduled and mastered (spec 28 §7.3)", () => {
    const view = ready(build(everyState()));

    expect(stateOf(view, 1)).toBe("new");
    expect(stateOf(view, 2)).toBe("reviewable");
    expect(stateOf(view, 3)).toBe("scheduled");
    expect(stateOf(view, 4)).toBe("mastered");
    expect(stateOf(view, 5)).toBe("unavailable");
    expect(stateOf(view, 6)).toBe("locked");
    expect(stateOf(view, 7)).toBe("locked");
  });

  it("explains what unlocks a locked verb, and how far along it is", () => {
    const view = ready(build(everyState()));
    const reason = (n: number) =>
      view.verbs.find((v) => v.learningItemId === id(n))?.lockedReason;

    expect(reason(6)).toBe(
      "Reach Familiar 1 to unlock it. Highest so far: Beginner 2.",
    );
    expect(reason(7)).toBe(
      "Learn this word, then reach Familiar 1 to unlock it.",
    );
    expect(reason(1)).toBeNull();
  });

  it("keeps a verb eligible once it has reached Familiar 1, whatever it is now", () => {
    // `highestSrsStageReached` is the high-water mark; a demotion cannot lower it.
    const view = ready(
      build({ verbs: [verb(1, "hablar", "master")], content: [content(1)] }),
    );

    expect(view.verbs[0]?.isEligible).toBe(true);
  });

  it("words a scheduled item's next review relative to now, and reports its stage", () => {
    const view = ready(build(everyState()));
    const item = view.verbs.find((v) => v.learningItemId === id(3))!.items[0]!;

    expect(item.nextReviewLabel).toBe("in 3 days");
    expect(item.stage).toBe("stage_1");
  });

  it("reports the stage only for items in the progression, and never for a locked verb", () => {
    const view = ready(
      build({
        verbs: [
          verb(1, "hablar", "familiar_1"),
          verb(2, "comer", "beginner_1"),
        ],
        content: [content(1), content(2)],
        // Progress exists for the locked verb, but it is not shown while locked.
        progress: [progress(1, "stage_3", PAST), progress(2, "stage_2", PAST)],
      }),
    );

    expect(view.verbs[0]?.items[0]?.stage).toBe("stage_3");
    expect(view.verbs[1]?.items[0]?.stage).toBeNull();
  });

  it("labels regular and irregular only where there is content", () => {
    const view = ready(build(everyState()));
    const classification = (n: number) =>
      view.verbs.find((v) => v.learningItemId === id(n))?.items[0]
        ?.classification;

    expect(classification(1)).toBe("regular");
    expect(classification(4)).toBe("irregular");
    expect(classification(5)).toBeNull();
    expect(classification(6)).toBeNull();
  });

  it("gives the page exactly the learner-facing fields of an item, and nothing internal", () => {
    const view = ready(build(everyState()));
    const item = view.verbs.find((v) => v.learningItemId === id(3))!.items[0]!;

    // Whether content exists decides what can be practiced; it is not for the page.
    expect(Object.keys(item).sort()).toEqual([
      "classification",
      "lesson",
      "nextReviewLabel",
      "stage",
      "state",
      "tenseCode",
      "tenseLabel",
    ]);
  });

  it("lists verbs in the order given (curriculum order)", () => {
    const view = ready(build(everyState()));

    expect(view.verbs.map((v) => v.infinitive)).toEqual([
      "hablar",
      "comer",
      "vivir",
      "beber",
      "caminar",
      "escribir",
      "correr",
    ]);
  });
});

describe("buildConjugationSetupView — overview", () => {
  it("counts every state and measures mastered against what is tracked", () => {
    const { overview } = ready(build(everyState()));

    expect(overview).toMatchObject({
      eligibleVerbCount: 5,
      listedVerbCount: 7,
      newCount: 1,
      reviewCount: 1,
      scheduledCount: 1,
      masteredCount: 1,
      lockedCount: 2,
      trackedCount: 4,
      overallProgressPercent: 25,
      tenseLabels: ["Present indicative"],
    });
  });

  it("has nothing to measure until some conjugation content exists", () => {
    const { overview } = ready(
      build({ verbs: [verb(1, "hablar", "familiar_1")] }),
    );

    expect(overview.trackedCount).toBe(0);
    expect(overview.overallProgressPercent).toBeNull();
    expect(overview.eligibleVerbCount).toBe(1);
  });

  it("is unchanged by the mode, tense and verb-type filters", () => {
    const base = ready(build(everyState())).overview;

    for (const params of [
      { mode: "review" as const },
      { type: "irregular" as const },
      { tense: PRESENT },
      { mode: "mastered" as const, type: "regular" as const },
    ]) {
      expect(ready(build({ ...everyState(), params })).overview).toEqual(base);
    }
  });

  it("passes the truncation flag through", () => {
    expect(
      ready(build({ ...everyState(), isVerbListTruncated: true }))
        .isVerbListTruncated,
    ).toBe(true);
  });
});

describe("buildConjugationSetupView — modes and the session preview", () => {
  const preview = (mode: ConjugationSetupParams["mode"], extra = {}) =>
    ready(build({ ...everyState(), params: { mode, ...extra } })).preview;

  it("New practices only new items", () => {
    expect(preview("new")).toMatchObject({
      newCount: 1,
      reviewCount: 0,
      masteredCount: 0,
      totalCount: 1,
      verbCount: 1,
      summary:
        "Practice 1 new conjugation from 1 verb. You'll begin with a short lesson that ends with a quiz.",
    });
  });

  it("Review practices only items that are due, never a scheduled one", () => {
    expect(preview("review")).toMatchObject({
      reviewCount: 1,
      totalCount: 1,
      summary: "Practice 1 review from 1 verb.",
    });
  });

  it("Mixed is new items and reviews together", () => {
    expect(preview("mixed")).toMatchObject({
      newCount: 1,
      reviewCount: 1,
      totalCount: 2,
      verbCount: 2,
      summary:
        "Practice 1 new conjugation and 1 review from 2 verbs. You'll begin with a short lesson that ends with a quiz.",
    });
  });

  it("Mastered practices only mastered items", () => {
    expect(preview("mastered")).toMatchObject({
      masteredCount: 1,
      totalCount: 1,
      summary: "Practice 1 mastered conjugation from 1 verb.",
    });
  });

  it("never previews locked, unavailable or scheduled items in any mode", () => {
    const view = ready(build({ ...everyState(), params: { mode: "mixed" } }));

    expect(view.preview.totalCount).toBe(2);
    // 7 verbs listed; only hablar (new) and comer (review) are practiceable.
    expect(view.verbs).toHaveLength(7);
  });

  it("offers every mode, in spec order, each with the count it would practice", () => {
    const { modes } = ready(build(everyState()));

    expect(modes.map((m) => [m.mode, m.count])).toEqual([
      ["new", 1],
      ["review", 1],
      ["specific", null],
      ["mixed", 2],
      ["mastered", 1],
    ]);
    expect(modes.find((m) => m.isActive)?.mode).toBe("new");
  });

  it("says why there is nothing to practice, per mode", () => {
    const none = { verbs: [verb(1, "hablar", "beginner_1")] };
    const summary = (mode: ConjugationSetupParams["mode"]) =>
      ready(build({ ...none, params: { mode } })).preview.summary;

    expect(summary("new")).toContain("Nothing new is ready");
    expect(summary("review")).toBe("No conjugation reviews are due right now.");
    expect(summary("mixed")).toBe(
      "Nothing is new or due for review right now.",
    );
    expect(summary("mastered")).toBe(
      "You haven't mastered any conjugations yet.",
    );
    expect(summary("specific")).toBe(
      "Tick the verbs you want to practice, then update the selection.",
    );
  });

  it("offers Start when a lesson or an exercise is ahead, and says why otherwise", () => {
    expect(preview("new")).toMatchObject({
      lessonCount: 1,
      sessionItemCount: 1,
      startHref: "/practice/conjugation/session",
      startUnavailableReason: null,
    });
    // A review has no lesson to take, but it has its exercise.
    expect(preview("review")).toMatchObject({
      lessonCount: 0,
      sessionItemCount: 1,
      startHref: "/practice/conjugation/session?mode=review",
      startUnavailableReason: null,
    });
    expect(
      ready(build({ verbs: [verb(1, "hablar", "beginner_1")] })).preview,
    ).toMatchObject({
      sessionItemCount: 0,
      startHref: null,
      startUnavailableReason:
        "There is nothing to practice with these settings.",
    });
  });

  it("offers no Start for mastered items that have no exercise of the kind chosen", () => {
    // Mastered practice is the chart unless the learner picks sentences, and a
    // verb with no published set of them has nothing to give.
    const mastered = (exercise: "chart" | "simple") =>
      ready(
        build({
          ...everyState(),
          params: { mode: "mastered", exercise },
        }),
      ).preview;

    expect(mastered("chart")).toMatchObject({
      totalCount: 1,
      startHref: "/practice/conjugation/session?mode=mastered",
    });
    expect(mastered("simple")).toMatchObject({
      totalCount: 1,
      startHref: null,
      startUnavailableReason:
        "There is nothing to practice with these settings yet.",
    });
  });

  it("pluralizes counts", () => {
    const view = ready(
      build({
        verbs: [
          verb(1, "hablar", "familiar_1"),
          verb(2, "comer", "familiar_1"),
        ],
        content: [content(1), content(2)],
      }),
    );

    expect(view.preview.summary).toBe(
      "Practice 2 new conjugations from 2 verbs. You'll begin with 2 short lessons, each ending with a quiz.",
    );
  });
});

describe("buildConjugationSetupView — filters", () => {
  it("narrows the list to one verb type, hiding verbs that have none", () => {
    const view = ready(
      build({ ...everyState(), params: { type: "irregular" } }),
    );

    expect(view.verbs.map((v) => v.infinitive)).toEqual(["beber"]);
    expect(view.unfilteredVerbCount).toBe(7);
  });

  it("keeps verbs without content out of a regular-only or irregular-only list", () => {
    const view = ready(build({ ...everyState(), params: { type: "regular" } }));

    expect(view.verbs.map((v) => v.infinitive)).toEqual([
      "hablar",
      "comer",
      "vivir",
    ]);
  });

  it("shows everything under all verb types", () => {
    expect(ready(build(everyState())).verbs).toHaveLength(7);
  });

  it("filters the preview too, not just the list", () => {
    const view = ready(
      build({ ...everyState(), params: { mode: "mixed", type: "irregular" } }),
    );

    expect(view.preview.totalCount).toBe(0);
    expect(view.preview.summary).toContain(
      "Try a different tense or verb type.",
    );
  });

  it("treats a tense the language does not offer as no tense filter", () => {
    const view = ready(
      build({ ...everyState(), params: { tense: "preterite" } }),
    );

    expect(view.params.tense).toBe("all");
    expect(view.verbs).toHaveLength(7);
  });

  it("applies a real tense filter", () => {
    const view = ready(build({ ...everyState(), params: { tense: PRESENT } }));

    expect(view.params.tense).toBe(PRESENT);
    expect(view.verbs).toHaveLength(7);
  });

  it("offers no tense filter while the language has a single tense", () => {
    expect(ready(build(everyState())).tenseOptions).toEqual([]);
  });

  it("offers a tense filter once the language has more than one", () => {
    const config = {
      ...CONFIG,
      tenses: [...CONFIG.tenses, { code: "future", label: "Future" }],
    };
    const view = ready(
      build({ ...everyState(), config, params: { tense: "future" } }),
    );

    expect(view.tenseOptions.map((o) => [o.value, o.isActive])).toEqual([
      ["all", false],
      [PRESENT, false],
      ["future", true],
    ]);
    // Every verb still lists one item per shown tense.
    expect(view.verbs[0]?.items.map((i) => i.tenseCode)).toEqual(["future"]);
  });

  it("offers the three verb types, marking the active one", () => {
    const view = ready(build({ ...everyState(), params: { type: "regular" } }));

    expect(view.typeOptions.map((o) => [o.value, o.isActive])).toEqual([
      ["all", false],
      ["regular", true],
      ["irregular", false],
    ]);
  });

  it("builds links that keep the other filters and leave out defaults", () => {
    const view = ready(
      build({ ...everyState(), params: { mode: "review", type: "regular" } }),
    );
    const href = (mode: string) =>
      view.modes.find((m) => m.mode === mode)?.href;

    expect(href("new")).toBe("/practice/conjugation?type=regular");
    expect(href("mixed")).toBe("/practice/conjugation?mode=mixed&type=regular");
    expect(view.typeOptions.find((o) => o.value === "all")?.href).toBe(
      "/practice/conjugation?mode=review",
    );
  });
});

describe("buildConjugationSetupView — Specific mode selection (spec 28 §7.2)", () => {
  const specific = (
    verbIds: string[],
    extra: Partial<ConjugationSetupParams> = {},
  ) =>
    ready(
      build({
        ...everyState(),
        params: { mode: "specific", verbIds, ...extra },
      }),
    );

  it("makes only verbs with something to practice now selectable", () => {
    const view = specific([]);
    const selectable = (n: number) =>
      view.verbs.find((v) => v.learningItemId === id(n))?.isSelectable;

    expect(selectable(1)).toBe(true); // new
    expect(selectable(2)).toBe(true); // review due
    expect(selectable(4)).toBe(true); // mastered
    expect(selectable(3)).toBe(false); // scheduled: not due, SRS not bypassed
    expect(selectable(5)).toBe(false); // no content
    expect(selectable(6)).toBe(false); // locked
    expect(selectable(7)).toBe(false); // locked
  });

  it("previews exactly the ticked verbs", () => {
    const view = specific([id(1), id(2), id(4)]);

    expect(view.preview).toMatchObject({
      newCount: 1,
      reviewCount: 1,
      masteredCount: 1,
      totalCount: 3,
      verbCount: 3,
      summary:
        "Practice 1 new conjugation, 1 review, and 1 mastered conjugation from 3 verbs. You'll begin with a short lesson that ends with a quiz.",
    });
    expect(
      view.verbs.filter((v) => v.isSelected).map((v) => v.infinitive),
    ).toEqual(["hablar", "comer", "beber"]);
  });

  it("ignores a ticked locked verb: a locked verb can never be selected, even by editing the URL", () => {
    const view = specific([id(6), id(7)]);

    expect(view.verbs.some((v) => v.isSelected)).toBe(false);
    expect(view.preview.totalCount).toBe(0);
    expect(view.preview.summary).toBe(
      "The ticked verbs can't be practiced right now.",
    );
  });

  it("ignores a ticked verb with nothing due, so manual selection cannot bypass the schedule", () => {
    const view = specific([id(3)]);

    expect(view.verbs.find((v) => v.learningItemId === id(3))?.isSelected).toBe(
      false,
    );
    expect(view.preview.totalCount).toBe(0);
  });

  it("ignores a ticked verb with no content", () => {
    expect(specific([id(5)]).preview.totalCount).toBe(0);
  });

  it("ignores an id that is not one of the learner's verbs", () => {
    const view = specific([id(999)]);

    expect(view.verbs.some((v) => v.isSelected)).toBe(false);
    expect(view.preview.totalCount).toBe(0);
  });

  it("practices only the permitted part of a mixed selection", () => {
    const view = specific([id(1), id(6), id(3), id(999)]);

    expect(
      view.verbs.filter((v) => v.isSelected).map((v) => v.infinitive),
    ).toEqual(["hablar"]);
    expect(view.preview.totalCount).toBe(1);
  });

  it("ignores ticked verbs in every other mode", () => {
    const view = ready(
      build({
        ...everyState(),
        params: { mode: "new", verbIds: [id(1), id(2)] },
      }),
    );

    expect(view.verbs.some((v) => v.isSelected || v.isSelectable)).toBe(false);
    expect(view.preview.totalCount).toBe(1);
  });

  it("asks for a selection only when nothing was ticked at all", () => {
    expect(specific([]).preview.summary).toBe(
      "Tick the verbs you want to practice, then update the selection.",
    );
    expect(specific([id(3)]).preview.summary).toBe(
      "The ticked verbs can't be practiced right now.",
    );
  });

  it("carries the ticked verbs in Specific mode's own link and every filter link", () => {
    const view = specific([id(1)], { type: "regular" });

    expect(view.modes.find((m) => m.mode === "specific")?.href).toBe(
      `/practice/conjugation?mode=specific&type=regular&verb=${id(1)}`,
    );
    expect(view.typeOptions.find((o) => o.value === "irregular")?.href).toBe(
      `/practice/conjugation?mode=specific&type=irregular&verb=${id(1)}`,
    );
  });

  it("does not offer the checkbox for content that was withdrawn after mastery", () => {
    const view = ready(
      build({
        verbs: [verb(1, "hablar", "master")],
        content: [], // withdrawn
        progress: [progress(1, "mastered", null)],
        params: { mode: "specific", verbIds: [id(1)] },
      }),
    );

    expect(view.verbs[0]?.items[0]?.state).toBe("mastered");
    expect(view.verbs[0]?.isSelectable).toBe(false);
    expect(view.preview.totalCount).toBe(0);
    // And the Mastered mode cannot practice it either.
    expect(
      ready(
        build({
          verbs: [verb(1, "hablar", "master")],
          progress: [progress(1, "mastered", null)],
          params: { mode: "mastered" },
        }),
      ).preview.totalCount,
    ).toBe(0);
  });
});

describe("buildConjugationSetupView — empty and edge cases", () => {
  it("lists nothing, truthfully, for an unlocked learner with no verbs in view", () => {
    const view = ready(build());

    expect(view.verbs).toEqual([]);
    expect(view.unfilteredVerbCount).toBe(0);
    expect(view.overview.listedVerbCount).toBe(0);
  });

  it("is deterministic for a fixed clock", () => {
    expect(build(everyState())).toEqual(build(everyState()));
  });

  it("does not mutate its input", () => {
    const input = everyState();
    const snapshot = JSON.stringify(input);
    build(input);

    expect(JSON.stringify(input)).toBe(snapshot);
  });
});

describe("buildConjugationSetupView — lessons before first practice", () => {
  const twoAr = {
    verbs: [
      verb(1, "hablar", "familiar_1"),
      verb(2, "caminar", "familiar_1"),
      verb(3, "comer", "familiar_1"),
    ],
    content: [content(1), content(2), content(3)],
  };
  const states = (view: ConjugationReadyView) =>
    view.verbs.map((v) => v.items[0]!.state);

  it("holds an item back as unavailable while no lesson can teach it", () => {
    const view = ready(
      build({ ...twoAr, lessons: { published: [], completed: [] } }),
    );

    expect(states(view)).toEqual(["unavailable", "unavailable", "unavailable"]);
    expect(view.preview).toMatchObject({
      totalCount: 0,
      lessonCount: 0,
      startHref: null,
    });
  });

  it("makes items new once their lesson is published, and says it comes first", () => {
    const view = ready(
      build({
        ...twoAr,
        lessons: { published: [sharedLesson("ar")], completed: [] },
      }),
    );

    expect(states(view)).toEqual(["new", "new", "unavailable"]);
    expect(view.verbs.map((v) => v.items[0]!.lesson)).toEqual([
      "needed",
      "needed",
      null,
    ]);
  });

  it("counts a lesson that several items share once", () => {
    const view = ready(
      build({
        ...twoAr,
        lessons: { published: [sharedLesson("ar")], completed: [] },
      }),
    );

    expect(view.preview.newCount).toBe(2);
    expect(view.preview.lessonCount).toBe(1);
  });

  it("treats a completed lesson as done, even when it has since been withdrawn", () => {
    const view = ready(
      build({
        ...twoAr,
        lessons: { published: [], completed: [sharedLesson("ar")] },
      }),
    );

    expect(states(view)).toEqual(["new", "new", "unavailable"]);
    expect(view.verbs.map((v) => v.items[0]!.lesson)).toEqual([
      "done",
      "done",
      null,
    ]);
  });

  it("offers Start for the practice once every lesson is done, with no lesson in front of it", () => {
    const view = ready(
      build({
        ...twoAr,
        lessons: {
          published: [sharedLesson("ar"), sharedLesson("er")],
          completed: [sharedLesson("ar"), sharedLesson("er")],
        },
      }),
    );

    // No lesson is left, so what Start leads to is each new verb's first chart.
    expect(view.preview).toMatchObject({
      newCount: 3,
      lessonCount: 0,
      sessionItemCount: 3,
      startHref: "/practice/conjugation/session",
      startUnavailableReason: null,
    });
    expect(view.preview.summary).not.toContain("lesson");
  });

  it("gives a verb an administrator classified irregular its own lesson, whatever its ending", () => {
    const tener = {
      verbs: [verb(1, "tener", "familiar_1")],
      content: [content(1, "irregular")],
    };
    // The -er pattern's lesson does not teach it.
    expect(
      states(
        ready(
          build({
            ...tener,
            lessons: { published: [sharedLesson("er")], completed: [] },
          }),
        ),
      ),
    ).toEqual(["unavailable"]);
    // Its own does.
    expect(
      states(
        ready(
          build({
            ...tener,
            lessons: { published: [irregularLesson(1)], completed: [] },
          }),
        ),
      ),
    ).toEqual(["new"]);
  });

  it("never lets a missing lesson take away an item already in the progression", () => {
    const view = ready(
      build({
        verbs: [verb(1, "hablar", "familiar_2"), verb(2, "comer", "master")],
        content: [content(1), content(2)],
        progress: [progress(1, "stage_1", PAST), progress(2, "mastered", null)],
        lessons: { published: [], completed: [] },
      }),
    );

    expect(states(view)).toEqual(["reviewable", "mastered"]);
    expect(view.verbs.map((v) => v.items[0]!.lesson)).toEqual([null, null]);
  });

  it("starts the session at the filters the learner chose", () => {
    const view = ready(
      build({ ...twoAr, params: { mode: "mixed", type: "regular" } }),
    );

    expect(view.preview.startHref).toBe(
      "/practice/conjugation/session?mode=mixed&type=regular",
    );
  });

  it("starts a Specific session with exactly the ticked verbs", () => {
    const view = ready(
      build({ ...twoAr, params: { mode: "specific", verbIds: [id(1)] } }),
    );

    expect(view.preview.startHref).toBe(
      `/practice/conjugation/session?mode=specific&verb=${id(1)}`,
    );
    expect(view.preview.lessonCount).toBe(1);
  });

  describe("lessons to read again", () => {
    it("lists a completed lesson that is still published, with a link", () => {
      const view = ready(
        build({
          ...twoAr,
          lessons: {
            published: [sharedLesson("ar"), irregularLesson(1)],
            completed: [sharedLesson("ar")],
          },
        }),
      );

      expect(view.replayLessons).toEqual([
        {
          key: "ar",
          tenseCode: PRESENT,
          title: "Regular -AR verbs · Present indicative",
          href: "/practice/conjugation/lessons/ar?tense=present_indicative",
        },
      ]);
    });

    it("leaves out a lesson that was never completed, and one that has been withdrawn", () => {
      const view = ready(
        build({
          ...twoAr,
          lessons: {
            published: [sharedLesson("ar")],
            completed: [sharedLesson("er")],
          },
        }),
      );

      expect(view.replayLessons).toEqual([]);
    });

    it("titles a verb's own lesson by the verb, after the shared lessons, in teaching order", () => {
      const view = ready(
        build({
          verbs: [
            verb(1, "tener", "familiar_1"),
            verb(2, "hablar", "familiar_1"),
          ],
          content: [content(1, "irregular"), content(2)],
          lessons: {
            published: [irregularLesson(1), sharedLesson("ar")],
            completed: [irregularLesson(1), sharedLesson("ar")],
          },
        }),
      );

      expect(view.replayLessons.map((lesson) => lesson.title)).toEqual([
        "Regular -AR verbs · Present indicative",
        "tener (irregular) · Present indicative",
      ]);
      expect(view.replayLessons[1]!.href).toBe(
        `/practice/conjugation/lessons/${id(1)}?tense=present_indicative`,
      );
    });

    it("is not narrowed by the filters", () => {
      const view = ready(
        build({
          ...twoAr,
          params: { type: "irregular" },
          lessons: {
            published: [sharedLesson("ar")],
            completed: [sharedLesson("ar")],
          },
        }),
      );

      expect(view.replayLessons).toHaveLength(1);
    });
  });
});

describe("planConjugationLessonSession", () => {
  const plan = (overrides: Parameters<typeof input>[0]) =>
    planConjugationLessonSession(input(overrides));
  const keysOf = (entries: ReturnType<typeof plan>) =>
    entries.map((entry) =>
      entry.ref.address.kind === "shared"
        ? `shared:${entry.ref.address.groupCode}`
        : `irregular:${entry.ref.address.learningItemId}`,
    );

  it("plans each lesson once, in the order the learner met the verbs", () => {
    const entries = plan({
      verbs: [
        verb(1, "comer", "familiar_1", 1),
        verb(2, "hablar", "familiar_1", 1),
        verb(3, "caminar", "familiar_1", 2),
        verb(4, "tener", "familiar_1", 3),
      ],
      content: [content(1), content(2), content(3), content(4, "irregular")],
    });

    expect(keysOf(entries)).toEqual([
      "shared:er",
      "shared:ar",
      `irregular:${id(4)}`,
    ]);
  });

  it("teaches a shared lesson with the earliest regular verb of its group the learner is eligible for", () => {
    const entries = plan({
      verbs: [
        verb(1, "leer", "beginner_1", 1), // not eligible yet
        verb(2, "comer", "familiar_1", 1),
        verb(3, "beber", "familiar_1", 2),
      ],
      content: [content(1), content(2), content(3)],
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]!.teachingVerb).toMatchObject({
      learningItemId: id(2),
      infinitive: "comer",
    });
  });

  it("does not teach a shared lesson with a verb classified irregular, even if it ends in the same letters", () => {
    const entries = plan({
      verbs: [
        verb(1, "tener", "familiar_1", 1),
        verb(2, "comer", "familiar_1", 2),
      ],
      content: [content(1, "irregular"), content(2)],
    });

    const shared = entries.find((entry) => entry.ref.address.kind === "shared");
    expect(shared?.teachingVerb.learningItemId).toBe(id(2));
  });

  it("teaches an irregular lesson with its own verb", () => {
    const entries = plan({
      verbs: [verb(1, "tener", "familiar_1")],
      content: [content(1, "irregular")],
    });

    expect(entries[0]!.teachingVerb.learningItemId).toBe(id(1));
  });

  it("follows the same filters as the preview: only what the chosen mode would practice", () => {
    const verbs = [
      verb(1, "hablar", "familiar_1"),
      verb(2, "comer", "familiar_2"),
    ];
    const entries = plan({
      verbs,
      content: [content(1), content(2)],
      progress: [progress(2, "stage_1", PAST)],
      params: { mode: "review" },
    });

    // Comer is a review, hablar a new item; the review mode has no lesson ahead.
    expect(entries).toEqual([]);
    expect(
      keysOf(
        plan({
          verbs,
          content: [content(1), content(2)],
          progress: [progress(2, "stage_1", PAST)],
          params: { mode: "mixed" },
        }),
      ),
    ).toEqual(["shared:ar"]);
  });

  it("plans nothing for a learner who has not unlocked Grammar Practice, or for a lesson already done", () => {
    const locked = {
      qualifyingVerbCount: 1,
      requiredVerbCount: 7,
      isUnlocked: false,
    };
    const verbs = [verb(1, "hablar", "familiar_1")];
    expect(plan({ unlock: locked, verbs, content: [content(1)] })).toEqual([]);
    expect(
      plan({
        verbs,
        content: [content(1)],
        lessons: {
          published: [sharedLesson("ar")],
          completed: [sharedLesson("ar")],
        },
      }),
    ).toEqual([]);
  });
});

describe("buildConjugationSetupView — exercises (spec 28 Unit 5)", () => {
  const OLDER = new Date("2026-10-18T12:00:00.000Z");
  /** Two verbs at Stage 3 and due. Only `comer` has the complex sentences Stage 3 is practiced with. */
  const dueAtStageThree = {
    verbs: [verb(1, "hablar", "familiar_1"), verb(2, "comer", "familiar_1")],
    content: [content(1), content(2)],
    progress: [progress(1, "stage_3", PAST), progress(2, "stage_3", PAST)],
    sentenceSets: [sentenceSet(2, "complex")],
  };

  it("holds an item whose next stage has no sentences at its stage, as waiting — never practiced, never skipped", () => {
    const view = ready(
      build({ ...dueAtStageThree, params: { mode: "review" } }),
    );

    expect(stateOf(view, 1)).toBe("waiting");
    expect(stateOf(view, 2)).toBe("reviewable");
    expect(view.overview).toMatchObject({
      waitingCount: 1,
      reviewCount: 1,
      trackedCount: 2,
    });
    // It keeps its stage, and a session practices only what can be practiced.
    expect(view.verbs[0]!.items[0]).toMatchObject({ stage: "stage_3" });
    expect(view.preview).toMatchObject({ reviewCount: 1, totalCount: 1 });
  });

  it("plans the exercise each item is due for: the chart for a new item, the sentences its stage asks for for a review", () => {
    const steps = planConjugationExerciseSession(
      input({
        ...dueAtStageThree,
        verbs: [verb(3, "vivir", "familiar_1"), ...dueAtStageThree.verbs],
        content: [content(3), ...dueAtStageThree.content],
        // `vivir` is new and its lesson is done; the two others are due.
        lessons: {
          published: [
            sharedLesson("ir"),
            sharedLesson("ar"),
            sharedLesson("er"),
          ],
          completed: [sharedLesson("ir")],
        },
        params: { mode: "mixed" },
      }),
    );

    // Due items first (oldest first, then curriculum order), then new ones.
    expect(steps.map((step) => [step.learningItemId, step.kind])).toEqual([
      [id(2), "complex"],
      [id(3), "chart"],
    ]);
    expect(steps.every((step) => !step.isSupplemental)).toBe(true);
  });

  it("practices a new item only after its lesson, and Mastered items as supplemental practice", () => {
    const newItem = {
      verbs: [verb(1, "hablar", "familiar_1")],
      content: [content(1)],
    };
    // Its lesson is still ahead, so there is no exercise yet.
    expect(planConjugationExerciseSession(input(newItem))).toEqual([]);

    const mastered = planConjugationExerciseSession(
      input({
        ...newItem,
        progress: [progress(1, "mastered", null)],
        params: { mode: "mastered" },
      }),
    );
    expect(mastered).toHaveLength(1);
    expect(mastered[0]).toMatchObject({ kind: "chart", isSupplemental: true });
  });

  it("cuts a session to the size the learner chose, and says how many will wait", () => {
    const AR_VERBS = [
      "hablar",
      "cantar",
      "bailar",
      "nadar",
      "pintar",
      "saltar",
      "mirar",
    ];
    const seven = Array.from({ length: 7 }, (_, index) => index + 1);
    const view = ready(
      build({
        verbs: seven.map((n) => verb(n, AR_VERBS[n - 1]!, "familiar_1")),
        content: seven.map((n) => content(n)),
        // Every lesson is done, so only the cut is being tested.
        lessons: {
          published: [sharedLesson("ar")],
          completed: [sharedLesson("ar")],
        },
        params: { mode: "new", size: 5 },
      }),
    );

    expect(view.preview).toMatchObject({ totalCount: 7, sessionItemCount: 5 });
    expect(view.preview.summary).toContain(
      "2 more conjugations will wait for a later session.",
    );
  });

  it("offers the session sizes, and what Mastered items are practiced with only where they can be chosen", () => {
    const options = (params: Partial<ConjugationSetupParams>) =>
      ready(build({ ...everyState(), params }));
    const summary = (list: readonly { label: string; isActive: boolean }[]) =>
      list.map((option) => [option.label, option.isActive]);

    expect(summary(options({ mode: "new" }).sizeOptions)).toEqual([
      ["5 items", false],
      ["10 items", true],
      ["20 items", false],
    ]);
    expect(options({ mode: "new" }).exerciseOptions).toEqual([]);
    expect(options({ mode: "review" }).exerciseOptions).toEqual([]);

    expect(
      summary(
        options({ mode: "mastered", size: 20, exercise: "simple" })
          .exerciseOptions,
      ),
    ).toEqual([
      ["Chart", false],
      ["Simple sentences", true],
      ["Complex sentences", false],
      ["All three", false],
    ]);
    expect(
      summary(options({ mode: "specific", size: 20 }).sizeOptions),
    ).toEqual([
      ["5 items", false],
      ["10 items", false],
      ["20 items", true],
    ]);
  });

  it("resolves every item from the same rules the page uses, so a start cannot disagree with what was offered", () => {
    const resolved = resolveConjugationItems(
      input({
        ...dueAtStageThree,
        progress: [progress(1, "stage_3", OLDER), progress(2, "stage_3", PAST)],
      }),
    );
    const byId = Object.fromEntries(
      resolved.map((item) => [item.learningItemId, item]),
    );

    expect(byId[id(1)]).toMatchObject({ state: "waiting", stage: "stage_3" });
    expect(byId[id(2)]).toMatchObject({
      state: "reviewable",
      stage: "stage_3",
    });
    expect([...byId[id(2)]!.sentenceKinds]).toEqual(["complex"]);
  });
});
