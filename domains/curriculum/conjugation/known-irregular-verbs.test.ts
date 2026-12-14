import { describe, expect, it } from "vitest";

import {
  getKnownIrregularVerbs,
  isKnownIrregularVerb,
} from "./known-irregular-verbs";
import { generateRegularForms } from "./regular-conjugation";

const ES = "es-MX";
const PRESENT = "present_indicative";

function isKnown(infinitive: string): boolean {
  return isKnownIrregularVerb({
    languageCode: ES,
    tenseCode: PRESENT,
    infinitive,
  });
}

describe("isKnownIrregularVerb — Mexican Spanish present indicative", () => {
  it.each([
    ["ser", "wholly irregular"],
    ["tener", "irregular yo"],
    ["poder", "o → ue"],
    ["pensar", "e → ie"],
    ["pedir", "e → i"],
    ["jugar", "u → ue"],
    ["volver", "o → ue"],
    ["contener", "follows tener"],
  ])("recognizes %s (%s)", (infinitive) => {
    expect(isKnown(infinitive)).toBe(true);
  });

  it.each([
    "hablar",
    "comer",
    "vivir",
    "trabajar",
    "beber",
    "aprender",
    "cumplir",
    "leer",
    "correr",
    "escribir",
    "caminar",
    "abrir",
    "comprar",
  ])("does not list %s, which is regular in this tense", (infinitive) => {
    expect(isKnown(infinitive)).toBe(false);
  });

  it("ignores case and surrounding whitespace, like the generator", () => {
    expect(isKnown("  TENER ")).toBe(true);
    expect(isKnown("Poder")).toBe(true);
  });

  it("knows nothing about another tense or language", () => {
    expect(
      isKnownIrregularVerb({
        languageCode: ES,
        tenseCode: "preterite",
        infinitive: "tener",
      }),
    ).toBe(false);
    expect(
      isKnownIrregularVerb({
        languageCode: "fr-FR",
        tenseCode: PRESENT,
        infinitive: "avoir",
      }),
    ).toBe(false);
  });

  it("is a list of exact infinitives, not a pattern", () => {
    expect(isKnown("tenerr")).toBe(false);
    expect(isKnown("")).toBe(false);
    expect(isKnown("ten")).toBe(false);
  });
});

describe("the known-irregular list itself", () => {
  const verbs = getKnownIrregularVerbs(ES, PRESENT);

  it("is not empty", () => {
    expect(verbs.length).toBeGreaterThan(50);
  });

  it("has no duplicates", () => {
    expect(new Set(verbs).size).toBe(verbs.length);
  });

  it("holds only lower-case, composed, plain infinitives", () => {
    for (const verb of verbs) {
      expect(verb, verb).toBe(verb.trim().normalize("NFC").toLowerCase());
      expect(verb, verb).toMatch(/^\p{L}+(ar|er|ir)$/u);
    }
  });

  it("holds only verbs the generator would otherwise accept", () => {
    // A listed verb the generator already refuses by spelling is dead weight,
    // and one it refuses as "known_irregular" is exactly what the list is for:
    // so every entry must reach that check, and nothing earlier may stop it.
    for (const verb of verbs) {
      expect(
        generateRegularForms({
          languageCode: ES,
          tenseCode: PRESENT,
          infinitive: verb,
        }),
        verb,
      ).toEqual({ ok: false, reason: "known_irregular" });
    }
  });

  it("returns a copy, so a caller cannot change the list", () => {
    const copy = getKnownIrregularVerbs(ES, PRESENT) as string[];
    copy.length = 0;
    expect(getKnownIrregularVerbs(ES, PRESENT).length).toBe(verbs.length);
  });

  it("is empty for a language or tense it knows nothing about", () => {
    expect(getKnownIrregularVerbs("fr-FR", PRESENT)).toEqual([]);
    expect(getKnownIrregularVerbs(ES, "preterite")).toEqual([]);
  });
});
