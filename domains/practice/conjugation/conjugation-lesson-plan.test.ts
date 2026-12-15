import { describe, expect, it } from "vitest";

import {
  getConjugationConfig,
  type ConjugationLessonIdentity,
} from "@/domains/curriculum/conjugation";

import {
  buildLessonSets,
  chooseTeachingVerb,
  lessonRefFromIdentity,
  lessonRefKey,
  planPendingLessons,
  resolveLessonRef,
  resolveLessonStanding,
} from "./conjugation-lesson-plan";
import type {
  ConjugationContentEntry,
  ConjugationVerbCandidate,
} from "./conjugation-types";

const CONFIG = getConjugationConfig("es-MX")!;
const PRESENT = "present_indicative";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function verb(
  n: number,
  infinitive: string,
  stage: ConjugationVerbCandidate["highestSrsStageReached"] = "familiar_1",
): ConjugationVerbCandidate {
  return {
    learningItemId: id(n),
    infinitive,
    meaning: `to ${infinitive}`,
    levelNumber: 1,
    highestSrsStageReached: stage,
  };
}

const content = (
  n: number,
  classification: ConjugationContentEntry["classification"] = "regular",
): ConjugationContentEntry => ({
  learningItemId: id(n),
  tenseCode: PRESENT,
  classification,
});

const shared = (groupCode: string): ConjugationLessonIdentity => ({
  lessonId: `s-${groupCode}`,
  kind: "shared",
  tenseCode: PRESENT,
  groupCode,
  learningItemId: null,
});
const irregular = (n: number): ConjugationLessonIdentity => ({
  lessonId: `i-${n}`,
  kind: "irregular",
  tenseCode: PRESENT,
  groupCode: null,
  learningItemId: id(n),
});

const sharedRef = (groupCode: string) => ({
  address: { kind: "shared" as const, groupCode },
  tenseCode: PRESENT,
});
const irregularRef = (n: number) => ({
  address: { kind: "irregular" as const, learningItemId: id(n) },
  tenseCode: PRESENT,
});

describe("lessonRefKey", () => {
  it("tells a shared lesson, an irregular lesson and another tense apart", () => {
    const keys = [
      lessonRefKey(sharedRef("ar")),
      lessonRefKey(sharedRef("er")),
      lessonRefKey(irregularRef(1)),
      lessonRefKey({ ...sharedRef("ar"), tenseCode: "preterite" }),
    ];
    expect(new Set(keys).size).toBe(4);
  });
});

describe("lessonRefFromIdentity", () => {
  it("addresses a shared lesson by its group and an irregular one by its verb", () => {
    expect(lessonRefFromIdentity(shared("ar"))).toEqual(sharedRef("ar"));
    expect(lessonRefFromIdentity(irregular(3))).toEqual(irregularRef(3));
  });

  it("refuses a row too incomplete to address", () => {
    expect(
      lessonRefFromIdentity({ ...shared("ar"), groupCode: null }),
    ).toBeNull();
    expect(
      lessonRefFromIdentity({ ...irregular(1), learningItemId: null }),
    ).toBeNull();
  });
});

describe("resolveLessonRef", () => {
  const resolve = (
    infinitive: string,
    classification: "regular" | "irregular",
  ) =>
    resolveLessonRef({
      config: CONFIG,
      verb: { learningItemId: id(1), infinitive },
      tenseCode: PRESENT,
      classification,
    });

  it("gives a regular verb the lesson for its infinitive's group", () => {
    expect(resolve("hablar", "regular")).toEqual(sharedRef("ar"));
    expect(resolve("comer", "regular")).toEqual(sharedRef("er"));
    expect(resolve("vivir", "regular")).toEqual(sharedRef("ir"));
  });

  it("puts a reflexive verb in its base verb's group", () => {
    expect(resolve("levantarse", "regular")).toEqual(sharedRef("ar"));
  });

  it("gives a verb classified irregular its own lesson, whatever its ending", () => {
    expect(resolve("tener", "irregular")).toEqual(irregularRef(1));
    expect(resolve("hablar", "irregular")).toEqual(irregularRef(1));
  });

  it("gives a regular verb with no group no lesson at all", () => {
    expect(resolve("dar de baja", "regular")).toBeNull();
    expect(resolve("sí", "regular")).toBeNull();
  });
});

