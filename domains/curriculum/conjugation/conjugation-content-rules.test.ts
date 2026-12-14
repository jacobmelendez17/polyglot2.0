import { describe, expect, it } from "vitest";

import { getConjugationConfig } from "./conjugation-config";
import {
  CONJUGATION_EXPLANATION_MAX_LENGTH,
  CONJUGATION_FORM_MAX_LENGTH,
  CONJUGATION_VARIATIONS_MAX,
  conjugationContentSchema,
  conjugationContentsEqual,
  deriveFormOrigins,
  describeGenerationFailure,
  fillMissingFormsFromRules,
  findMissingSubjects,
  formatVariationsText,
  normalizeConjugationContent,
  normalizeConjugationText,
  parseVariationsText,
  validateConjugationContent,
  type ConjugationContent,
  type ConjugationVerbContext,
} from "./conjugation-content-rules";
import { generateRegularForms } from "./regular-conjugation";

const ES = "es-MX";
const PRESENT = "present_indicative";
const config = getConjugationConfig(ES)!;

function verb(infinitive: string): ConjugationVerbContext {
  return { languageCode: ES, tenseCode: PRESENT, infinitive };
}

function chart(
  forms: Record<string, string>,
  overrides: Partial<ConjugationContent> = {},
): ConjugationContent {
  return {
    classification: "regular",
    explanation: null,
    forms: Object.fromEntries(
      Object.entries(forms).map(([code, form]) => [
        code,
        { form, acceptedVariations: [] },
      ]),
    ),
    ...overrides,
  };
}

const HABLAR = {
  yo: "hablo",
  nosotros: "hablamos",
  tu: "hablas",
  ustedes: "hablan",
  el: "habla",
  ellos: "hablan",
};

describe("normalizeConjugationText", () => {
  it("trims, collapses whitespace and composes accents", () => {
    expect(normalizeConjugationText("  me   lavo ")).toBe("me lavo");
    expect(normalizeConjugationText("tú")).toBe("tú");
  });

  it("keeps the case it was given", () => {
    expect(normalizeConjugationText("Hablo")).toBe("Hablo");
  });
});

describe("parseVariationsText / formatVariationsText", () => {
  it("splits on commas and semicolons and drops empty pieces", () => {
    expect(parseVariationsText("habláis, hablás;  ,hablan ")).toEqual([
      "habláis",
      "hablás",
      "hablan",
    ]);
    expect(parseVariationsText("   ")).toEqual([]);
  });

  it("formats variations back into one box", () => {
    expect(formatVariationsText(["habláis", "hablás"])).toBe("habláis, hablás");
    expect(formatVariationsText([])).toBe("");
  });
});

describe("normalizeConjugationContent", () => {
  it("normalizes every text, and a blank explanation is none", () => {
    const result = normalizeConjugationContent(
      {
        classification: "irregular",
        explanation: "   ",
        forms: { yo: { form: "  tengo ", acceptedVariations: [] } },
      },
      config,
    );
    expect(result.explanation).toBeNull();
    expect(result.forms.yo?.form).toBe("tengo");
  });

  it("drops a variation that repeats the form or another variation", () => {
    const result = normalizeConjugationContent(
      {
        classification: "irregular",
        explanation: null,
        forms: {
          yo: {
            form: "voy",
            acceptedVariations: ["voy", " vo ", "vo", "", "boy"],
          },
        },
      },
      config,
    );
    expect(result.forms.yo?.acceptedVariations).toEqual(["vo", "boy"]);
  });

  it("puts subjects in chart order and keeps unknown subjects last, so validation can name them", () => {
    const result = normalizeConjugationContent(
      chart({ ellos: "hablan", vosotros: "habláis", yo: "hablo" }),
      config,
    );
    expect(Object.keys(result.forms)).toEqual(["yo", "ellos", "vosotros"]);
  });

  it("does not mutate its input", () => {
    const input = chart({ yo: " hablo " });
    normalizeConjugationContent(input, config);
    expect(input.forms.yo?.form).toBe(" hablo ");
  });
});

