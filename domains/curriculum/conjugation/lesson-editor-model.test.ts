import { describe, expect, it } from "vitest";

import { getConjugationConfig } from "./conjugation-config";
import {
  buildConjugationLessonEditorModel,
  type ConjugationLessonEditorInput,
} from "./lesson-editor-model";
import {
  EMPTY_CONJUGATION_LESSON_CONTENT,
  type ConjugationLessonContent,
} from "./lesson-content-rules";

const CONFIG = getConjugationConfig("es-MX")!;
const PRESENT = "present_indicative";
const LANGUAGE_ID = "lang-1";

const COMPLETE: ConjugationLessonContent = {
  ...EMPTY_CONJUGATION_LESSON_CONTENT,
  tenseUsage: "What is true now.",
  explanation: "Drop the ending and add the new one.",
  examples: [{ sentence: "Yo hablo.", translation: "I speak." }],
};
const INCOMPLETE: ConjugationLessonContent = {
  ...EMPTY_CONJUGATION_LESSON_CONTENT,
  tenseUsage: "What is true now.",
};

const TENER = {
  learningItemId: "verb-1",
  term: "tener",
  meaning: "to have",
  levelNumber: 3,
};
const TENER_FORMS = {
  yo: "tengo",
  nosotros: "tenemos",
  tu: "tienes",
  ustedes: "tienen",
  el: "tiene",
  ellos: "tienen",
};

function shared(
  overrides: Partial<ConjugationLessonEditorInput> = {},
): ConjugationLessonEditorInput {
  return {
    config: CONFIG,
    languageId: LANGUAGE_ID,
    tenseCode: PRESENT,
    address: { kind: "shared", groupCode: "ar" },
    verb: null,
    stored: null,
    verbForms: null,
    ...overrides,
  };
}
function irregular(
  overrides: Partial<ConjugationLessonEditorInput> = {},
): ConjugationLessonEditorInput {
  return shared({
    address: { kind: "irregular", learningItemId: TENER.learningItemId },
    verb: TENER,
    verbForms: TENER_FORMS,
    ...overrides,
  });
}
const stored = (
  overrides: Partial<NonNullable<ConjugationLessonEditorInput["stored"]>> = {},
): NonNullable<ConjugationLessonEditorInput["stored"]> => ({
  id: "lesson-1",
  status: "pending",
  version: 3,
  content: COMPLETE,
  draft: null,
  ...overrides,
});

describe("buildConjugationLessonEditorModel — a lesson nobody has started", () => {
  const model = buildConjugationLessonEditorModel(shared());

  it("is empty, with no record, nothing live and nothing standing in the way yet", () => {
    expect(model).toMatchObject({
      key: "ar",
      kind: "shared",
      title: "Regular -AR verbs · Present indicative",
      language: { id: LANGUAGE_ID, code: "es-MX" },
      tense: { code: PRESENT, label: "Present indicative" },
      group: { code: "ar", label: "-AR" },
      verb: null,
      record: null,
      content: EMPTY_CONJUGATION_LESSON_CONTENT,
      live: null,
      readiness: { ready: false, issues: [] },
    });
  });

  it("shows the endings the regular pattern gives, as the reference to write against", () => {
    expect(model.reference).toEqual({
      kind: "endings",
      endings: [
        { subjectCode: "yo", subjectLabel: "yo", ending: "o" },
        {
          subjectCode: "nosotros",
          subjectLabel: "nosotros / nosotras",
          ending: "amos",
        },
        { subjectCode: "tu", subjectLabel: "tú", ending: "as" },
        { subjectCode: "ustedes", subjectLabel: "ustedes", ending: "an" },
        { subjectCode: "el", subjectLabel: "él / ella / usted", ending: "a" },
        { subjectCode: "ellos", subjectLabel: "ellos / ellas", ending: "an" },
      ],
    });
  });
});

