import { describe, expect, it } from "vitest";

import {
  buildSaveRequest,
  canFillEmptyRows,
  checkValues,
  contentOfValues,
  coverageOfEditor,
  describeDraftChanges,
  fillEmptyRows,
  hasUnsavedChanges,
  originOfRow,
  readEditorValues,
  ruleFormForRow,
  type ConjugationFormValues,
} from "./conjugation-edit-model";
import {
  HABLAR_RULES,
  SUBJECTS,
  LANGUAGE_ID,
  archivedEditor,
  draftEditor,
  formsOf,
  liveEditor,
  newEditor,
  pendingEditor,
} from "./conjugation-fixtures";

const blankRows = () => SUBJECTS.map(() => ({ form: "", variations: "" }));
const valuesOf = (
  overrides: Partial<ConjugationFormValues> = {},
): ConjugationFormValues => ({
  classification: "",
  explanation: "",
  rows: blankRows(),
  ...overrides,
});
const withRow = (
  values: ConjugationFormValues,
  index: number,
  patch: Partial<{ form: string; variations: string }>,
): ConjugationFormValues => ({
  ...values,
  rows: values.rows.map((row, at) =>
    at === index ? { ...row, ...patch } : row,
  ),
});
const TENER = newEditor({
  verb: {
    languageId: LANGUAGE_ID,
    languageCode: "es-MX",
    term: "tener",
    meaning: "to have",
    levelNumber: 2,
    status: "published",
  },
  generation: {
    status: "unavailable",
    reason: "known_irregular",
    message: "“tener” is a known irregular verb.",
  },
});

describe("readEditorValues", () => {
  it("opens a new verb with nothing chosen and nothing typed — classifying is never defaulted", () => {
    expect(readEditorValues(newEditor())).toEqual({
      classification: "",
      explanation: "",
      rows: blankRows(),
    });
  });

  it("opens what the server shows: forms by subject, variations in one box", () => {
    const editor = pendingEditor({
      content: {
        classification: "irregular",
        explanation: "Stem change.",
        forms: formsOf(
          { yo: "hablo", tu: "hablas" },
          { variations: { tu: ["hablás", "hablaz"] } },
        ),
      },
    });
    const values = readEditorValues(editor);
    expect(values.classification).toBe("irregular");
    expect(values.explanation).toBe("Stem change.");
    // One row per subject, in chart order — a subject without a form is blank.
    expect(values.rows[0]).toEqual({ form: "hablo", variations: "" });
    expect(values.rows[1]).toEqual({ form: "", variations: "" });
    expect(values.rows[2]).toEqual({
      form: "hablas",
      variations: "hablás, hablaz",
    });
  });
});

describe("contentOfValues", () => {
  it("is nothing at all until a classification is chosen", () => {
    expect(contentOfValues(valuesOf(), SUBJECTS)).toBeNull();
  });

  it("leaves a blank row out, keeps the rest by subject, and reads variations apart", () => {
    const values = withRow(
      withRow(valuesOf({ classification: "regular" }), 0, { form: "hablo" }),
      2,
      { form: "hablas", variations: "hablás; hablaz," },
    );
    expect(contentOfValues(values, SUBJECTS)).toEqual({
      classification: "regular",
      explanation: null,
      forms: {
        yo: { form: "hablo", acceptedVariations: [] },
        tu: { form: "hablas", acceptedVariations: ["hablás", "hablaz"] },
      },
    });
  });

  it("makes a blank explanation no explanation", () => {
    const values = valuesOf({ classification: "regular", explanation: "   " });
    expect(contentOfValues(values, SUBJECTS)?.explanation).toBeNull();
  });
});

describe("hasUnsavedChanges", () => {
  it("is false for what was just opened, and for a new verb with nothing typed", () => {
    const pending = pendingEditor();
    expect(hasUnsavedChanges(readEditorValues(pending), pending)).toBe(false);
    const fresh = newEditor();
    expect(hasUnsavedChanges(readEditorValues(fresh), fresh)).toBe(false);
  });

  it("is true once a form, a variation, the explanation or the classification changes", () => {
    const editor = pendingEditor();
    const opened = readEditorValues(editor);
    expect(
      hasUnsavedChanges(withRow(opened, 0, { form: "hablé" }), editor),
    ).toBe(true);
    expect(
      hasUnsavedChanges(
        withRow(opened, 0, { variations: "hablo" + "x" }),
        editor,
      ),
    ).toBe(true);
    expect(
      hasUnsavedChanges({ ...opened, explanation: "A note" }, editor),
    ).toBe(true);
    expect(
      hasUnsavedChanges({ ...opened, classification: "irregular" }, editor),
    ).toBe(true);
  });

  it("is true for a new verb as soon as a classification is chosen, or a form typed", () => {
    const editor = newEditor();
    expect(
      hasUnsavedChanges(valuesOf({ classification: "regular" }), editor),
    ).toBe(true);
    expect(
      hasUnsavedChanges(withRow(valuesOf(), 0, { form: "hablo" }), editor),
    ).toBe(true);
  });

  it("does not call an edit that changes nothing once normalized a change", () => {
    const editor = pendingEditor();
    const opened = readEditorValues(editor);
    // Spaces around, doubled spaces, and a variation that repeats the form.
    const padded = withRow(opened, 0, {
      form: "  hablo  ",
      variations: "hablo",
    });
    expect(hasUnsavedChanges(padded, editor)).toBe(false);
  });
});

