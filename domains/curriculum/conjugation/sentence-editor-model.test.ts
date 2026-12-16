import { describe, expect, it } from "vitest";

import { getConjugationConfig } from "./conjugation-config";
import type { StoredConjugationSentence } from "./sentence-admin-repository";
import { buildConjugationSentenceEditorModel } from "./sentence-editor-model";

const config = getConjugationConfig("es-MX")!;
const VERB = {
  learningItemId: "verb-1",
  languageId: "lang-1",
  term: "hablar",
  primaryMeaning: "to speak",
  levelNumber: 3,
};

function sentence(
  id: string,
  subjectCode: string,
  kind: "simple" | "complex",
  status: StoredConjugationSentence["status"],
): StoredConjugationSentence {
  return {
    id,
    learningItemId: "verb-1",
    languageId: "lang-1",
    tenseCode: "present_indicative",
    status,
    version: 1,
    updatedAt: new Date("2026-12-15T00:00:00Z"),
    content: {
      subjectCode,
      kind,
      text: "Yo ___.",
      translation: "I speak.",
      answer: "hablo",
      acceptedVariations: [],
      availableFromLevel: 3,
    },
  };
}

const build = (sentences: StoredConjugationSentence[]) =>
  buildConjugationSentenceEditorModel({
    verb: VERB,
    config,
    tenseCode: "present_indicative",
    sentences,
  });

describe("buildConjugationSentenceEditorModel", () => {
  it("names the verb, the tense and every subject in chart order", () => {
    const model = build([]);
    expect(model.verb).toMatchObject({ term: "hablar", meaning: "to speak" });
    expect(model.tense).toEqual({
      code: "present_indicative",
      label: "Present indicative",
    });
    expect(model.subjects.map((subject) => subject.code)).toEqual(
      config.subjects.map((subject) => subject.code),
    );
  });

  it("starts with both kinds incomplete and every subject missing", () => {
    const model = build([]);
    expect(model.coverage.map((entry) => entry.kind)).toEqual([
      "simple",
      "complex",
    ]);
    for (const entry of model.coverage) {
      expect(entry.isComplete).toBe(false);
      expect(entry.missingSubjectCodes).toHaveLength(config.subjects.length);
    }
  });

  it("counts only published sentences toward a kind's coverage", () => {
    const model = build([
      sentence("a", "yo", "simple", "published"),
      sentence("b", "tu", "simple", "pending"),
      sentence("c", "el", "simple", "archived"),
      sentence("d", "yo", "complex", "published"),
    ]);
    const simple = model.coverage.find((entry) => entry.kind === "simple")!;
    expect(simple.coveredSubjectCodes).toEqual(["yo"]);
    expect(simple.missingSubjectCodes).not.toContain("yo");
    expect(simple.missingSubjectCodes).toContain("tu");
    expect(simple.isComplete).toBe(false);
    expect(
      model.coverage.find((entry) => entry.kind === "complex")!
        .coveredSubjectCodes,
    ).toEqual(["yo"]);
  });

  it("is complete once every subject has a published sentence of the kind", () => {
    const model = build(
      config.subjects.map((subject, index) =>
        sentence(`s${index}`, subject.code, "simple", "published"),
      ),
    );
    expect(
      model.coverage.find((entry) => entry.kind === "simple")!.isComplete,
    ).toBe(true);
  });

  it("lists sentences in chart order by subject and reads a draft as pending", () => {
    const model = build([
      sentence("late", "ellos", "simple", "draft"),
      sentence("early", "yo", "simple", "pending"),
    ]);
    expect(model.sentences.map((entry) => entry.id)).toEqual(["early", "late"]);
    expect(model.sentences[1]!.status).toBe("pending");
  });

  it("refuses a tense the language does not have", () => {
    expect(() =>
      buildConjugationSentenceEditorModel({
        verb: VERB,
        config,
        tenseCode: "future",
        sentences: [],
      }),
    ).toThrow();
  });
});
