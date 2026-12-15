import { describe, expect, it } from "vitest";

import { getConjugationConfig } from "./conjugation-config";
import { generateRegularForms, getRegularEndings } from "./regular-conjugation";

const ES = "es-MX";
const PRESENT = "present_indicative";

function generate(infinitive: string) {
  return generateRegularForms({
    languageCode: ES,
    tenseCode: PRESENT,
    infinitive,
  });
}

function formsOf(infinitive: string): Record<string, string> {
  const result = generate(infinitive);
  if (!result.ok) throw new Error(`expected forms for ${infinitive}`);
  return { ...result.forms };
}

describe("generateRegularForms — Mexican Spanish present indicative", () => {
  it("conjugates a regular -ar verb (spec 28's own hablar example)", () => {
    expect(formsOf("hablar")).toEqual({
      yo: "hablo",
      nosotros: "hablamos",
      tu: "hablas",
      ustedes: "hablan",
      el: "habla",
      ellos: "hablan",
    });
  });

  it("conjugates a regular -er verb", () => {
    expect(formsOf("comer")).toEqual({
      yo: "como",
      nosotros: "comemos",
      tu: "comes",
      ustedes: "comen",
      el: "come",
      ellos: "comen",
    });
  });

  it("conjugates a regular -ir verb, whose nosotros ending differs from -er", () => {
    expect(formsOf("vivir")).toEqual({
      yo: "vivo",
      nosotros: "vivimos",
      tu: "vives",
      ustedes: "viven",
      el: "vive",
      ellos: "viven",
    });
  });

  it("gives ustedes and ellos the same form while keeping them separate answers", () => {
    const forms = formsOf("escribir");

    expect(forms.ustedes).toBe("escriben");
    expect(forms.ellos).toBe("escriben");
    expect(Object.keys(forms)).toContain("ustedes");
    expect(Object.keys(forms)).toContain("ellos");
  });

  it("produces exactly the configured subjects, in chart order, and never vosotros", () => {
    const config = getConjugationConfig(ES)!;
    const forms = formsOf("caminar");

    expect(Object.keys(forms)).toEqual(
      config.subjects.map((subject) => subject.code),
    );
    expect(Object.keys(forms)).not.toContain("vosotros");
  });

  it("treats the infinitive case- and whitespace-insensitively and ignores the surrounding text", () => {
    expect(formsOf("  HABLAR ")).toEqual(formsOf("hablar"));
  });

  it("is deterministic", () => {
    expect(generate("beber")).toEqual(generate("beber"));
  });

  it.each(["trabajar", "beber", "aprender", "cumplir", "leer", "correr"])(
    "generates %s, a regular verb with no spelling change",
    (infinitive) => {
      expect(generate(infinitive).ok).toBe(true);
    },
  );

  describe("refuses what it cannot derive from the spelling", () => {
    it.each([
      ["coger", "g → j in the yo form"],
      ["dirigir", "g → j in the yo form"],
      ["vencer", "c → z in the yo form"],
      ["conducir", "c → zc in the yo form"],
      ["construir", "a y appears"],
      ["seguir", "gu changes"],
      ["enviar", "the accent moves"],
      ["continuar", "the accent moves"],
      ["traer", "an irregular yo form"],
    ])("%s (%s) is left to be authored", (infinitive) => {
      expect(generate(infinitive)).toEqual({
        ok: false,
        reason: "needs_authored_forms",
      });
    });

    it.each([
      ["ser", "wholly irregular"],
      ["tener", "irregular yo"],
      ["poder", "o → ue"],
      ["pensar", "e → ie"],
      ["pedir", "e → i"],
      ["jugar", "u → ue"],
    ])(
      "%s (%s) is on the known-irregular list, though its spelling gives nothing away",
      (infinitive) => {
        expect(generate(infinitive)).toEqual({
          ok: false,
          reason: "known_irregular",
        });
      },
    );

    it("refuses a known irregular verb whatever its case or spacing", () => {
      expect(generate("  TENER ")).toEqual({
        ok: false,
        reason: "known_irregular",
      });
    });

    it("checks spelling before the list, so a spelling-change verb keeps its own reason", () => {
      expect(generate("traer")).toEqual({
        ok: false,
        reason: "needs_authored_forms",
      });
    });

    it.each([
      ["lavarse", "reflexive"],
      ["reír", "accented -ír"],
      ["ir", "no stem"],
      ["hablar bien", "a phrase"],
      ["", "empty"],
      ["hablando", "not an infinitive"],
      ["mesa", "not a verb"],
      ["hablar-1", "stray characters"],
    ])("%s (%s) is not a plain regular infinitive", (infinitive) => {
      expect(generate(infinitive)).toEqual({
        ok: false,
        reason: "unsupported_infinitive",
      });
    });
  });

  it("does not claim any other tense", () => {
    expect(
      generateRegularForms({
        languageCode: ES,
        tenseCode: "preterite",
        infinitive: "hablar",
      }),
    ).toEqual({ ok: false, reason: "unsupported_tense" });
  });

  it("does not claim a language it has no rules for", () => {
    expect(
      generateRegularForms({
        languageCode: "fr-FR",
        tenseCode: PRESENT,
        infinitive: "parler",
      }),
    ).toEqual({ ok: false, reason: "unsupported_tense" });
  });
});

describe("getRegularEndings", () => {
  it("gives the endings of one group for every subject, the same table the forms are built from", () => {
    const config = getConjugationConfig(ES)!;
    for (const group of config.regularGroups) {
      const endings = getRegularEndings({
        languageCode: ES,
        tenseCode: PRESENT,
        groupCode: group.code,
      });
      expect(Object.keys(endings ?? {}).sort()).toEqual(
        config.subjects.map((subject) => subject.code).sort(),
      );
    }
  });

  it("agrees with the forms generateRegularForms produces", () => {
    const endings = getRegularEndings({
      languageCode: ES,
      tenseCode: PRESENT,
      groupCode: "ar",
    })!;

    expect(endings).toEqual({
      yo: "o",
      nosotros: "amos",
      tu: "as",
      ustedes: "an",
      el: "a",
      ellos: "an",
    });
    for (const [subject, form] of Object.entries(formsOf("hablar"))) {
      expect(form).toBe(`habl${endings[subject]}`);
    }
  });

  it("is null for a group, tense or language that has no regular rules", () => {
    expect(
      getRegularEndings({
        languageCode: ES,
        tenseCode: PRESENT,
        groupCode: "xx",
      }),
    ).toBeNull();
    expect(
      getRegularEndings({
        languageCode: ES,
        tenseCode: "future",
        groupCode: "ar",
      }),
    ).toBeNull();
    expect(
      getRegularEndings({
        languageCode: "fr-FR",
        tenseCode: PRESENT,
        groupCode: "ar",
      }),
    ).toBeNull();
  });
});
