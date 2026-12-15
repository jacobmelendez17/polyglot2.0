import { describe, expect, it } from "vitest";

import { getConjugationConfig } from "./conjugation-config";
import {
  breakDownConjugatedForm,
  describeIrregularLesson,
  describeSharedLesson,
} from "./lesson-presentation";

const CONFIG = getConjugationConfig("es-MX")!;
const PRESENT = "present_indicative";

function breakDown(infinitive: string, subjectCode: string, form: string) {
  return breakDownConjugatedForm({
    config: CONFIG,
    tenseCode: PRESENT,
    infinitive,
    subjectCode,
    form,
  });
}

describe("breakDownConjugatedForm — a form that follows the regular pattern", () => {
  it.each([
    ["hablar", "yo", "hablo", "habl", "o"],
    ["hablar", "nosotros", "hablamos", "habl", "amos"],
    ["comer", "tu", "comes", "com", "es"],
    ["vivir", "nosotros", "vivimos", "viv", "imos"],
  ])(
    "splits %s / %s (%s) into stem %j and ending %j",
    (infinitive, subject, form, stem, ending) => {
      expect(breakDown(infinitive, subject, form)).toEqual({
        lead: "",
        stem,
        ending,
        followsRegularPattern: true,
      });
    },
  );

  it("keeps the case the form was written in", () => {
    expect(breakDown("hablar", "yo", "Hablo")).toMatchObject({
      stem: "Habl",
      ending: "o",
      followsRegularPattern: true,
    });
  });

  it("puts a reflexive pronoun in front, apart from the stem", () => {
    expect(breakDown("lavarse", "yo", "me lavo")).toEqual({
      lead: "me ",
      stem: "lav",
      ending: "o",
      followsRegularPattern: true,
    });
  });

  it("finds the stem of a verb written with an accented -ír ending", () => {
    // reír → stem "re", so the regular yo form would be "reo".
    expect(breakDown("reír", "yo", "reo")).toMatchObject({
      stem: "re",
      ending: "o",
      followsRegularPattern: true,
    });
  });
});

describe("breakDownConjugatedForm — a form that departs from it", () => {
  it("splits where the form stops being what the pattern would give, and says it is not regular", () => {
    // tener, regularly, would be "teno": the form shares "ten" and then departs.
    expect(breakDown("tener", "yo", "tengo")).toEqual({
      lead: "",
      stem: "ten",
      ending: "go",
      followsRegularPattern: false,
    });
    // ...and "tenes": it shares only "t".
    expect(breakDown("tener", "tu", "tienes")).toEqual({
      lead: "",
      stem: "t",
      ending: "ienes",
      followsRegularPattern: false,
    });
  });

  it("keeps what the form shares with the pattern as the stem, however short", () => {
    // ser, regularly, would give "so"; the form is "soy".
    expect(breakDown("ser", "yo", "soy")).toEqual({
      lead: "",
      stem: "so",
      ending: "y",
      followsRegularPattern: false,
    });
    expect(breakDown("ser", "nosotros", "somos")).toEqual({
      lead: "",
      stem: "s",
      ending: "omos",
      followsRegularPattern: false,
    });
  });

  it("shows the whole form as the departing part when it shares nothing with the pattern", () => {
    expect(breakDown("hablar", "yo", "xyz")).toEqual({
      lead: "",
      stem: "",
      ending: "xyz",
      followsRegularPattern: false,
    });
  });

  it("reads an accent as a departure, since it changes the letter", () => {
    expect(breakDown("reír", "yo", "río")).toEqual({
      lead: "",
      stem: "r",
      ending: "ío",
      followsRegularPattern: false,
    });
  });

  it("never splits more than the form has", () => {
    const short = breakDown("hablar", "nosotros", "ha");
    expect(short).toEqual({
      lead: "",
      stem: "ha",
      ending: "",
      followsRegularPattern: false,
    });
  });
});

describe("breakDownConjugatedForm — no pattern to show", () => {
  it("is null for an infinitive that is not a single plain word ending in -ar, -er or -ir, so the form is shown whole", () => {
    expect(breakDown("hacer algo", "yo", "hago algo")).toBeNull();
    expect(breakDown("mesa", "yo", "mesa")).toBeNull();
    // "ir" is the whole word: there is no stem to split.
    expect(breakDown("ir", "yo", "voy")).toBeNull();
  });

  it("is null for a subject, tense or language with no regular rules", () => {
    expect(breakDown("hablar", "vosotros", "habláis")).toBeNull();
    expect(
      breakDownConjugatedForm({
        config: CONFIG,
        tenseCode: "future",
        infinitive: "hablar",
        subjectCode: "yo",
        form: "hablaré",
      }),
    ).toBeNull();
  });
});

describe("describeSharedLesson", () => {
  it("names a shared lesson from configuration alone", () => {
    expect(describeSharedLesson(CONFIG, PRESENT, "ar")).toBe(
      "Regular -AR verbs · Present indicative",
    );
    expect(describeSharedLesson(CONFIG, PRESENT, "ir")).toBe(
      "Regular -IR verbs · Present indicative",
    );
  });

  it("names nothing for an ending or tense the language does not have", () => {
    expect(describeSharedLesson(CONFIG, PRESENT, "xx")).toBeNull();
    expect(describeSharedLesson(CONFIG, "future", "ar")).toBeNull();
  });
});

describe("describeIrregularLesson", () => {
  it("names an irregular lesson by its verb", () => {
    expect(describeIrregularLesson(CONFIG, PRESENT, "tener")).toBe(
      "tener (irregular) · Present indicative",
    );
  });

  it("names nothing for a tense the language does not have", () => {
    expect(describeIrregularLesson(CONFIG, "future", "tener")).toBeNull();
  });
});
