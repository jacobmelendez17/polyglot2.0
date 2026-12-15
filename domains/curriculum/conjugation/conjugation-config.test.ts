import { describe, expect, it } from "vitest";

import {
  baseInfinitive,
  findConjugationTense,
  findRegularGroup,
  getConjugationConfig,
  isVerbPartOfSpeech,
  regularGroupOfInfinitive,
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

  it("teaches the three regular patterns of spec 28 §8.1 in that order, each with a distinct code a learner can read as a label", () => {
    const config = getConjugationConfig("es-MX")!;

    expect(config.regularGroups).toEqual([
      { code: "ar", label: "-AR" },
      { code: "er", label: "-ER" },
      { code: "ir", label: "-IR" },
    ]);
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

describe("findRegularGroup", () => {
  const config = getConjugationConfig("es-MX")!;

  it("finds a configured group by its code", () => {
    expect(findRegularGroup(config, "er")).toEqual({
      code: "er",
      label: "-ER",
    });
  });

  it.each(["xx", "AR", "-ar", "", "ar "])(
    "names nothing for %j, so a hand-edited address cannot invent a group",
    (code) => {
      expect(findRegularGroup(config, code)).toBeNull();
    },
  );
});

describe("baseInfinitive", () => {
  const config = getConjugationConfig("es-MX")!;

  it.each([
    ["hablar", "hablar"],
    ["comer", "comer"],
    ["vivir", "vivir"],
    ["  HABLAR ", "hablar"],
  ])("reads %j as %j", (infinitive, expected) => {
    expect(baseInfinitive(config, infinitive)).toBe(expected);
  });

  it("writes an accented -ír ending as -ir, in either Unicode form", () => {
    expect(baseInfinitive(config, "reír")).toBe("reir");
    expect(baseInfinitive(config, "rei\u0301r")).toBe("reir");
  });

  it("takes the reflexive suffix off, so lavarse is taught with lavar", () => {
    expect(baseInfinitive(config, "lavarse")).toBe("lavar");
    expect(baseInfinitive(config, "ponerse")).toBe("poner");
    expect(baseInfinitive(config, "sentirse")).toBe("sentir");
    expect(baseInfinitive(config, "divertirse")).toBe("divertir");
    expect(baseInfinitive(config, "dormirse")).toBe("dormir");
  });

  it("leaves a word that merely ends in -se alone unless what is left is a verb ending", () => {
    // "pase" ends in "se", but "pa" is no infinitive.
    expect(baseInfinitive(config, "pase")).toBeNull();
  });

  it.each([
    "ar",
    "er",
    "ir",
    "",
    "   ",
    "mesa",
    "hacer algo",
    "ver-se",
    "ir a",
    "hablar2",
    "habl@r",
  ])(
    "gives %j no group: it is not a single plain word ending in -ar, -er or -ir",
    (infinitive) => {
      expect(baseInfinitive(config, infinitive)).toBeNull();
    },
  );
});

describe("regularGroupOfInfinitive", () => {
  const config = getConjugationConfig("es-MX")!;

  it.each([
    ["hablar", "ar"],
    ["comer", "er"],
    ["vivir", "ir"],
    ["reír", "ir"],
    ["lavarse", "ar"],
    ["ponerse", "er"],
  ])("puts %j in the -%s group", (infinitive, groupCode) => {
    expect(regularGroupOfInfinitive(config, infinitive)?.code).toBe(groupCode);
  });

  it("has no group for a verb the pattern does not describe, so it has no shared lesson", () => {
    expect(regularGroupOfInfinitive(config, "hacer algo")).toBeNull();
    expect(regularGroupOfInfinitive(config, "mesa")).toBeNull();
  });
});
