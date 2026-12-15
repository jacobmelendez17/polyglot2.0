import { describe, expect, it } from "vitest";

import {
  CONJUGATION_ARCHIVE_REASON_MAX,
  CONJUGATION_LIST_MAX_PAGE_SIZE,
  CONJUGATION_LIST_PAGE_SIZE,
  CONJUGATION_LIST_SORT,
  adminConjugationArchiveRequestSchema,
  adminConjugationCommandResultSchema,
  adminConjugationDiscardDraftRequestSchema,
  adminConjugationEditorQuerySchema,
  adminConjugationEditorSchema,
  adminConjugationListQuerySchema,
  adminConjugationPageSchema,
  adminConjugationPathSchema,
  adminConjugationPublishRequestSchema,
  adminConjugationRestoreRequestSchema,
  adminConjugationSaveRequestSchema,
} from "./admin-conjugation-contract";

const ID = "0d6c6fb8-2d7c-4a08-9d3b-7b2bd2a3f0a1";
const KEY = "0881836c-de9a-4dc5-84f7-1dd28b8fa439";

describe("the coverage list's query", () => {
  it("defaults the page, and requires only a language", () => {
    expect(adminConjugationListQuerySchema.parse({ language: ID })).toEqual({
      language: ID,
      offset: 0,
      limit: CONJUGATION_LIST_PAGE_SIZE,
    });
    expect(adminConjugationListQuerySchema.safeParse({}).success).toBe(false);
  });

  it("reads numbers from a query string, trims a search, and bounds the page", () => {
    expect(
      adminConjugationListQuerySchema.parse({
        language: ID,
        search: "  hab ",
        offset: "50",
        limit: String(CONJUGATION_LIST_MAX_PAGE_SIZE),
        coverage: "changes_pending",
        tense: "present_indicative",
        level: ID,
      }),
    ).toMatchObject({
      search: "hab",
      offset: 50,
      limit: CONJUGATION_LIST_MAX_PAGE_SIZE,
    });
    for (const bad of [
      { offset: "-1" },
      { limit: "0" },
      { limit: String(CONJUGATION_LIST_MAX_PAGE_SIZE + 1) },
      { search: "x".repeat(101) },
      { coverage: "draft" },
      { level: "one" },
    ]) {
      expect(
        adminConjugationListQuerySchema.safeParse({ language: ID, ...bad })
          .success,
      ).toBe(false);
    }
  });

  it("is strict: a sort, a cursor or any parameter it does not implement is refused", () => {
    for (const extra of [
      { sort: "term" },
      { cursor: "x" },
      { status: "draft" },
    ]) {
      expect(
        adminConjugationListQuerySchema.safeParse({ language: ID, ...extra })
          .success,
      ).toBe(false);
    }
  });

  it("has exactly one ordering", () => {
    expect(CONJUGATION_LIST_SORT).toEqual({
      field: "level_position",
      order: "ASC",
    });
  });
});

describe("the editor's path and query", () => {
  it("names the verb by id, and the tense optionally", () => {
    expect(
      adminConjugationPathSchema.safeParse({ learningItemId: ID }).success,
    ).toBe(true);
    expect(
      adminConjugationPathSchema.safeParse({ learningItemId: "hablar" })
        .success,
    ).toBe(false);
    expect(adminConjugationEditorQuerySchema.parse({})).toEqual({});
    expect(
      adminConjugationEditorQuerySchema.parse({ tense: "present_indicative" }),
    ).toEqual({ tense: "present_indicative" });
    expect(
      adminConjugationEditorQuerySchema.safeParse({ sort: "x" }).success,
    ).toBe(false);
  });
});

