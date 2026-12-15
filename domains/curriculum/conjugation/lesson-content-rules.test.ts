import { describe, expect, it } from "vitest";

import {
  CONJUGATION_LESSON_LIMITS,
  CONJUGATION_LESSON_IRREGULAR_ONLY_FIELDS,
  EMPTY_CONJUGATION_LESSON_CONTENT,
  conjugationLessonContentSchema,
  formatLessonKey,
  isLessonContentEmpty,
  lessonContentsEqual,
  lessonFieldLabel,
  normalizeLessonContent,
  normalizeLessonLine,
  normalizeLessonParagraph,
  parseLessonKey,
  validateLessonContent,
  type ConjugationLessonContent,
  type ConjugationLessonValidationTarget,
} from "./lesson-content-rules";

const SHARED: ConjugationLessonValidationTarget = {
  kind: "shared",
  languageCode: "es-MX",
  tenseCode: "present_indicative",
  groupCode: "ar",
};
const IRREGULAR: ConjugationLessonValidationTarget = {
  kind: "irregular",
  languageCode: "es-MX",
  tenseCode: "present_indicative",
};

const content = (
  overrides: Partial<ConjugationLessonContent> = {},
): ConjugationLessonContent => ({
  ...EMPTY_CONJUGATION_LESSON_CONTENT,
  ...overrides,
});
const COMPLETE = content({
  tenseUsage: "What is true now.",
  explanation: "Drop the ending and add the new one.",
  examples: [{ sentence: "Yo hablo.", translation: "I speak." }],
});

const codes = (
  value: ConjugationLessonContent,
  target = SHARED,
  purpose: "save" | "publish" = "save",
) => validateLessonContent(value, target, purpose).map((issue) => issue.code);

describe("normalizeLessonParagraph", () => {
  it("normalizes Unicode, so an accent typed two ways is stored one way", () => {
    // "é" as e + a combining acute accent, then as one character.
    expect(normalizeLessonParagraph("café")).toBe("café");
  });

  it("makes every line ending a newline and drops control characters", () => {
    expect(normalizeLessonParagraph("one\r\ntwo\rthree\u0000\u0007")).toBe(
      "one\ntwo\nthree",
    );
  });

  it("removes trailing spaces from each line, collapses runs of blank lines to one, and trims the ends", () => {
    expect(
      normalizeLessonParagraph("  first  \t\n\n\n\n second line   \n"),
    ).toBe("first\n\n second line");
  });

  it("keeps the paragraphs a pasted block had", () => {
    expect(normalizeLessonParagraph("A.\n\nB.")).toBe("A.\n\nB.");
  });
});

describe("normalizeLessonLine", () => {
  it("turns paragraphs and runs of spaces into single spaces", () => {
    expect(normalizeLessonLine("Yo   hablo.\n\nTú  hablas. ")).toBe(
      "Yo hablo. Tú hablas.",
    );
  });
});

describe("normalizeLessonContent", () => {
  it("makes a blank section nothing written, never an empty string", () => {
    const cleaned = normalizeLessonContent(
      content({ tenseUsage: "   ", explanation: "", stemChanges: "\n\n" }),
    );
    expect(cleaned.tenseUsage).toBeNull();
    expect(cleaned.explanation).toBeNull();
    expect(cleaned.stemChanges).toBeNull();
  });

  it("drops a blank item from a list and an example with neither half written", () => {
    const cleaned = normalizeLessonContent(
      content({
        commonMistakes: ["  Forgetting the -s.  ", "", "   "],
        usageNotes: ["", "The pronoun is optional."],
        examples: [
          { sentence: " ", translation: "" },
          { sentence: "Yo hablo.", translation: "I speak." },
        ],
      }),
    );
    expect(cleaned.commonMistakes).toEqual(["Forgetting the -s."]);
    expect(cleaned.usageNotes).toEqual(["The pronoun is optional."]);
    expect(cleaned.examples).toEqual([
      { sentence: "Yo hablo.", translation: "I speak." },
    ]);
  });

  it("keeps an example with one half written, so it can be named in a message", () => {
    const cleaned = normalizeLessonContent(
      content({ examples: [{ sentence: "Yo hablo.", translation: "" }] }),
    );
    expect(cleaned.examples).toEqual([
      { sentence: "Yo hablo.", translation: "" },
    ]);
  });

  it("does not shorten a text that is too long — the message has to be able to say so", () => {
    const long = "x".repeat(CONJUGATION_LESSON_LIMITS.tenseUsage + 50);
    expect(
      normalizeLessonContent(content({ tenseUsage: long })).tenseUsage,
    ).toBe(long);
  });

  it("is idempotent", () => {
    const once = normalizeLessonContent(
      content({
        tenseUsage: " A \r\n\r\n\r\n B ",
        commonMistakes: [" x ", ""],
        examples: [{ sentence: " a  b ", translation: "c" }],
      }),
    );
    expect(normalizeLessonContent(once)).toEqual(once);
  });
});

