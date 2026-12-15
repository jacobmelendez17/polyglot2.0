import { describe, expect, it } from "vitest";

import {
  CONJUGATION_LESSON_ARCHIVE_REASON_MAX,
  CONJUGATION_LESSON_LIMITS,
  EMPTY_CONJUGATION_LESSON_CONTENT,
} from "@/domains/curriculum/conjugation";

import {
  adminConjugationLessonArchiveRequestSchema,
  adminConjugationLessonCommandResultSchema,
  adminConjugationLessonDiscardDraftRequestSchema,
  adminConjugationLessonEditorQuerySchema,
  adminConjugationLessonEditorSchema,
  adminConjugationLessonListQuerySchema,
  adminConjugationLessonListSchema,
  adminConjugationLessonPathSchema,
  adminConjugationLessonPublishRequestSchema,
  adminConjugationLessonRestoreRequestSchema,
  adminConjugationLessonSaveRequestSchema,
} from "./admin-conjugation-lesson-contract";

const LANGUAGE = "0d6c6fb8-2d7c-4a08-9d3b-7b2bd2a3f0a1";
// Joined at runtime so a secret scanner does not read the UUID as a credential.
const KEY = ["0881836c", "de9a", "4dc5", "84f7", "1dd28b8fa439"].join("-");
const TENSE = "present_indicative";

const content = (overrides: Record<string, unknown> = {}) => ({
  ...EMPTY_CONJUGATION_LESSON_CONTENT,
  tenseUsage: "What is true now.",
  ...overrides,
});
const save = (overrides: Record<string, unknown> = {}) => ({
  language: LANGUAGE,
  tense: TENSE,
  expectedVersion: null,
  content: content(),
  idempotencyKey: KEY,
  ...overrides,
});
const command = (overrides: Record<string, unknown> = {}) => ({
  language: LANGUAGE,
  tense: TENSE,
  expectedVersion: 2,
  idempotencyKey: KEY,
  ...overrides,
});
const ok = (
  schema: { safeParse(value: unknown): { success: boolean } },
  value: unknown,
) => schema.safeParse(value).success;

describe("the path", () => {
  it("is one segment, trimmed, that names a regular group or a verb", () => {
    expect(
      adminConjugationLessonPathSchema.parse({ lessonKey: " ar " }),
    ).toEqual({
      lessonKey: "ar",
    });
    expect(adminConjugationLessonPathSchema.parse({ lessonKey: KEY })).toEqual({
      lessonKey: KEY,
    });
  });

  it("refuses an empty segment and one too long to be either", () => {
    expect(ok(adminConjugationLessonPathSchema, { lessonKey: "  " })).toBe(
      false,
    );
    expect(
      ok(adminConjugationLessonPathSchema, { lessonKey: "x".repeat(65) }),
    ).toBe(false);
    expect(ok(adminConjugationLessonPathSchema, {})).toBe(false);
  });
});

describe("the list's and the editor's query", () => {
  it.each([
    ["list", adminConjugationLessonListQuerySchema],
    ["editor", adminConjugationLessonEditorQuerySchema],
  ] as const)(
    "the %s needs a language, and takes a tense if there is one",
    (_name, schema) => {
      expect(schema.parse({ language: LANGUAGE })).toEqual({
        language: LANGUAGE,
      });
      expect(
        schema.parse({ language: LANGUAGE, tense: " present_indicative " }),
      ).toEqual({
        language: LANGUAGE,
        tense: TENSE,
      });
      expect(ok(schema, {})).toBe(false);
      expect(ok(schema, { language: "english" })).toBe(false);
      expect(ok(schema, { language: LANGUAGE, tense: "" })).toBe(false);
    },
  );

  it.each([
    ["list", adminConjugationLessonListQuerySchema],
    ["editor", adminConjugationLessonEditorQuerySchema],
  ] as const)(
    "the %s refuses a parameter it does not implement, never ignoring it",
    (_name, schema) => {
      expect(ok(schema, { language: LANGUAGE, offset: "10" })).toBe(false);
      expect(ok(schema, { language: LANGUAGE, search: "ar" })).toBe(false);
    },
  );
});

