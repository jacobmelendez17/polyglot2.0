import { describe, expect, it } from "vitest";

import type { ConjugationFormOrigin } from "@/db/schema";

import { getConjugationConfig } from "./conjugation-config";
import {
  buildConjugationEditorModel,
  type ConjugationEditorInput,
} from "./conjugation-editor-model";
import type { ConjugationContent } from "./conjugation-content-rules";
import { generateRegularForms } from "./regular-conjugation";

const CONFIG = getConjugationConfig("es-MX")!;
const TENSE = "present_indicative";

const VERB = {
  learningItemId: "verb-1",
  languageId: "lang-1",
  languageCode: "es-MX",
  term: "hablar",
  meaning: "to speak",
  levelNumber: 2,
  status: "published" as const,
};

function regular(term = "hablar"): ConjugationContent {
  const generation = generateRegularForms({
    languageCode: "es-MX",
    tenseCode: TENSE,
    infinitive: term,
  });
  if (!generation.ok) throw new Error("rules decline the verb");
  return {
    classification: "regular",
    explanation: null,
    forms: Object.fromEntries(
      Object.entries(generation.forms).map(([code, form]) => [
        code,
        { form, acceptedVariations: [] },
      ]),
    ),
  };
}

function input(
  overrides: Partial<ConjugationEditorInput> = {},
): ConjugationEditorInput {
  return {
    verb: VERB,
    tenseCode: TENSE,
    config: CONFIG,
    stored: null,
    draft: null,
    ...overrides,
  };
}

function stored(
  status: "draft" | "pending" | "published" | "archived",
  content = regular(),
  origins: Record<string, ConjugationFormOrigin> = {},
): NonNullable<ConjugationEditorInput["stored"]> {
  return {
    conjugationId: "conj-1",
    status,
    version: 3,
    content,
    origins: Object.fromEntries(
      Object.keys(content.forms).map((code) => [
        code,
        origins[code] ?? "generated",
      ]),
    ),
  };
}

describe("buildConjugationEditorModel", () => {
  it("shows a verb nothing was saved for as empty, with the chart's subjects in order and a suggestion ready", () => {
    const model = buildConjugationEditorModel(input());
    expect(model.record).toBeNull();
    expect(model.content).toEqual({
      classification: null,
      explanation: null,
      forms: [],
    });
    expect(model.live).toBeNull();
    expect(model.subjects.map((s) => s.code)).toEqual([
      "yo",
      "nosotros",
      "tu",
      "ustedes",
      "el",
      "ellos",
    ]);
    expect(model.generation.ok).toBe(true);
    // Nothing to publish yet — and no complaint about it.
    expect(model.readiness).toEqual({ ready: false, issues: [] });
    expect(model.tense).toEqual({
      code: TENSE,
      label: "Present indicative",
    });
  });

  it("shows stored content with where each form came from, and is ready when complete and pending", () => {
    const model = buildConjugationEditorModel(
      input({ stored: stored("pending", regular(), { yo: "authored" }) }),
    );
    expect(model.record).toEqual({
      conjugationId: "conj-1",
      status: "pending",
      version: 3,
      hasDraft: false,
    });
    expect(model.content.forms[0]).toMatchObject({
      subjectCode: "yo",
      form: "hablo",
      origin: "authored",
    });
    expect(model.content.forms[1]?.origin).toBe("generated");
    expect(model.live).toBeNull();
    expect(model.readiness.ready).toBe(true);
  });

  it("reads the status a column allows and nothing writes (`draft`) as pending", () => {
    const model = buildConjugationEditorModel(
      input({ stored: stored("draft") }),
    );
    expect(model.record?.status).toBe("pending");
    expect(model.readiness.ready).toBe(true);
  });

  it("is not ready to publish an incomplete chart, and says which forms are missing", () => {
    const partial = regular();
    delete partial.forms.tu;
    delete partial.forms.ellos;
    const model = buildConjugationEditorModel(
      input({ stored: stored("pending", partial) }),
    );
    expect(model.readiness.ready).toBe(false);
    expect(model.readiness.issues.map((i) => [i.code, i.subjectCode])).toEqual([
      ["missing_form", "tu"],
      ["missing_form", "ellos"],
    ]);
  });

  it("has nothing to publish for a live conjugation with no draft — even a complete one", () => {
    const model = buildConjugationEditorModel(
      input({ stored: stored("published") }),
    );
    expect(model.record?.hasDraft).toBe(false);
    expect(model.readiness).toEqual({ ready: false, issues: [] });
  });

  it("shows the draft for a live conjugation, naming what is live, and is ready when the draft is complete", () => {
    const draft = regular();
    draft.forms.yo = { form: "hablé", acceptedVariations: ["hablo"] };
    const model = buildConjugationEditorModel(
      input({ stored: stored("published"), draft }),
    );
    expect(model.record).toMatchObject({ status: "published", hasDraft: true });
    expect(model.content.forms[0]).toMatchObject({
      form: "hablé",
      acceptedVariations: ["hablo"],
      // Derived from the draft's own text: it is not what the rules produce.
      origin: "authored",
    });
    expect(model.live?.forms[0]).toMatchObject({ form: "hablo" });
    expect(model.readiness.ready).toBe(true);
  });

  it("checks the draft, not what is live, for readiness", () => {
    const draft = regular();
    delete draft.forms.yo;
    const model = buildConjugationEditorModel(
      input({ stored: stored("published"), draft }),
    );
    expect(model.readiness.ready).toBe(false);
    expect(model.readiness.issues[0]).toMatchObject({
      code: "missing_form",
      subjectCode: "yo",
    });
  });

  it("is not ready when a known irregular verb is called regular, whatever its forms", () => {
    const model = buildConjugationEditorModel(
      input({
        verb: { ...VERB, term: "tener" },
        stored: stored("pending", regular("hablar")),
      }),
    );
    expect(model.readiness.ready).toBe(false);
    expect(model.readiness.issues.map((i) => i.code)).toContain(
      "known_irregular_marked_regular",
    );
    // And the rules decline it, with the reason.
    expect(model.generation).toMatchObject({
      ok: false,
      reason: "known_irregular",
    });
  });

  it("has nothing to publish for an archived conjugation: it must be restored first", () => {
    const model = buildConjugationEditorModel(
      input({ stored: stored("archived") }),
    );
    expect(model.record?.status).toBe("archived");
    expect(model.readiness.ready).toBe(false);
  });

  it("ignores a draft that has no conjugation to belong to", () => {
    const model = buildConjugationEditorModel(input({ draft: regular() }));
    expect(model.record).toBeNull();
    expect(model.live).toBeNull();
  });

  it("refuses a tense the language does not have", () => {
    expect(() =>
      buildConjugationEditorModel(input({ tenseCode: "future" })),
    ).toThrow(/Unknown tense/);
  });

  it("normalizes what it shows, so equal content is shown equally", () => {
    const messy = regular();
    messy.forms.yo = {
      form: "  hablo ",
      acceptedVariations: ["hablo", " hablé ", "hablé"],
    };
    const model = buildConjugationEditorModel(
      input({ stored: stored("pending", messy) }),
    );
    expect(model.content.forms[0]).toMatchObject({
      form: "hablo",
      acceptedVariations: ["hablé"],
    });
  });
});