describe("conjugationContentsEqual", () => {
  it("compares normalized content, whatever the key order", () => {
    expect(
      conjugationContentsEqual(
        chart({ ellos: "hablan", yo: "hablo" }),
        chart({ yo: " hablo", ellos: "hablan " }),
        config,
      ),
    ).toBe(true);
  });

  it("sees a different classification, form, variation or explanation", () => {
    const base = chart({ yo: "hablo" });
    expect(
      conjugationContentsEqual(
        base,
        { ...base, classification: "irregular" },
        config,
      ),
    ).toBe(false);
    expect(conjugationContentsEqual(base, chart({ yo: "hablu" }), config)).toBe(
      false,
    );
    expect(
      conjugationContentsEqual(
        base,
        { ...base, explanation: "Because." },
        config,
      ),
    ).toBe(false);
    expect(
      conjugationContentsEqual(
        base,
        {
          ...base,
          forms: { yo: { form: "hablo", acceptedVariations: ["hablu"] } },
        },
        config,
      ),
    ).toBe(false);
  });
});

describe("validateConjugationContent", () => {
  it("accepts a complete regular chart for saving and publishing", () => {
    const content = chart(HABLAR);
    expect(validateConjugationContent(content, verb("hablar"), "save")).toEqual(
      [],
    );
    expect(
      validateConjugationContent(content, verb("hablar"), "publish"),
    ).toEqual([]);
  });

  it("lets a chart be saved while incomplete, and refuses to publish it", () => {
    const content = chart({ yo: "hablo", tu: "hablas" });

    expect(validateConjugationContent(content, verb("hablar"), "save")).toEqual(
      [],
    );
    const issues = validateConjugationContent(
      content,
      verb("hablar"),
      "publish",
    );
    expect(issues.map((issue) => issue.code)).toEqual([
      "missing_form",
      "missing_form",
      "missing_form",
      "missing_form",
    ]);
    // Named by chart label and in chart order, so the editor can point at each.
    expect(issues.map((issue) => issue.subjectCode)).toEqual([
      "nosotros",
      "ustedes",
      "el",
      "ellos",
    ]);
    expect(issues[0]?.message).toContain("nosotros / nosotras");
  });

  it("refuses an empty chart at publish with one issue per subject", () => {
    const issues = validateConjugationContent(
      chart({}),
      verb("hablar"),
      "publish",
    );
    expect(issues).toHaveLength(config.subjects.length);
  });

  it.each([
    ["a blank form", ""],
    ["a digit", "habl0"],
    ["punctuation", "hablo!"],
    ["a leading hyphen", "-hablo"],
    ["a trailing hyphen", "hablo-"],
  ])("refuses a form with %s", (_label, form) => {
    const issues = validateConjugationContent(
      chart({ yo: form }),
      verb("hablar"),
      "save",
    );
    expect(issues.map((issue) => issue.code)).toEqual(["invalid_form"]);
    expect(issues[0]?.subjectCode).toBe("yo");
  });

  it("accepts accents, ñ, ü, apostrophes, hyphens and multi-word forms", () => {
    for (const form of ["está", "añado", "güero", "me lavo", "va-y-ven"]) {
      expect(
        validateConjugationContent(chart({ yo: form }), verb("ver"), "save"),
        form,
      ).toEqual([
        // `ver` is on the known-irregular list, so only the classification is wrong.
        expect.objectContaining({ code: "known_irregular_marked_regular" }),
      ]);
    }
    for (const form of ["está", "añado", "güero", "me lavo", "va-y-ven"]) {
      expect(
        validateConjugationContent(
          chart({ yo: form }, { classification: "irregular" }),
          verb("ver"),
          "save",
        ),
        form,
      ).toEqual([]);
    }
  });

  it("refuses a form that is too long", () => {
    const issues = validateConjugationContent(
      chart({ yo: "a".repeat(CONJUGATION_FORM_MAX_LENGTH + 1) }),
      verb("hablar"),
      "save",
    );
    expect(issues.map((issue) => issue.code)).toEqual(["invalid_form"]);
  });

  it("refuses a subject the language does not have, such as vosotros", () => {
    const issues = validateConjugationContent(
      chart({ vosotros: "habláis" }),
      verb("hablar"),
      "save",
    );
    expect(issues).toEqual([
      expect.objectContaining({
        code: "unknown_subject",
        subjectCode: "vosotros",
      }),
    ]);
  });

  it("refuses an invalid variation and too many variations", () => {
    const withVariations = (variations: string[]): ConjugationContent => ({
      classification: "irregular",
      explanation: null,
      forms: { yo: { form: "voy", acceptedVariations: variations } },
    });

    expect(
      validateConjugationContent(
        withVariations(["vo", "b0y"]),
        verb("ir"),
        "save",
      ).map((issue) => issue.code),
    ).toEqual(["invalid_variation"]);

    const many = Array.from(
      { length: CONJUGATION_VARIATIONS_MAX + 1 },
      (_, index) => `v${"a".repeat(index + 1)}`,
    );
    expect(
      validateConjugationContent(withVariations(many), verb("ir"), "save").map(
        (issue) => issue.code,
      ),
    ).toEqual(["too_many_variations"]);
  });

  it("refuses an explanation over the limit, but not one at it", () => {
    const withExplanation = (length: number): ConjugationContent => ({
      classification: "irregular",
      explanation: "x".repeat(length),
      forms: {},
    });
    expect(
      validateConjugationContent(
        withExplanation(CONJUGATION_EXPLANATION_MAX_LENGTH),
        verb("tener"),
        "save",
      ),
    ).toEqual([]);
    expect(
      validateConjugationContent(
        withExplanation(CONJUGATION_EXPLANATION_MAX_LENGTH + 1),
        verb("tener"),
        "save",
      ).map((issue) => issue.code),
    ).toEqual(["explanation_too_long"]);
  });

  describe("a known irregular verb (spec 28 §16.1)", () => {
    it("cannot be classified regular, even to save", () => {
      const issues = validateConjugationContent(
        chart({ yo: "teno" }),
        verb("tener"),
        "save",
      );
      expect(issues).toEqual([
        expect.objectContaining({ code: "known_irregular_marked_regular" }),
      ]);
      expect(issues[0]?.message).toContain("tener");
    });

    it("can be classified irregular with authored forms", () => {
      expect(
        validateConjugationContent(
          chart({ yo: "tengo" }, { classification: "irregular" }),
          verb("tener"),
          "save",
        ),
      ).toEqual([]);
    });

    it("is judged by the verb, whatever its case", () => {
      expect(
        validateConjugationContent(chart({}), verb("  TENER"), "save").map(
          (issue) => issue.code,
        ),
      ).toEqual(["known_irregular_marked_regular"]);
    });
  });

  it("allows a regular classification for a verb the rules decline to generate, since its forms are authored", () => {
    // `coger` is regular in pattern but changes spelling: the person types each form.
    expect(
      validateConjugationContent(
        chart({ yo: "cojo", tu: "coges" }),
        verb("coger"),
        "save",
      ),
    ).toEqual([]);
  });

  it("refuses an unsupported language or tense before anything else", () => {
    expect(
      validateConjugationContent(
        chart({ yo: "parle" }),
        { languageCode: "fr-FR", tenseCode: PRESENT, infinitive: "parler" },
        "save",
      ).map((issue) => issue.code),
    ).toEqual(["unsupported_language"]);
    expect(
      validateConjugationContent(
        chart({ yo: "hablé" }),
        { languageCode: ES, tenseCode: "preterite", infinitive: "hablar" },
        "publish",
      ).map((issue) => issue.code),
    ).toEqual(["unsupported_tense"]);
  });
});