describe("lessonContentsEqual and isLessonContentEmpty", () => {
  it("treats two contents as the same once they are cleaned", () => {
    expect(
      lessonContentsEqual(
        content({ tenseUsage: "Now." }),
        content({ tenseUsage: "  Now.  ", commonMistakes: ["", " "] }),
      ),
    ).toBe(true);
    expect(
      lessonContentsEqual(
        content({ tenseUsage: "Now." }),
        content({ tenseUsage: "Then." }),
      ),
    ).toBe(false);
  });

  it("says a lesson with nothing written is empty, and one with anything is not", () => {
    expect(isLessonContentEmpty(EMPTY_CONJUGATION_LESSON_CONTENT)).toBe(true);
    expect(isLessonContentEmpty(content({ tenseUsage: "  " }))).toBe(true);
    expect(isLessonContentEmpty(content({ usageNotes: ["x"] }))).toBe(false);
  });
});

describe("validateLessonContent — saving", () => {
  it("accepts a lesson that is not finished: that is how one is written", () => {
    expect(codes(EMPTY_CONJUGATION_LESSON_CONTENT)).toEqual([]);
    expect(codes(content({ tenseUsage: "Just this." }))).toEqual([]);
  });

  it("refuses a paragraph over its limit, naming the section as the editor does", () => {
    const issues = validateLessonContent(
      content({
        tenseUsage: "x".repeat(CONJUGATION_LESSON_LIMITS.tenseUsage + 1),
        explanation: "y".repeat(CONJUGATION_LESSON_LIMITS.explanation + 1),
      }),
      SHARED,
      "save",
    );
    expect(issues.map((issue) => issue.message)).toEqual([
      `When this tense is used can be at most ${CONJUGATION_LESSON_LIMITS.tenseUsage} characters.`,
      `How the endings work can be at most ${CONJUGATION_LESSON_LIMITS.explanation} characters.`,
    ]);
    expect(issues.map((issue) => issue.field)).toEqual([
      "tenseUsage",
      "explanation",
    ]);
  });

  it("allows a paragraph exactly at its limit", () => {
    expect(
      codes(
        content({
          tenseUsage: "x".repeat(CONJUGATION_LESSON_LIMITS.tenseUsage),
        }),
      ),
    ).toEqual([]);
  });

  it("names the explanation for what it is in an irregular lesson", () => {
    expect(lessonFieldLabel("shared", "explanation")).toBe(
      "How the endings work",
    );
    expect(lessonFieldLabel("irregular", "explanation")).toBe(
      "What makes it irregular",
    );
    const [issue] = validateLessonContent(
      content({
        explanation: "y".repeat(CONJUGATION_LESSON_LIMITS.explanation + 1),
      }),
      IRREGULAR,
      "save",
    );
    expect(issue?.message).toMatch(/^What makes it irregular/);
  });

  it("refuses an example with only one half, saying which example", () => {
    const issues = validateLessonContent(
      content({
        examples: [
          { sentence: "Yo hablo.", translation: "I speak." },
          { sentence: "Tú hablas.", translation: "" },
        ],
      }),
      SHARED,
      "save",
    );
    expect(issues).toEqual([
      expect.objectContaining({
        code: "example_incomplete",
        field: "examples",
        index: 1,
        message:
          "Example 2: write both the sentence and its English translation, or remove it.",
      }),
    ]);
  });

  it("refuses too many examples, and an example that is too long", () => {
    const many = Array.from(
      { length: CONJUGATION_LESSON_LIMITS.exampleCount + 1 },
      (_, n) => ({ sentence: `Frase ${n}.`, translation: `Sentence ${n}.` }),
    );
    expect(codes(content({ examples: many }))).toEqual(["too_many_items"]);

    const long = [
      {
        sentence: "x".repeat(CONJUGATION_LESSON_LIMITS.sentence + 1),
        translation: "ok",
      },
    ];
    expect(codes(content({ examples: long }))).toEqual(["item_too_long"]);
  });

  it("refuses too many list items, and one that is too long, by position", () => {
    const tooMany = Array.from(
      { length: CONJUGATION_LESSON_LIMITS.listCount + 1 },
      (_, n) => `Mistake ${n}.`,
    );
    expect(codes(content({ commonMistakes: tooMany }))).toEqual([
      "too_many_items",
    ]);

    const [issue] = validateLessonContent(
      content({
        usageNotes: [
          "Fine.",
          "x".repeat(CONJUGATION_LESSON_LIMITS.listItem + 1),
        ],
      }),
      SHARED,
      "save",
    );
    expect(issue).toMatchObject({
      code: "item_too_long",
      field: "usageNotes",
      index: 1,
      message: `Usage notes and exceptions, item 2: at most ${CONJUGATION_LESSON_LIMITS.listItem} characters.`,
    });
  });

  it("keeps the sections about irregularity out of a shared lesson, one issue each", () => {
    for (const field of CONJUGATION_LESSON_IRREGULAR_ONLY_FIELDS) {
      const issues = validateLessonContent(
        content({ [field]: "Something." }),
        SHARED,
        "save",
      );
      expect(issues).toEqual([
        expect.objectContaining({ code: "irregular_only_section", field }),
      ]);
    }
  });

  it("allows those sections in an irregular lesson", () => {
    expect(
      codes(
        content({
          stemChanges: "e becomes ie.",
          spellingChanges: "g before o.",
          irregularEndings: "-go in yo.",
          similarPatterns: "Like venir.",
        }),
        IRREGULAR,
      ),
    ).toEqual([]);
  });

  it("refuses a lesson for a language, tense or ending Grammar Practice does not have", () => {
    expect(codes(COMPLETE, { ...SHARED, languageCode: "fr-FR" })).toEqual([
      "unsupported_language",
    ]);
    expect(codes(COMPLETE, { ...SHARED, tenseCode: "future" })).toEqual([
      "unsupported_tense",
    ]);
    expect(codes(COMPLETE, { ...SHARED, groupCode: "xx" })).toEqual([
      "unsupported_group",
    ]);
    expect(codes(COMPLETE, { ...SHARED, groupCode: undefined })).toEqual([
      "unsupported_group",
    ]);
  });
});