describe("buildSaveRequest", () => {
  it("is nothing while no classification is chosen", () => {
    expect(buildSaveRequest(valuesOf(), newEditor())).toBeNull();
  });

  it("creates with no version, and names nothing but what was typed — never where a form came from", () => {
    const values = withRow(valuesOf({ classification: "regular" }), 0, {
      form: "  hablo ",
    });
    const request = buildSaveRequest(values, newEditor());
    expect(request).toEqual({
      tense: "present_indicative",
      expectedVersion: null,
      classification: "regular",
      explanation: null,
      forms: [{ subjectCode: "yo", form: "hablo", acceptedVariations: [] }],
    });
    expect(JSON.stringify(request)).not.toContain("origin");
  });

  it("sends the version the editor last saw, and the forms in chart order", () => {
    const editor = liveEditor();
    const values = readEditorValues(editor);
    const request = buildSaveRequest(values, editor);
    expect(request?.expectedVersion).toBe(2);
    expect(request?.forms.map((f) => f.subjectCode)).toEqual(
      SUBJECTS.map((s) => s.code),
    );
  });
});

describe("checkValues", () => {
  const opened = (editor = newEditor()) => readEditorValues(editor);

  it("finds nothing wrong with a form just opened, and does not demand a classification yet", () => {
    const issues = checkValues(opened(), newEditor(), {
      requireClassification: false,
    });
    expect(issues).toEqual({
      classification: null,
      explanation: null,
      rows: {},
      all: [],
    });
  });

  it("requires a classification once a save was tried", () => {
    const issues = checkValues(opened(), newEditor(), {
      requireClassification: true,
    });
    expect(issues.classification).toMatch(/regular or irregular/);
    expect(issues.all).toHaveLength(1);
  });

  it("names a malformed form on its row, without repeating the subject the row is headed with", () => {
    const values = withRow(valuesOf({ classification: "regular" }), 2, {
      form: "hablas2",
    });
    const issues = checkValues(values, newEditor(), {
      requireClassification: true,
    });
    expect(issues.rows[2]).toMatch(/^use letters only/);
    expect(issues.all[0]).toMatch(/^tú: use letters only/);
  });

  it("checks what is typed even before a classification is chosen", () => {
    const values = withRow(valuesOf(), 0, { form: "hab1o" });
    const issues = checkValues(values, newEditor(), {
      requireClassification: false,
    });
    expect(issues.rows[0]).toBeDefined();
    expect(issues.classification).toBeNull();
  });

  it("refuses a known irregular verb called regular, on the classification", () => {
    const values = valuesOf({ classification: "regular" });
    const issues = checkValues(values, TENER, { requireClassification: true });
    expect(issues.classification).toMatch(/irregular in this tense/);
    expect(
      checkValues({ ...values, classification: "irregular" }, TENER, {
        requireClassification: true,
      }).classification,
    ).toBeNull();
  });

  it("refuses an explanation that is too long, on the explanation", () => {
    const values = valuesOf({
      classification: "irregular",
      explanation: "x".repeat(1001),
    });
    const issues = checkValues(values, newEditor(), {
      requireClassification: true,
    });
    expect(issues.explanation).toMatch(/at most 1000/);
  });

  it("refuses too many variations on the row", () => {
    const values = withRow(valuesOf({ classification: "irregular" }), 0, {
      form: "hablo",
      variations: "a, b, c, d, e, f, g",
    });
    const issues = checkValues(values, newEditor(), {
      requireClassification: true,
    });
    expect(issues.rows[0]).toMatch(/at most 6/);
  });

  it("says when other accepted answers are typed for a subject with no form", () => {
    const values = withRow(valuesOf({ classification: "regular" }), 1, {
      variations: "hablamos",
    });
    const issues = checkValues(values, newEditor(), {
      requireClassification: true,
    });
    expect(issues.rows[1]).toBe(
      "Enter the form before other accepted answers.",
    );
  });

  it("does not ask for every subject: an incomplete chart can be saved, only publishing needs it", () => {
    const values = withRow(valuesOf({ classification: "regular" }), 0, {
      form: "hablo",
    });
    expect(
      checkValues(values, newEditor(), { requireClassification: true }).all,
    ).toEqual([]);
  });
});