describe("findMissingSubjects", () => {
  it("lists what has no form, in chart order", () => {
    expect(
      findMissingSubjects(chart({ yo: "hablo", el: "habla" }), config),
    ).toEqual(["nosotros", "tu", "ustedes", "ellos"]);
    expect(findMissingSubjects(chart(HABLAR), config)).toEqual([]);
  });
});

describe("deriveFormOrigins (spec 28 §16.1)", () => {
  it("marks a regular verb's forms generated when they are the rules' own output", () => {
    const origins = deriveFormOrigins(chart(HABLAR), verb("hablar"));
    expect(Object.values(origins)).toEqual(Array(6).fill("generated"));
  });

  it("marks one overridden form authored and leaves the rest generated", () => {
    const origins = deriveFormOrigins(
      chart({ ...HABLAR, nosotros: "hablámos" }),
      verb("hablar"),
    );
    expect(origins.nosotros).toBe("authored");
    expect(
      Object.entries(origins)
        .filter(([code]) => code !== "nosotros")
        .every(([, origin]) => origin === "generated"),
    ).toBe(true);
  });

  it("marks every form of an irregular chart authored, even one the rules would produce", () => {
    const origins = deriveFormOrigins(
      chart(HABLAR, { classification: "irregular" }),
      verb("hablar"),
    );
    expect(Object.values(origins)).toEqual(Array(6).fill("authored"));
  });

  it("marks a regular verb the rules decline to generate authored throughout", () => {
    const origins = deriveFormOrigins(
      chart({ yo: "cojo", tu: "coges" }),
      verb("coger"),
    );
    expect(origins).toEqual({ yo: "authored", tu: "authored" });
  });

  it("follows an edit: typing over a generated form makes it an override", () => {
    const before = deriveFormOrigins(chart({ yo: "hablo" }), verb("hablar"));
    const after = deriveFormOrigins(chart({ yo: "hablu" }), verb("hablar"));
    expect([before.yo, after.yo]).toEqual(["generated", "authored"]);
  });

  it("describes only the subjects that have forms", () => {
    expect(
      Object.keys(deriveFormOrigins(chart({ yo: "hablo" }), verb("hablar"))),
    ).toEqual(["yo"]);
  });
});

