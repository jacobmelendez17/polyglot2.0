import { describe, expect, it } from "vitest";

import {
  buildConjugationEditorModel,
  getConjugationConfig,
} from "@/domains/curriculum/conjugation";

import {
  adminConjugationCommandResultSchema,
  adminConjugationEditorSchema,
  adminConjugationPageSchema,
} from "./admin-conjugation-contract";
import {
  buildAdminConjugationCommandResult,
  buildAdminConjugationEditor,
  buildAdminConjugationPage,
} from "./admin-conjugation-views";

const CONFIG = getConjugationConfig("es-MX")!;
const TENSE = CONFIG.tenses[0]!;

describe("buildAdminConjugationPage", () => {
  const page = {
    rows: [
      {
        learningItemId: "verb-1",
        term: "hablar",
        primaryMeaning: "to speak",
        levelNumber: 2,
        coverage: "published" as const,
        classification: "regular" as const,
        liveFormCount: 6,
        // A field the contract does not name must not ride along.
        internal: "secret",
      },
    ],
    total: 41,
    counts: {
      missing: 4,
      pending: 1,
      published: 30,
      changes_pending: 5,
      archived: 1,
    },
  };

  it("names exactly the contract's keys, field by field", () => {
    const built = buildAdminConjugationPage({
      page,
      config: CONFIG,
      tense: TENSE,
    });
    expect(adminConjugationPageSchema.parse(built)).toEqual(built);
    expect(Object.keys(built).sort()).toEqual([
      "counts",
      "items",
      "subjectCount",
      "tense",
      "tenses",
      "total",
    ]);
    expect(Object.keys(built.items[0]!).sort()).toEqual([
      "classification",
      "coverage",
      "formCount",
      "id",
      "levelNumber",
      "meaning",
      "term",
    ]);
    expect(JSON.stringify(built)).not.toContain("secret");
  });

  it("names the verb by its learning-item id, and says how big a complete chart is", () => {
    const built = buildAdminConjugationPage({
      page,
      config: CONFIG,
      tense: TENSE,
    });
    expect(built.items[0]).toMatchObject({
      id: "verb-1",
      meaning: "to speak",
      formCount: 6,
    });
    expect(built.subjectCount).toBe(6);
    expect(built.tense).toEqual({
      code: "present_indicative",
      label: "Present indicative",
    });
    expect(built.tenses).toEqual([
      { code: "present_indicative", label: "Present indicative" },
    ]);
    expect(built.total).toBe(41);
  });
});

describe("buildAdminConjugationEditor", () => {
  const model = buildConjugationEditorModel({
    verb: {
      learningItemId: "verb-1",
      languageId: "lang-1",
      languageCode: "es-MX",
      term: "hablar",
      meaning: "to speak",
      levelNumber: 2,
      status: "published",
    },
    tenseCode: TENSE.code,
    config: CONFIG,
    stored: null,
    draft: null,
  });

  it("names exactly the contract's keys, and none of the model's internals", () => {
    const built = buildAdminConjugationEditor({
      ...model,
      verb: { ...model.verb, languageId: "lang-1" },
    });
    expect(adminConjugationEditorSchema.parse(built)).toEqual(built);
    expect(Object.keys(built).sort()).toEqual([
      "content",
      "generation",
      "id",
      "live",
      "readiness",
      "record",
      "subjects",
      "tense",
      "verb",
    ]);
    expect(Object.keys(built.verb).sort()).toEqual([
      "languageCode",
      "languageId",
      "levelNumber",
      "meaning",
      "status",
      "term",
    ]);
    // The verb's language id is part of the verb — the editor links to the verb's
    // lesson, which is addressed by it — and is the *only* place it appears: no
    // other part of the model carries it.
    expect(built.verb.languageId).toBe("lang-1");
    expect(JSON.stringify({ ...built, verb: undefined })).not.toContain(
      "lang-1",
    );
  });

  it("carries the suggestion when the rules have one, and the reason in words when they decline", () => {
    expect(buildAdminConjugationEditor(model).generation).toMatchObject({
      status: "available",
      forms: { yo: "hablo" },
    });
    const tener = buildConjugationEditorModel({
      verb: { ...model.verb, term: "tener" },
      tenseCode: TENSE.code,
      config: CONFIG,
      stored: null,
      draft: null,
    });
    const declined = buildAdminConjugationEditor(tener).generation;
    expect(declined).toMatchObject({
      status: "unavailable",
      reason: "known_irregular",
    });
    expect(declined.status === "unavailable" && declined.message).toContain(
      "tener",
    );
  });

  it("leaves out an issue's subject when it is not about one", () => {
    const issue = buildAdminConjugationEditor({
      ...model,
      readiness: {
        ready: false,
        issues: [
          { code: "explanation_too_long", message: "Too long." },
          {
            code: "missing_form",
            subjectCode: "yo",
            message: "yo: enter the form.",
          },
        ],
      },
    }).readiness.issues;
    expect(issue[0]).toEqual({
      code: "explanation_too_long",
      message: "Too long.",
    });
    expect(issue[1]).toEqual({
      code: "missing_form",
      subjectCode: "yo",
      message: "yo: enter the form.",
    });
  });
});

describe("buildAdminConjugationCommandResult", () => {
  it("answers where the conjugation stands, and not the record's own id", () => {
    const built = buildAdminConjugationCommandResult({
      learningItemId: "verb-1",
      tenseCode: "present_indicative",
      conjugationId: "conj-1",
      status: "published",
      version: 3,
      hasDraft: false,
      changed: true,
    });
    expect(adminConjugationCommandResultSchema.parse(built)).toEqual(built);
    expect(built).toEqual({
      id: "verb-1",
      tense: "present_indicative",
      status: "published",
      version: 3,
      hasDraft: false,
      changed: true,
    });
  });
});