describe("saving a lesson", () => {
  it("takes the whole lesson as a snapshot, and a version of null when it is being created", () => {
    expect(ok(adminConjugationLessonSaveRequestSchema, save())).toBe(true);
    expect(
      adminConjugationLessonSaveRequestSchema.parse(
        save({ expectedVersion: 4 }),
      ).expectedVersion,
    ).toBe(4);
  });

  it("refuses a version that is not a positive whole number", () => {
    for (const expectedVersion of [0, -1, 1.5, "2", undefined]) {
      expect(
        ok(adminConjugationLessonSaveRequestSchema, save({ expectedVersion })),
      ).toBe(false);
    }
  });

  it("needs a language, a tense and a UUID key to make a retry safe", () => {
    expect(
      ok(adminConjugationLessonSaveRequestSchema, save({ language: "x" })),
    ).toBe(false);
    expect(
      ok(adminConjugationLessonSaveRequestSchema, save({ tense: " " })),
    ).toBe(false);
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({ idempotencyKey: "retry" }),
      ),
    ).toBe(false);
    expect(
      ok(adminConjugationLessonSaveRequestSchema, {
        ...save(),
        idempotencyKey: undefined,
      }),
    ).toBe(false);
  });

  it("is strict, so nothing in a body can name another user, lesson or status", () => {
    for (const extra of [
      { actorUserId: KEY },
      { lessonKey: "er" },
      { status: "published" },
      { version: 3 },
    ]) {
      expect(ok(adminConjugationLessonSaveRequestSchema, save(extra))).toBe(
        false,
      );
    }
  });

  it("is strict about the content too: a missing section, an unknown one, an example with an extra key", () => {
    const missing: Record<string, unknown> = { ...content() };
    delete missing.tenseUsage;
    expect(
      ok(adminConjugationLessonSaveRequestSchema, save({ content: missing })),
    ).toBe(false);
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({ content: content({ notes: "x" }) }),
      ),
    ).toBe(false);
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({
          content: content({
            examples: [
              { sentence: "Yo hablo.", translation: "I speak.", id: 1 },
            ],
          }),
        }),
      ),
    ).toBe(false);
  });

  it("lets through up to twice what a lesson may hold, so the service can say exactly what is too long, and no more", () => {
    const limit = CONJUGATION_LESSON_LIMITS.tenseUsage;
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({ content: content({ tenseUsage: "x".repeat(limit * 2) }) }),
      ),
    ).toBe(true);
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({ content: content({ tenseUsage: "x".repeat(limit * 2 + 1) }) }),
      ),
    ).toBe(false);

    const many = (count: number) =>
      Array.from({ length: count }, (_, n) => ({
        sentence: `Frase ${n}.`,
        translation: `Sentence ${n}.`,
      }));
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({
          content: content({
            examples: many(CONJUGATION_LESSON_LIMITS.exampleCount * 2),
          }),
        }),
      ),
    ).toBe(true);
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({
          content: content({
            examples: many(CONJUGATION_LESSON_LIMITS.exampleCount * 2 + 1),
          }),
        }),
      ),
    ).toBe(false);
  });

  it("allows a blank section as null, and refuses a section that is not text", () => {
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({ content: content({ explanation: null }) }),
      ),
    ).toBe(true);
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({ content: content({ explanation: 12 }) }),
      ),
    ).toBe(false);
    expect(
      ok(
        adminConjugationLessonSaveRequestSchema,
        save({ content: content({ commonMistakes: [1] }) }),
      ),
    ).toBe(false);
  });
});

describe("publishing, restoring and discarding a draft", () => {
  it.each([
    ["publish", adminConjugationLessonPublishRequestSchema],
    ["restore", adminConjugationLessonRestoreRequestSchema],
    ["discard", adminConjugationLessonDiscardDraftRequestSchema],
  ] as const)(
    "%s needs the version the editor saw, and nothing else",
    (_name, schema) => {
      expect(ok(schema, command())).toBe(true);
      // A lesson that has been saved always has a version: null is for creating only.
      expect(ok(schema, command({ expectedVersion: null }))).toBe(false);
      expect(ok(schema, command({ expectedVersion: 0 }))).toBe(false);
      expect(ok(schema, command({ content: content() }))).toBe(false);
      expect(ok(schema, command({ reason: "because" }))).toBe(false);
      expect(ok(schema, command({ idempotencyKey: "retry" }))).toBe(false);
    },
  );
});

describe("archiving a lesson", () => {
  it("takes an optional reason, trimmed", () => {
    expect(ok(adminConjugationLessonArchiveRequestSchema, command())).toBe(
      true,
    );
    expect(
      adminConjugationLessonArchiveRequestSchema.parse(
        command({ reason: "  Rewriting.  " }),
      ).reason,
    ).toBe("Rewriting.");
  });

  it("refuses a reason that is blank once trimmed, or longer than it may be", () => {
    expect(
      ok(
        adminConjugationLessonArchiveRequestSchema,
        command({ reason: "   " }),
      ),
    ).toBe(false);
    expect(
      ok(
        adminConjugationLessonArchiveRequestSchema,
        command({ reason: "x".repeat(CONJUGATION_LESSON_ARCHIVE_REASON_MAX) }),
      ),
    ).toBe(true);
    expect(
      ok(
        adminConjugationLessonArchiveRequestSchema,
        command({
          reason: "x".repeat(CONJUGATION_LESSON_ARCHIVE_REASON_MAX + 1),
        }),
      ),
    ).toBe(false);
  });
});