describe("the regular rules' suggestion", () => {
  it("offers the rule's form for a row, or nothing when the rules decline the verb", () => {
    expect(ruleFormForRow(newEditor(), 0)).toBe("hablo");
    expect(ruleFormForRow(newEditor(), 5)).toBe("hablan");
    expect(ruleFormForRow(TENER, 0)).toBeNull();
    expect(ruleFormForRow(newEditor(), 99)).toBeNull();
  });

  it("fills only the rows with no form, and never replaces what was typed", () => {
    const values = withRow(valuesOf({ classification: "regular" }), 0, {
      form: "hablé",
    });
    const filled = fillEmptyRows(values, newEditor());
    expect(filled.rows[0]!.form).toBe("hablé");
    expect(filled.rows.slice(1).map((row) => row.form)).toEqual([
      "hablamos",
      "hablas",
      "hablan",
      "habla",
      "hablan",
    ]);
    // It does not choose the classification for anyone.
    expect(filled.classification).toBe("regular");
    expect(fillEmptyRows(valuesOf(), newEditor()).classification).toBe("");
  });

  it("is the same object when there is nothing to fill, and fills nothing when the rules decline", () => {
    const full = readEditorValues(pendingEditor());
    expect(fillEmptyRows(full, pendingEditor())).toBe(full);
    expect(canFillEmptyRows(full, pendingEditor())).toBe(false);
    const blank = valuesOf();
    expect(fillEmptyRows(blank, TENER)).toBe(blank);
    expect(canFillEmptyRows(blank, TENER)).toBe(false);
    expect(canFillEmptyRows(blank, newEditor())).toBe(true);
  });
});

describe("originOfRow", () => {
  const regular = (form: string) =>
    withRow(valuesOf({ classification: "regular" }), 0, { form });

  it("is generated only when the verb is regular and the text is exactly the rule's form", () => {
    expect(originOfRow(regular("hablo"), newEditor(), 0)).toBe("generated");
    expect(originOfRow(regular("  hablo "), newEditor(), 0)).toBe("generated");
    expect(originOfRow(regular("hablé"), newEditor(), 0)).toBe("authored");
  });

  it("is authored for every form of an irregular verb, even one that equals the rule's", () => {
    const values = withRow(valuesOf({ classification: "irregular" }), 0, {
      form: "hablo",
    });
    expect(originOfRow(values, newEditor(), 0)).toBe("authored");
  });

  it("is authored when the rules decline the verb, and nothing for a blank row", () => {
    const values = withRow(valuesOf({ classification: "regular" }), 0, {
      form: "tengo",
    });
    expect(originOfRow(values, TENER, 0)).toBe("authored");
    expect(
      originOfRow(valuesOf({ classification: "regular" }), newEditor(), 0),
    ).toBeNull();
  });
});

describe("coverageOfEditor", () => {
  it("speaks the list's vocabulary", () => {
    expect(coverageOfEditor(newEditor())).toBe("missing");
    expect(coverageOfEditor(pendingEditor())).toBe("pending");
    expect(coverageOfEditor(liveEditor())).toBe("published");
    expect(coverageOfEditor(draftEditor())).toBe("changes_pending");
    expect(coverageOfEditor(archivedEditor())).toBe("archived");
  });
});

describe("describeDraftChanges", () => {
  it("is empty when nothing is waiting", () => {
    expect(describeDraftChanges(liveEditor())).toEqual([]);
    expect(describeDraftChanges(pendingEditor())).toEqual([]);
  });

  it("lists what publishing would change: the classification, the explanation and each form", () => {
    expect(describeDraftChanges(draftEditor())).toEqual([
      "Classification: regular → irregular",
      "Explanation changed",
      "yo: hablo → hablé",
    ]);
  });

  it("says when only the other accepted answers changed, and when a form is new", () => {
    const editor = draftEditor({
      content: {
        classification: "regular",
        explanation: null,
        forms: formsOf({ ...HABLAR_RULES }, { variations: { tu: ["hablás"] } }),
      },
      live: {
        classification: "regular",
        explanation: null,
        forms: formsOf({ yo: "hablo", tu: "hablas" }),
      },
    });
    expect(describeDraftChanges(editor)).toEqual([
      "nosotros / nosotras: (none) → hablamos",
      "tú: other accepted answers changed",
      "ustedes: (none) → hablan",
      "él / ella / usted: (none) → habla",
      "ellos / ellas: (none) → hablan",
    ]);
  });
});
