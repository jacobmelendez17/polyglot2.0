import { describe, expect, it } from "vitest";

import {
  findConjugationTense,
  getConjugationConfig,
  isVerbPartOfSpeech,
} from "./conjugation-config";

describe("getConjugationConfig", () => {
  it("configures Mexican Spanish with the six subjects of spec 28 §10.1 and no vosotros", () => {
    const config = getConjugationConfig("es-MX");

    expect(config?.subjects.map((subject) => subject.label)).toEqual([
      "yo",
      "nosotros / nosotras",
      "tú",
      "ustedes",
      "él / ella / usted",
      "ellos / ellas",
    ]);
    expect(config?.subjects.map((subject) => subject.code)).not.toContain(
      "vosotros",
    );
  });

  it("gives every subject and tense a distinct stable code", () => {
    const config = getConjugationConfig("es-MX")!;

    expect(new Set(config.subjects.map((s) => s.code)).size).toBe(
      config.subjects.length,
    );
    expect(new Set(config.tenses.map((t) => t.code)).size).toBe(
      config.tenses.length,
    );
  });

  it("offers only the present indicative, the one tense spec 28 names for the initial release", () => {
    expect(
      getConjugationConfig("es-MX")?.tenses.map((tense) => tense.code),
    ).toEqual(["present_indicative"]);
  });

  it("is null for a language without a conjugation system", () => {
    expect(getConjugationConfig("fr-FR")).toBeNull();
    expect(getConjugationConfig("")).toBeNull();
  });
});

describe("findConjugationTense", () => {
  const config = getConjugationConfig("es-MX")!;

  it("finds a configured tense", () => {
    expect(findConjugationTense(config, "present_indicative")?.label).toBe(
      "Present indicative",
    );
  });

  it("returns null for a tense the language does not offer", () => {
    expect(findConjugationTense(config, "preterite")).toBeNull();
  });
});

describe("isVerbPartOfSpeech", () => {
  const config = getConjugationConfig("es-MX")!;

  it.each(["verb", "Verb", " verb ", "VERB"])("accepts %j", (value) => {
    expect(isVerbPartOfSpeech(config, value)).toBe(true);
  });

  it.each(["verb (imperative)", "noun", "adverb", "", "verbs"])(
    "rejects %j, because only exactly 'verb' counts",
    (value) => {
      expect(isVerbPartOfSpeech(config, value)).toBe(false);
    },
  );
});
