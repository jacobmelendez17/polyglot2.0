import { describe, expect, it } from "vitest";

import {
  buildConjugationLessonEditorModel,
  EMPTY_CONJUGATION_LESSON_CONTENT,
  getConjugationConfig,
  type ConjugationLessonContent,
} from "@/domains/curriculum/conjugation";

import {
  adminConjugationLessonCommandResultSchema,
  adminConjugationLessonEditorSchema,
  adminConjugationLessonListSchema,
} from "./admin-conjugation-lesson-contract";
import {
  buildAdminConjugationLessonCommandResult,
  buildAdminConjugationLessonEditor,
  buildAdminConjugationLessonList,
} from "./admin-conjugation-lesson-views";
import type {
  ConjugationLessonCommandResult,
  ConjugationLessonCoveragePage,
} from "./conjugation-lesson-service";

const CONFIG = getConjugationConfig("es-MX")!;
const TENSE = CONFIG.tenses[0]!;
const LESSON_ID = "internal-lesson-row-id";

const COMPLETE: ConjugationLessonContent = {
  ...EMPTY_CONJUGATION_LESSON_CONTENT,
  tenseUsage: "What is true now.",
  explanation: "Drop the ending and add the new one.",
  examples: [{ sentence: "Yo hablo.", translation: "I speak." }],
};

describe("buildAdminConjugationLessonList", () => {
  it("reduces the coverage to what the list shows, with the tenses to choose from", () => {
    const page: ConjugationLessonCoveragePage = {
      rows: [
        {
          key: "ar",
          title: "Regular -AR verbs · Present indicative",
          coverage: "published",
        },
        {
          key: "er",
          title: "Regular -ER verbs · Present indicative",
          coverage: "missing",
        },
      ],
    };

    const list = buildAdminConjugationLessonList({
      page,
      config: CONFIG,
      tense: TENSE,
    });

    expect(list).toEqual({
      tense: { code: "present_indicative", label: "Present indicative" },
      tenses: [{ code: "present_indicative", label: "Present indicative" }],
      items: [
        {
          key: "ar",
          title: "Regular -AR verbs · Present indicative",
          coverage: "published",
        },
        {
          key: "er",
          title: "Regular -ER verbs · Present indicative",
          coverage: "missing",
        },
      ],
    });
    expect(adminConjugationLessonListSchema.parse(list)).toEqual(list);
  });

  it("copies field by field, so a row that gains a field cannot leak it", () => {
    const page = {
      rows: [
        {
          key: "ar",
          title: "t",
          coverage: "missing",
          lessonId: LESSON_ID,
        },
      ],
    } as unknown as ConjugationLessonCoveragePage;

    const list = buildAdminConjugationLessonList({
      page,
      config: CONFIG,
      tense: TENSE,
    });

    expect(JSON.stringify(list)).not.toContain(LESSON_ID);
  });
});