describe("resolveLessonStanding", () => {
  const sets = buildLessonSets({
    published: [shared("ar"), irregular(1)],
    completed: [shared("er"), irregular(1)],
  });

  it("is needed for a published lesson the learner has not completed", () => {
    expect(resolveLessonStanding(sharedRef("ar"), sets)).toBe("needed");
  });

  it("is done for a completed lesson, whether or not it is still published", () => {
    expect(resolveLessonStanding(sharedRef("er"), sets)).toBe("done");
    expect(resolveLessonStanding(irregularRef(1), sets)).toBe("done");
  });

  it("is not ready when no lesson is published and none was completed", () => {
    expect(resolveLessonStanding(sharedRef("ir"), sets)).toBe("not_ready");
    expect(resolveLessonStanding(null, sets)).toBe("not_ready");
  });

  it("ignores a stored lesson too incomplete to address", () => {
    const odd = buildLessonSets({
      published: [{ ...shared("ar"), groupCode: null }],
      completed: [],
    });
    expect(resolveLessonStanding(sharedRef("ar"), odd)).toBe("not_ready");
  });
});

describe("chooseTeachingVerb", () => {
  it("is the earliest eligible regular verb of the group, in the order given", () => {
    const verbs = [
      verb(1, "leer", "beginner_2"), // not eligible
      verb(2, "comer"),
      verb(3, "beber"),
    ];
    expect(
      chooseTeachingVerb({
        config: CONFIG,
        ref: sharedRef("er"),
        verbs,
        content: [content(1), content(2), content(3)],
      }),
    ).toEqual({
      learningItemId: id(2),
      infinitive: "comer",
      meaning: "to comer",
    });
  });

  it("skips a verb with no published content for the tense", () => {
    expect(
      chooseTeachingVerb({
        config: CONFIG,
        ref: sharedRef("ar"),
        verbs: [verb(1, "hablar"), verb(2, "caminar")],
        content: [content(2)],
      })?.learningItemId,
    ).toBe(id(2));
  });

  it("never teaches a regular pattern with a verb classified irregular", () => {
    expect(
      chooseTeachingVerb({
        config: CONFIG,
        ref: sharedRef("er"),
        verbs: [verb(1, "tener"), verb(2, "comer")],
        content: [content(1, "irregular"), content(2)],
      })?.learningItemId,
    ).toBe(id(2));
  });

  it("teaches an irregular lesson with its own verb, and only when it is eligible", () => {
    const verbs = [verb(1, "tener")];
    expect(
      chooseTeachingVerb({
        config: CONFIG,
        ref: irregularRef(1),
        verbs,
        content: [content(1, "irregular")],
      })?.learningItemId,
    ).toBe(id(1));
    expect(
      chooseTeachingVerb({
        config: CONFIG,
        ref: irregularRef(1),
        verbs: [verb(1, "tener", "beginner_1")],
        content: [content(1, "irregular")],
      }),
    ).toBeNull();
  });

  it("is null when no verb can teach the lesson", () => {
    expect(
      chooseTeachingVerb({
        config: CONFIG,
        ref: sharedRef("ir"),
        verbs: [verb(1, "hablar")],
        content: [content(1)],
      }),
    ).toBeNull();
  });
});

describe("planPendingLessons", () => {
  it("lists each lesson once, in the order the pool first needs it", () => {
    const plan = planPendingLessons({
      config: CONFIG,
      needed: [
        sharedRef("er"),
        sharedRef("ar"),
        sharedRef("er"),
        irregularRef(4),
        sharedRef("ar"),
      ],
      verbs: [
        verb(1, "comer"),
        verb(2, "hablar"),
        verb(3, "beber"),
        verb(4, "tener"),
      ],
      content: [content(1), content(2), content(3), content(4, "irregular")],
    });

    expect(plan.map((entry) => lessonRefKey(entry.ref))).toEqual([
      lessonRefKey(sharedRef("er")),
      lessonRefKey(sharedRef("ar")),
      lessonRefKey(irregularRef(4)),
    ]);
    expect(plan.map((entry) => entry.teachingVerb.infinitive)).toEqual([
      "comer",
      "hablar",
      "tener",
    ]);
  });

  it("omits a lesson it cannot teach rather than failing the plan", () => {
    expect(
      planPendingLessons({
        config: CONFIG,
        needed: [sharedRef("ir")],
        verbs: [verb(1, "hablar")],
        content: [content(1)],
      }),
    ).toEqual([]);
  });
});