describe("validateLessonContent — publishing", () => {
  it("accepts a shared lesson with when it is used, how the endings work and one example", () => {
    expect(codes(COMPLETE, SHARED, "publish")).toEqual([]);
  });

  it("lists everything a learner cannot do without, in the order the editor shows it", () => {
    const issues = validateLessonContent(
      EMPTY_CONJUGATION_LESSON_CONTENT,
      SHARED,
      "publish",
    );
    expect(issues.map((issue) => issue.code)).toEqual([
      "missing_tense_usage",
      "missing_explanation",
      "missing_example",
    ]);
    expect(issues.map((issue) => issue.message)).toEqual([
      "When this tense is used: write it before publishing.",
      "How the endings work: write it before publishing.",
      "Add at least one example sentence before publishing.",
    ]);
  });

  it("asks an irregular lesson for what makes the verb irregular and one example, not for when the tense is used", () => {
    expect(
      codes(
        content({
          explanation: "The stem changes.",
          examples: [{ sentence: "Yo tengo.", translation: "I have." }],
        }),
        IRREGULAR,
        "publish",
      ),
    ).toEqual([]);
    expect(
      codes(EMPTY_CONJUGATION_LESSON_CONTENT, IRREGULAR, "publish"),
    ).toEqual(["missing_explanation", "missing_example"]);
  });

  it("still applies every rule about saving", () => {
    expect(
      codes(
        { ...COMPLETE, stemChanges: "Not for a shared lesson." },
        SHARED,
        "publish",
      ),
    ).toEqual(["irregular_only_section"]);
  });
});