describe("the save command", () => {
  const SAVE = {
    tense: "present_indicative",
    expectedVersion: null,
    classification: "regular",
    explanation: null,
    forms: [{ subjectCode: "yo", form: "hablo", acceptedVariations: [] }],
    idempotencyKey: KEY,
  };

  it("accepts a creation and an edit", () => {
    expect(adminConjugationSaveRequestSchema.safeParse(SAVE).success).toBe(
      true,
    );
    expect(
      adminConjugationSaveRequestSchema.safeParse({
        ...SAVE,
        expectedVersion: 4,
      }).success,
    ).toBe(true);
  });

  it("trims what it is given, and refuses what cannot be a form", () => {
    const parsed = adminConjugationSaveRequestSchema.parse({
      ...SAVE,
      explanation: "  A note. ",
      forms: [
        {
          subjectCode: " yo ",
          form: "  hablo ",
          acceptedVariations: [" hablé "],
        },
      ],
    });
    expect(parsed.explanation).toBe("A note.");
    expect(parsed.forms[0]).toEqual({
      subjectCode: "yo",
      form: "hablo",
      acceptedVariations: ["hablé"],
    });
    for (const bad of [
      { forms: [{ subjectCode: "yo", form: " ", acceptedVariations: [] }] },
      {
        forms: [
          { subjectCode: "yo", form: "a".repeat(61), acceptedVariations: [] },
        ],
      },
      {
        forms: [
          {
            subjectCode: "yo",
            form: "hablo",
            acceptedVariations: ["a", "b", "c", "d", "e", "f", "g"],
          },
        ],
      },
      { explanation: "x".repeat(1001) },
      { classification: "mixed" },
      { expectedVersion: 0 },
    ]) {
      expect(
        adminConjugationSaveRequestSchema.safeParse({ ...SAVE, ...bad })
          .success,
      ).toBe(false);
    }
  });

  it("refuses one subject twice, and more subjects than any chart has", () => {
    const form = (subjectCode: string) => ({
      subjectCode,
      form: "x",
      acceptedVariations: [],
    });
    expect(
      adminConjugationSaveRequestSchema.safeParse({
        ...SAVE,
        forms: [form("yo"), form("yo")],
      }).success,
    ).toBe(false);
    expect(
      adminConjugationSaveRequestSchema.safeParse({
        ...SAVE,
        forms: Array.from({ length: 13 }, (_, i) => form(`s${i}`)),
      }).success,
    ).toBe(false);
  });

  it("cannot be made to name an actor, a verb, a status or where a form came from", () => {
    for (const extra of [
      { actorUserId: ID },
      { learningItemId: ID },
      { status: "published" },
      { origin: "generated" },
    ]) {
      expect(
        adminConjugationSaveRequestSchema.safeParse({ ...SAVE, ...extra })
          .success,
      ).toBe(false);
    }
    expect(
      adminConjugationSaveRequestSchema.safeParse({
        ...SAVE,
        forms: [
          {
            subjectCode: "yo",
            form: "hablo",
            acceptedVariations: [],
            origin: "authored",
          },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("the other commands", () => {
  const BASE = {
    tense: "present_indicative",
    expectedVersion: 2,
    idempotencyKey: KEY,
  };

  it.each([
    ["publish", adminConjugationPublishRequestSchema],
    ["archive", adminConjugationArchiveRequestSchema],
    ["restore", adminConjugationRestoreRequestSchema],
    ["discard-draft", adminConjugationDiscardDraftRequestSchema],
  ] as const)(
    "%s needs the version the caller saw, a tense and a key, and nothing else",
    (_name, schema) => {
      expect(schema.safeParse(BASE).success).toBe(true);
      for (const bad of [
        { expectedVersion: undefined },
        { expectedVersion: null },
        { expectedVersion: 0 },
        { tense: undefined },
        { idempotencyKey: "retry" },
        { actorUserId: ID },
      ]) {
        expect(schema.safeParse({ ...BASE, ...bad }).success).toBe(false);
      }
    },
  );

  it("archive takes an optional, bounded, non-blank reason", () => {
    const parse = (reason: unknown) =>
      adminConjugationArchiveRequestSchema.safeParse({ ...BASE, reason });
    expect(parse("Wrong forms").success).toBe(true);
    expect(parse("x".repeat(CONJUGATION_ARCHIVE_REASON_MAX)).success).toBe(
      true,
    );
    expect(parse("x".repeat(CONJUGATION_ARCHIVE_REASON_MAX + 1)).success).toBe(
      false,
    );
    expect(parse("   ").success).toBe(false);
  });
});

describe("the answers", () => {
  it("a command's answer is where the conjugation stands now", () => {
    const answer = {
      id: ID,
      tense: "present_indicative",
      status: "pending",
      version: 2,
      hasDraft: false,
      changed: true,
    };
    expect(
      adminConjugationCommandResultSchema.parse({
        ...answer,
        extra: "stripped",
      }),
    ).toEqual(answer);
    expect(
      adminConjugationCommandResultSchema.safeParse({
        ...answer,
        status: "draft",
      }).success,
    ).toBe(false);
    expect(
      adminConjugationCommandResultSchema.safeParse({ ...answer, version: 0 })
        .success,
    ).toBe(false);
  });

  it("a page needs every count and at least one tense", () => {
    const page = {
      items: [],
      total: 0,
      counts: {
        missing: 0,
        pending: 0,
        published: 0,
        changes_pending: 0,
        archived: 0,
      },
      tense: { code: "t", label: "T" },
      tenses: [{ code: "t", label: "T" }],
      subjectCount: 6,
    };
    expect(adminConjugationPageSchema.safeParse(page).success).toBe(true);
    expect(
      adminConjugationPageSchema.safeParse({ ...page, tenses: [] }).success,
    ).toBe(false);
    expect(
      adminConjugationPageSchema.safeParse({ ...page, counts: { missing: 0 } })
        .success,
    ).toBe(false);
    expect(
      adminConjugationPageSchema.safeParse({ ...page, subjectCount: 0 })
        .success,
    ).toBe(false);
  });

  it("an editor says why the rules decline, or what they suggest — never both", () => {
    const editor = {
      id: ID,
      verb: {
        languageId: "lang-1",
        languageCode: "es-MX",
        term: "hablar",
        meaning: "to speak",
        levelNumber: 1,
        status: "published",
      },
      tense: { code: "t", label: "T" },
      subjects: [{ code: "yo", label: "yo" }],
      record: null,
      content: { classification: null, explanation: null, forms: [] },
      live: null,
      generation: { status: "available", forms: { yo: "hablo" } },
      readiness: { ready: false, issues: [] },
    };
    expect(adminConjugationEditorSchema.safeParse(editor).success).toBe(true);
    expect(
      adminConjugationEditorSchema.safeParse({
        ...editor,
        generation: {
          status: "unavailable",
          reason: "known_irregular",
          message: "No.",
        },
      }).success,
    ).toBe(true);
    expect(
      adminConjugationEditorSchema.safeParse({
        ...editor,
        generation: {
          status: "unavailable",
          reason: "because",
          message: "No.",
        },
      }).success,
    ).toBe(false);
    expect(
      adminConjugationEditorSchema.safeParse({
        ...editor,
        record: { status: "draft", version: 1, hasDraft: false },
      }).success,
    ).toBe(false);
  });
});