describe("fillMissingFormsFromRules", () => {
  const generation = generateRegularForms(verb("hablar"));

  it("fills the subjects that have no form", () => {
    const filled = fillMissingFormsFromRules({}, generation);
    expect(
      Object.fromEntries(
        Object.entries(filled).map(([code, entry]) => [code, entry.form]),
      ),
    ).toEqual(HABLAR);
  });

  it("never replaces a form somebody typed", () => {
    const typed = { form: "hablámos", acceptedVariations: ["hablamos"] };
    const filled = fillMissingFormsFromRules({ nosotros: typed }, generation);
    expect(filled.nosotros).toBe(typed);
    expect(filled.yo?.form).toBe("hablo");
  });

  it("fills nothing when the rules decline the verb", () => {
    const forms = { yo: { form: "cojo", acceptedVariations: [] } };
    expect(
      fillMissingFormsFromRules(forms, generateRegularForms(verb("coger"))),
    ).toBe(forms);
  });
});

describe("describeGenerationFailure", () => {
  it.each([
    ["known_irregular", "known irregular verb"],
    ["needs_authored_forms", "changes spelling"],
    ["unsupported_infinitive", "plain regular infinitive"],
    ["unsupported_tense", "don't cover this tense"],
  ] as const)("explains %s", (reason, fragment) => {
    const message = describeGenerationFailure(reason, "coger");
    expect(message).toContain(fragment);
    expect(message).toContain("Enter each form");
  });

  it("names the verb where the reason is about it", () => {
    expect(describeGenerationFailure("known_irregular", "tener")).toContain(
      "tener",
    );
  });
});

describe("conjugationContentSchema", () => {
  it("accepts a stored snapshot", () => {
    expect(() =>
      conjugationContentSchema.parse({
        classification: "irregular",
        explanation: null,
        forms: { yo: { form: "tengo", acceptedVariations: [] } },
      }),
    ).not.toThrow();
  });

  it.each([
    ["an unknown classification", { classification: "odd" }],
    ["a stray key", { extra: true }],
    ["a missing forms object", { forms: undefined }],
    ["a form that is not text", { forms: { yo: { form: 3 } } }],
  ])("rejects %s", (_label, change) => {
    expect(() =>
      conjugationContentSchema.parse({
        classification: "regular",
        explanation: null,
        forms: {},
        ...change,
      }),
    ).toThrow();
  });
});