describe("lessonFieldLabel", () => {
  it("names every section the way the editor does", () => {
    expect(
      (
        [
          "tenseUsage",
          "examples",
          "commonMistakes",
          "usageNotes",
          "stemChanges",
          "spellingChanges",
          "irregularEndings",
          "similarPatterns",
        ] as const
      ).map((field) => lessonFieldLabel("irregular", field)),
    ).toEqual([
      "When this tense is used",
      "Examples",
      "Common mistakes",
      "Usage notes and exceptions",
      "Stem changes",
      "Spelling changes",
      "Irregular endings",
      "Similar patterns you already know",
    ]);
  });
});

describe("conjugationLessonContentSchema", () => {
  it("accepts what the rules produce", () => {
    expect(
      conjugationLessonContentSchema.parse(normalizeLessonContent(COMPLETE)),
    ).toEqual(COMPLETE);
  });

  it("refuses a hand-edited row instead of showing a learner half a lesson", () => {
    expect(() =>
      conjugationLessonContentSchema.parse({
        ...COMPLETE,
        surprise: "an extra key",
      }),
    ).toThrow();
    expect(() =>
      conjugationLessonContentSchema.parse({ ...COMPLETE, examples: "none" }),
    ).toThrow();
    expect(() =>
      conjugationLessonContentSchema.parse({
        ...COMPLETE,
        examples: [{ sentence: "Yo hablo.", translation: "I speak.", id: 1 }],
      }),
    ).toThrow();
    expect(() => conjugationLessonContentSchema.parse({})).toThrow();
  });
});

describe("parseLessonKey and formatLessonKey", () => {
  const VERB_ID = "3f1c9a52-7b1e-4d0a-9c58-0a6f2b1d4e77";

  it("reads a regular group as a shared lesson", () => {
    expect(parseLessonKey("es-MX", "ar")).toEqual({
      kind: "shared",
      groupCode: "ar",
    });
    expect(parseLessonKey("es-MX", "ir")).toEqual({
      kind: "shared",
      groupCode: "ir",
    });
  });

  it("reads a verb id as that verb's own lesson, in lower case", () => {
    expect(parseLessonKey("es-MX", VERB_ID.toUpperCase())).toEqual({
      kind: "irregular",
      learningItemId: VERB_ID,
    });
  });

  it("accepts an id that is not an RFC 4122 version, as seeded fixtures are", () => {
    const fixture = "11111111-1111-1111-1111-111111111111";
    expect(parseLessonKey("es-MX", fixture)).toEqual({
      kind: "irregular",
      learningItemId: fixture,
    });
  });

  it("names nothing for an ending the language lacks, a malformed id, or a language without Grammar Practice", () => {
    expect(parseLessonKey("es-MX", "xx")).toBeNull();
    expect(parseLessonKey("es-MX", "AR")).toBeNull();
    expect(parseLessonKey("es-MX", "")).toBeNull();
    expect(parseLessonKey("es-MX", `${VERB_ID}0`)).toBeNull();
    expect(parseLessonKey("es-MX", "../ar")).toBeNull();
    expect(parseLessonKey("fr-FR", "ar")).toBeNull();
  });

  it("round-trips", () => {
    for (const key of ["ar", "er", "ir", VERB_ID]) {
      const address = parseLessonKey("es-MX", key);
      expect(address && formatLessonKey(address)).toBe(key);
    }
  });
});
