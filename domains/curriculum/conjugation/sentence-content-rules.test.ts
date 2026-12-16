import { describe, expect, it } from "vitest";

import { getConjugationConfig } from "./conjugation-config";
import {
  CONJUGATION_SENTENCE_LIMITS,
  conjugationSentenceContentSchema,
  normalizeSentenceContent,
  sentenceContentsEqual,
  splitSentenceAtBlank,
  validateSentenceContent,
  type ConjugationSentenceContent,
} from "./sentence-content-rules";

const config = getConjugationConfig("es-MX")!;

const GOOD: ConjugationSentenceContent = {
  subjectCode: "yo",
  kind: "simple",
  text: "Yo ___ en la biblioteca.",
  translation: "I study in the library.",
  answer: "estudio",
  acceptedVariations: [],
  availableFromLevel: 1,
};

const codes = (content: ConjugationSentenceContent) =>
  validateSentenceContent(normalizeSentenceContent(content), config).map(
    (issue) => issue.code,
  );

describe("validateSentenceContent", () => {
  it("accepts a complete sentence", () => {
    expect(codes(GOOD)).toEqual([]);
  });

  it.each([
    ["no blank", { text: "Yo estudio en la biblioteca." }, "blank_missing"],
    ["two blanks", { text: "Yo ___ y tú ___." }, "blank_repeated"],
    ["a two-underscore blank", { text: "Yo __ en casa." }, "blank_malformed"],
    [
      "a four-underscore blank",
      { text: "Yo ____ en casa." },
      "blank_malformed",
    ],
    ["no text", { text: "   " }, "text_missing"],
    ["no translation", { translation: "" }, "translation_missing"],
    ["no answer", { answer: " " }, "answer_missing"],
    ["an answer with a blank in it", { answer: "es___" }, "answer_has_blank"],
    [
      "a subject the language lacks",
      { subjectCode: "vosotros" },
      "unsupported_subject",
    ],
    ["a level of zero", { availableFromLevel: 0 }, "level_invalid"],
    ["a fractional level", { availableFromLevel: 1.5 }, "level_invalid"],
  ] as const)("refuses %s", (_label, patch, code) => {
    expect(codes({ ...GOOD, ...patch })).toContain(code);
  });

  it("refuses an answer repeated as a variation, and a variation listed twice", () => {
    expect(codes({ ...GOOD, acceptedVariations: ["Estudio"] })).toContain(
      "variation_is_answer",
    );
    expect(
      codes({ ...GOOD, acceptedVariations: ["estudió", "ESTUDIÓ"] }),
    ).toContain("variation_repeated");
  });

  it("bounds the lengths so a hostile payload never reaches the table", () => {
    expect(
      codes({
        ...GOOD,
        text: `Yo ___ ${"x".repeat(CONJUGATION_SENTENCE_LIMITS.text)}`,
      }),
    ).toContain("text_too_long");
    expect(
      codes({
        ...GOOD,
        acceptedVariations: Array.from(
          { length: CONJUGATION_SENTENCE_LIMITS.variations + 1 },
          (_, i) => `forma${i}`,
        ),
      }),
    ).toContain("too_many_variations");
  });
});

describe("normalizeSentenceContent", () => {
  it("composes accents, collapses white space and drops empty variations", () => {
    const normalized = normalizeSentenceContent({
      ...GOOD,
      text: "  Yo   ___  en  la biblioteca. ",
      answer: "estudió",
      acceptedVariations: ["  ", "estudié "],
    });
    expect(normalized.text).toBe("Yo ___ en la biblioteca.");
    expect(normalized.answer).toBe("estudió");
    expect(normalized.acceptedVariations).toEqual(["estudié"]);
  });

  it("makes two spellings of the same sentence equal", () => {
    expect(
      sentenceContentsEqual(
        normalizeSentenceContent(GOOD),
        normalizeSentenceContent({
          ...GOOD,
          text: "Yo  ___ en la biblioteca. ",
        }),
      ),
    ).toBe(true);
    expect(
      sentenceContentsEqual(GOOD, { ...GOOD, availableFromLevel: 2 }),
    ).toBe(false);
  });
});

describe("splitSentenceAtBlank", () => {
  it("splits at the one blank", () => {
    expect(splitSentenceAtBlank("Yo ___ en casa.")).toEqual({
      before: "Yo ",
      after: " en casa.",
    });
  });

  it.each(["Yo estudio.", "Yo ___ y ___.", "Yo __ en casa.", "Yo ____ ahí."])(
    "returns null for %j, so a malformed sentence is never shown",
    (text) => {
      expect(splitSentenceAtBlank(text)).toBeNull();
    },
  );
});

describe("conjugationSentenceContentSchema", () => {
  it("accepts the content shape and refuses extra keys", () => {
    expect(conjugationSentenceContentSchema.safeParse(GOOD).success).toBe(true);
    expect(
      conjugationSentenceContentSchema.safeParse({
        ...GOOD,
        status: "published",
      }).success,
    ).toBe(false);
  });
});