describe("buildAdminConjugationLessonEditor", () => {
  const shared = (
    stored: Parameters<typeof buildConjugationLessonEditorModel>[0]["stored"],
  ) =>
    buildConjugationLessonEditorModel({
      config: CONFIG,
      languageId: "lang-1",
      tenseCode: TENSE.code,
      address: { kind: "shared", groupCode: "ar" },
      verb: null,
      stored,
      verbForms: null,
    });

  it("is what the screen needs of a lesson nobody has started, and passes the response schema unchanged", () => {
    const editor = buildAdminConjugationLessonEditor(shared(null));

    expect(editor).toMatchObject({
      key: "ar",
      kind: "shared",
      languageId: "lang-1",
      languageCode: "es-MX",
      tense: { code: "present_indicative", label: "Present indicative" },
      group: { code: "ar", label: "-AR" },
      verb: null,
      record: null,
      live: null,
      readiness: { ready: false, issues: [] },
    });
    expect(editor.reference?.kind).toBe("endings");
    expect(adminConjugationLessonEditorSchema.parse(editor)).toEqual(editor);
  });

  it("carries the version and whether an edit is waiting, and never the row's own id", () => {
    const editor = buildAdminConjugationLessonEditor(
      shared({
        id: LESSON_ID,
        status: "published",
        version: 7,
        content: COMPLETE,
        draft: { ...COMPLETE, tenseUsage: "Draft." },
      }),
    );

    expect(editor.record).toEqual({
      status: "published",
      version: 7,
      hasDraft: true,
    });
    expect(editor.content.tenseUsage).toBe("Draft.");
    expect(editor.live?.tenseUsage).toBe("What is true now.");
    expect(JSON.stringify(editor)).not.toContain(LESSON_ID);
  });

  it("copies the content rather than sharing it with the model", () => {
    const model = shared({
      id: LESSON_ID,
      status: "pending",
      version: 1,
      content: COMPLETE,
      draft: null,
    });

    const editor = buildAdminConjugationLessonEditor(model);
    editor.content.examples.push({ sentence: "x", translation: "y" });

    expect(model.content.examples).toHaveLength(1);
  });

  it("names each problem with the section and the item it is about", () => {
    const editor = buildAdminConjugationLessonEditor(
      shared({
        id: LESSON_ID,
        status: "pending",
        version: 1,
        content: { ...COMPLETE, examples: [], explanation: null },
        draft: null,
      }),
    );

    expect(editor.readiness.ready).toBe(false);
    expect(editor.readiness.issues).toEqual([
      expect.objectContaining({
        code: "missing_explanation",
        field: "explanation",
      }),
      expect.objectContaining({ code: "missing_example", field: "examples" }),
    ]);
    // An issue about a whole section carries no item position.
    expect(editor.readiness.issues[0]).not.toHaveProperty("index");
  });

  it("carries a verb's own forms, split where they depart, for an irregular lesson", () => {
    const editor = buildAdminConjugationLessonEditor(
      buildConjugationLessonEditorModel({
        config: CONFIG,
        languageId: "lang-1",
        tenseCode: TENSE.code,
        address: { kind: "irregular", learningItemId: "verb-1" },
        verb: {
          learningItemId: "verb-1",
          term: "tener",
          meaning: "to have",
          levelNumber: 3,
        },
        stored: null,
        verbForms: {
          yo: "tengo",
          tu: "tienes",
          el: "tiene",
          nosotros: "tenemos",
          ustedes: "tienen",
          ellos: "tienen",
        },
      }),
    );

    expect(editor.verb).toEqual({
      learningItemId: "verb-1",
      term: "tener",
      meaning: "to have",
      levelNumber: 3,
    });
    expect(editor.reference?.kind).toBe("forms");
    const yo =
      editor.reference?.kind === "forms"
        ? editor.reference.forms.find((row) => row.subjectCode === "yo")
        : undefined;
    expect(yo?.breakdown).toEqual({
      lead: "",
      stem: "ten",
      ending: "go",
      followsRegularPattern: false,
    });
    expect(adminConjugationLessonEditorSchema.parse(editor)).toEqual(editor);
  });
});

describe("buildAdminConjugationLessonCommandResult", () => {
  it("is where the lesson stands now, with the tense named as the client sent it", () => {
    const result: ConjugationLessonCommandResult = {
      key: "ar",
      kind: "shared",
      tenseCode: "present_indicative",
      lessonId: LESSON_ID,
      status: "published",
      version: 3,
      hasDraft: false,
      changed: true,
    };

    const built = buildAdminConjugationLessonCommandResult(result);

    expect(built).toEqual({
      key: "ar",
      tense: "present_indicative",
      status: "published",
      version: 3,
      hasDraft: false,
      changed: true,
    });
    expect(JSON.stringify(built)).not.toContain(LESSON_ID);
    expect(adminConjugationLessonCommandResultSchema.parse(built)).toEqual(
      built,
    );
  });
});