describe("buildConjugationLessonEditorModel — readiness", () => {
  it("says what stands in the way of publishing an unfinished pending lesson", () => {
    const model = buildConjugationLessonEditorModel(
      shared({ stored: stored({ content: INCOMPLETE }) }),
    );

    expect(model.readiness.ready).toBe(false);
    expect(model.readiness.issues.map((issue) => issue.code)).toEqual([
      "missing_explanation",
      "missing_example",
    ]);
    expect(model.record).toEqual({
      lessonId: "lesson-1",
      status: "pending",
      version: 3,
      hasDraft: false,
    });
  });

  it("is ready when a pending lesson has everything a learner needs", () => {
    expect(
      buildConjugationLessonEditorModel(shared({ stored: stored() })).readiness,
    ).toEqual({ ready: true, issues: [] });
  });

  it("is not ready when the lesson is live and nothing is waiting: there is nothing to publish", () => {
    const model = buildConjugationLessonEditorModel(
      shared({ stored: stored({ status: "published" }) }),
    );

    expect(model.readiness).toEqual({ ready: false, issues: [] });
    expect(model.live).toBeNull();
  });

  it("is not ready when the lesson is archived, however complete: it has to be restored first", () => {
    const model = buildConjugationLessonEditorModel(
      shared({ stored: stored({ status: "archived" }) }),
    );

    expect(model.readiness.ready).toBe(false);
    expect(model.record?.status).toBe("archived");
  });

  it("reads a status the column allows but nothing writes as pending", () => {
    const model = buildConjugationLessonEditorModel(
      shared({ stored: stored({ status: "draft" }) }),
    );

    expect(model.record?.status).toBe("pending");
    expect(model.readiness.ready).toBe(true);
  });

  it("judges what would be published — text that is clean once normalized counts as it will be saved", () => {
    const model = buildConjugationLessonEditorModel(
      shared({
        stored: stored({
          content: { ...COMPLETE, explanation: "   ", commonMistakes: [" "] },
        }),
      }),
    );

    expect(model.content.explanation).toBeNull();
    expect(model.content.commonMistakes).toEqual([]);
    expect(model.readiness.issues.map((issue) => issue.code)).toEqual([
      "missing_explanation",
    ]);
  });
});

describe("buildConjugationLessonEditorModel — a live lesson being edited", () => {
  const live: ConjugationLessonContent = { ...COMPLETE, tenseUsage: "Live." };
  const draft: ConjugationLessonContent = { ...COMPLETE, tenseUsage: "Draft." };

  it("shows the draft as what is being edited and says what is live", () => {
    const model = buildConjugationLessonEditorModel(
      shared({ stored: stored({ status: "published", content: live, draft }) }),
    );

    expect(model.content.tenseUsage).toBe("Draft.");
    expect(model.live?.tenseUsage).toBe("Live.");
    expect(model.record).toMatchObject({ status: "published", hasDraft: true });
    expect(model.readiness).toEqual({ ready: true, issues: [] });
  });

  it("judges the draft, not what is live, when saying whether it can be published", () => {
    const model = buildConjugationLessonEditorModel(
      shared({
        stored: stored({
          status: "published",
          content: live,
          draft: { ...draft, explanation: null },
        }),
      }),
    );

    expect(model.readiness.ready).toBe(false);
    expect(model.readiness.issues.map((issue) => issue.code)).toEqual([
      "missing_explanation",
    ]);
  });
});

describe("buildConjugationLessonEditorModel — a verb's own lesson", () => {
  it("is titled by the verb and carries it", () => {
    const model = buildConjugationLessonEditorModel(irregular());

    expect(model).toMatchObject({
      key: "verb-1",
      kind: "irregular",
      title: "tener (irregular) · Present indicative",
      group: null,
      verb: TENER,
    });
  });

  it("shows the verb's own saved forms, each split where it departs from the regular pattern", () => {
    const { reference } = buildConjugationLessonEditorModel(irregular());

    expect(reference?.kind).toBe("forms");
    const forms = reference?.kind === "forms" ? reference.forms : [];
    expect(forms.map((row) => row.form)).toEqual([
      "tengo",
      "tenemos",
      "tienes",
      "tienen",
      "tiene",
      "tienen",
    ]);
    // "tenemos" is what the pattern gives; "tengo" is not.
    expect(
      forms.find((row) => row.subjectCode === "nosotros")?.breakdown,
    ).toMatchObject({ followsRegularPattern: true });
    expect(
      forms.find((row) => row.subjectCode === "yo")?.breakdown,
    ).toMatchObject({
      stem: "ten",
      ending: "go",
      followsRegularPattern: false,
    });
  });

  it("has no reference to show when the verb has no saved forms", () => {
    expect(
      buildConjugationLessonEditorModel(irregular({ verbForms: null }))
        .reference,
    ).toBeNull();
  });

  it("is untitled without its verb, rather than invent a name", () => {
    expect(
      buildConjugationLessonEditorModel(irregular({ verb: null })).title,
    ).toBe("Lesson");
  });
});

describe("buildConjugationLessonEditorModel — an address that does not exist", () => {
  it("throws for a tense or a regular group the language does not have, never rendering a lesson for one", () => {
    expect(() =>
      buildConjugationLessonEditorModel(shared({ tenseCode: "future" })),
    ).toThrow(/Unknown tense/);
    expect(() =>
      buildConjugationLessonEditorModel(
        shared({ address: { kind: "shared", groupCode: "xx" } }),
      ),
    ).toThrow(/Unknown regular group/);
  });
});
