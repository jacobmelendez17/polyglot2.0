import { describe, expect, it } from "vitest";

import {
  EMPTY_CONJUGATION_LESSON_CONTENT,
  getConjugationConfig,
  type ConjugationLessonContent,
} from "@/domains/curriculum/conjugation";

import type { ConjugationLessonRef } from "./conjugation-lesson-plan";
import {
  buildLessonStudyView,
  describeLessonRef,
} from "./conjugation-lesson-view";

const CONFIG = getConjugationConfig("es-MX")!;
const PRESENT = "present_indicative";

const HABLAR = {
  yo: { form: "hablo" },
  nosotros: { form: "hablamos" },
  tu: { form: "hablas" },
  ustedes: { form: "hablan" },
  el: { form: "habla" },
  ellos: { form: "hablan" },
};
const TENER = {
  yo: { form: "tengo" },
  nosotros: { form: "tenemos" },
  tu: { form: "tienes" },
  ustedes: { form: "tienen" },
  el: { form: "tiene" },
  ellos: { form: "tienen" },
};

const CONTENT: ConjugationLessonContent = {
  ...EMPTY_CONJUGATION_LESSON_CONTENT,
  tenseUsage: "For what is true now.",
  explanation: "Drop -ar and add the ending.",
  examples: [{ sentence: "Yo hablo.", translation: "I speak." }],
};

const sharedRef: ConjugationLessonRef = {
  address: { kind: "shared", groupCode: "ar" },
  tenseCode: PRESENT,
};
const irregularRef: ConjugationLessonRef = {
  address: { kind: "irregular", learningItemId: "verb-1" },
  tenseCode: PRESENT,
};

describe("describeLessonRef", () => {
  it("names a shared lesson from configuration and an irregular one by its verb", () => {
    expect(
      describeLessonRef({ config: CONFIG, ref: sharedRef, infinitive: null }),
    ).toBe("Regular -AR verbs · Present indicative");
    expect(
      describeLessonRef({
        config: CONFIG,
        ref: irregularRef,
        infinitive: "tener",
      }),
    ).toBe("tener (irregular) · Present indicative");
  });

  it("cannot name a verb's lesson without the verb", () => {
    expect(
      describeLessonRef({
        config: CONFIG,
        ref: irregularRef,
        infinitive: null,
      }),
    ).toBeNull();
  });
});

describe("buildLessonStudyView", () => {
  it("shows a shared lesson with the endings and the example verb's chart, split at the stem", () => {
    const view = buildLessonStudyView({
      config: CONFIG,
      ref: sharedRef,
      content: CONTENT,
      verb: { infinitive: "hablar", meaning: "to speak", forms: HABLAR },
    })!;

    expect(view).toMatchObject({
      kind: "shared",
      title: "Regular -AR verbs · Present indicative",
      tenseLabel: "Present indicative",
      groupLabel: "-AR",
      verb: { infinitive: "hablar", meaning: "to speak" },
      content: CONTENT,
    });
    expect(view.endings?.find((e) => e.subjectCode === "yo")?.ending).toBe("o");
    expect(view.chart?.map((row) => row.subjectCode)).toEqual([
      "yo",
      "nosotros",
      "tu",
      "ustedes",
      "el",
      "ellos",
    ]);
    expect(view.chart?.[0]).toMatchObject({
      form: "hablo",
      breakdown: {
        lead: "",
        stem: "habl",
        ending: "o",
        followsRegularPattern: true,
      },
    });
  });

  it("marks where an irregular verb's forms depart from the regular pattern", () => {
    const view = buildLessonStudyView({
      config: CONFIG,
      ref: irregularRef,
      content: CONTENT,
      verb: { infinitive: "tener", meaning: "to have", forms: TENER },
    })!;

    expect(view).toMatchObject({
      kind: "irregular",
      title: "tener (irregular) · Present indicative",
      groupLabel: null,
      endings: null,
    });
    const departs = view.chart?.filter(
      (row) => row.breakdown && !row.breakdown.followsRegularPattern,
    );
    expect(departs?.map((row) => row.subjectCode)).toEqual(
      expect.arrayContaining(["yo", "tu", "el"]),
    );
    expect(
      view.chart?.find((row) => row.subjectCode === "nosotros")?.breakdown,
    ).toMatchObject({ followsRegularPattern: true });
  });

  it("shows a lesson's text alone when there is no verb to illustrate it", () => {
    const view = buildLessonStudyView({
      config: CONFIG,
      ref: sharedRef,
      content: CONTENT,
      verb: null,
    })!;

    expect(view.chart).toBeNull();
    expect(view.verb).toBeNull();
    expect(view.endings).not.toBeNull();
    expect(view.content).toBe(CONTENT);
  });

  it("leaves out any subject the verb has no form for rather than inventing one", () => {
    const { ellos: _omitted, ...fiveForms } = HABLAR;
    void _omitted;
    const view = buildLessonStudyView({
      config: CONFIG,
      ref: sharedRef,
      content: CONTENT,
      verb: { infinitive: "hablar", meaning: "to speak", forms: fiveForms },
    })!;

    expect(view.chart).toHaveLength(5);
  });

  it("is null for a lesson the language does not have", () => {
    expect(
      buildLessonStudyView({
        config: CONFIG,
        ref: { ...sharedRef, tenseCode: "preterite" },
        content: CONTENT,
        verb: null,
      }),
    ).toBeNull();
    expect(
      buildLessonStudyView({
        config: CONFIG,
        ref: {
          address: { kind: "shared", groupCode: "xx" },
          tenseCode: PRESENT,
        },
        content: CONTENT,
        verb: null,
      }),
    ).toBeNull();
  });
});