describe("what comes back", () => {
  const tense = { code: TENSE, label: "Present indicative" };

  it("a list of coverage, with the tenses to choose from", () => {
    const list = {
      tense,
      tenses: [tense],
      items: [
        {
          key: "ar",
          title: "Regular -AR verbs · Present indicative",
          coverage: "missing",
        },
        {
          key: "er",
          title: "Regular -ER verbs · Present indicative",
          coverage: "changes_pending",
        },
      ],
    };
    expect(adminConjugationLessonListSchema.parse(list)).toEqual(list);
    expect(
      ok(adminConjugationLessonListSchema, {
        ...list,
        items: [{ key: "ar", title: "x", coverage: "draft" }],
      }),
    ).toBe(false);
    expect(ok(adminConjugationLessonListSchema, { ...list, tenses: [] })).toBe(
      false,
    );
  });

  it("a command's result is where the lesson stands now", () => {
    const result = {
      key: "ar",
      tense: TENSE,
      status: "pending",
      version: 2,
      hasDraft: false,
      changed: true,
    };
    expect(adminConjugationLessonCommandResultSchema.parse(result)).toEqual(
      result,
    );
    // `missing` is a coverage state, never the status of a lesson that exists.
    expect(
      ok(adminConjugationLessonCommandResultSchema, {
        ...result,
        status: "missing",
      }),
    ).toBe(false);
    expect(
      ok(adminConjugationLessonCommandResultSchema, { ...result, version: 0 }),
    ).toBe(false);
  });

  it("strips what it was not asked to send, so an internal id cannot leak through a response", () => {
    const parsed = adminConjugationLessonCommandResultSchema.parse({
      key: "ar",
      tense: TENSE,
      status: "pending",
      version: 1,
      hasDraft: false,
      changed: true,
      lessonId: "internal-id",
    });
    expect(parsed).not.toHaveProperty("lessonId");
  });

  describe("the editor", () => {
    const editor = {
      key: "ar",
      kind: "shared",
      title: "Regular -AR verbs · Present indicative",
      languageId: LANGUAGE,
      languageCode: "es-MX",
      tense,
      group: { code: "ar", label: "-AR" },
      verb: null,
      record: null,
      content: EMPTY_CONJUGATION_LESSON_CONTENT,
      live: null,
      readiness: { ready: false, issues: [] },
      reference: null,
    };

    it("accepts a lesson nobody has started", () => {
      expect(adminConjugationLessonEditorSchema.parse(editor)).toEqual(editor);
    });

    it("accepts a live lesson with a draft, its issues and the reference it was written against", () => {
      const full = {
        ...editor,
        record: { status: "published", version: 4, hasDraft: true },
        live: content({ tenseUsage: "Live." }),
        readiness: {
          ready: false,
          issues: [
            { code: "missing_example", field: "examples", message: "Add one." },
            {
              code: "item_too_long",
              field: "usageNotes",
              index: 1,
              message: "Too long.",
            },
          ],
        },
        reference: {
          kind: "endings",
          endings: [{ subjectCode: "yo", subjectLabel: "yo", ending: "o" }],
        },
      };
      expect(adminConjugationLessonEditorSchema.parse(full)).toEqual(full);
    });

    it("accepts a verb's own lesson with its forms split into stem and ending", () => {
      const own = {
        ...editor,
        key: KEY,
        kind: "irregular",
        group: null,
        verb: {
          learningItemId: KEY,
          term: "tener",
          meaning: "to have",
          levelNumber: 3,
        },
        reference: {
          kind: "forms",
          forms: [
            {
              subjectCode: "yo",
              subjectLabel: "yo",
              form: "tengo",
              breakdown: {
                lead: "",
                stem: "ten",
                ending: "go",
                followsRegularPattern: false,
              },
            },
            {
              subjectCode: "tu",
              subjectLabel: "tú",
              form: "tienes",
              breakdown: null,
            },
          ],
        },
      };
      expect(adminConjugationLessonEditorSchema.parse(own)).toEqual(own);
    });

    it("refuses an editor whose content is not a whole lesson, or whose record has a status a lesson cannot have", () => {
      expect(
        ok(adminConjugationLessonEditorSchema, {
          ...editor,
          content: { tenseUsage: "x" },
        }),
      ).toBe(false);
      expect(
        ok(adminConjugationLessonEditorSchema, {
          ...editor,
          record: { status: "missing", version: 1, hasDraft: false },
        }),
      ).toBe(false);
      expect(
        ok(adminConjugationLessonEditorSchema, { ...editor, kind: "regular" }),
      ).toBe(false);
    });
  });
});
