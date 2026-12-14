import {
  formatVariationsText,
  getConjugationConfig,
  normalizeConjugationContent,
  normalizeConjugationText,
  parseVariationsText,
  validateConjugationContent,
  type ConjugationClassification,
  type ConjugationContent,
  type ConjugationCoverageStatus,
  type ConjugationFormContent,
} from "@/domains/curriculum/conjugation";
import type {
  AdminConjugationEditor,
  AdminConjugationSaveRequest,
} from "@/domains/admin";

import { CLASSIFICATION_LABELS } from "./conjugation-labels";

/**
 * What the conjugation editor holds while a person types (spec 28 Unit 2), and
 * the rules that turn it into a request — as pure functions, so they are stated
 * and tested apart from the screen.
 *
 * The values are text exactly as typed. The *rules* that decide whether that
 * text is acceptable are the domain's (`validateConjugationContent`, shared with
 * the server), so a screen can never call something fine that the server would
 * refuse. The server stays the authority: nothing here is what protects the data.
 */

export type ConjugationRowValues = { form: string; variations: string };

export type ConjugationFormValues = {
  /** `""` until a person chooses: classifying a verb is an explicit decision, never a default. */
  classification: ConjugationClassification | "";
  explanation: string;
  /** One per chart subject, in chart order: `rows[i]` belongs to `editor.subjects[i]`. */
  rows: ConjugationRowValues[];
};

/** The values the editor opens with: what the server shows (the open draft when there is one). */
export function readEditorValues(
  editor: AdminConjugationEditor,
): ConjugationFormValues {
  const formOf = new Map(
    editor.content.forms.map((entry) => [entry.subjectCode, entry]),
  );
  return {
    classification: editor.content.classification ?? "",
    explanation: editor.content.explanation ?? "",
    rows: editor.subjects.map((subject) => {
      const entry = formOf.get(subject.code);
      return {
        form: entry?.form ?? "",
        variations: formatVariationsText(entry?.acceptedVariations ?? []),
      };
    }),
  };
}

/**
 * The content the values describe: a blank form is a subject with no form, and
 * a classification not yet chosen is no content at all (`null`).
 */
export function contentOfValues(
  values: ConjugationFormValues,
  subjects: AdminConjugationEditor["subjects"],
): ConjugationContent | null {
  if (values.classification === "") return null;
  const forms: Record<string, ConjugationFormContent> = {};
  subjects.forEach((subject, index) => {
    const row = values.rows[index];
    if (!row || row.form.trim() === "") return;
    forms[subject.code] = {
      form: row.form,
      acceptedVariations: parseVariationsText(row.variations),
    };
  });
  return {
    classification: values.classification,
    explanation: values.explanation.trim() === "" ? null : values.explanation,
    forms,
  };
}

/** What `values` say, normalized as the server will store it — for comparing, so an edit that changes nothing is not "unsaved". */
function comparable(
  values: ConjugationFormValues,
  editor: AdminConjugationEditor,
): string {
  const content = contentOfValues(
    { ...values, classification: values.classification || "irregular" },
    editor.subjects,
  );
  if (!content) return "";
  const config = getConjugationConfig(editor.verb.languageCode);
  const normalized = config
    ? normalizeConjugationContent(content, config)
    : content;
  return JSON.stringify({
    classification: values.classification,
    explanation: normalized.explanation,
    forms: normalized.forms,
  });
}

/** Whether what is typed differs from what the server shows, once both are normalized. */
export function hasUnsavedChanges(
  values: ConjugationFormValues,
  editor: AdminConjugationEditor,
): boolean {
  return (
    comparable(values, editor) !== comparable(readEditorValues(editor), editor)
  );
}

/**
 * The save command for what is typed, or `null` while no classification has been
 * chosen. Blank forms are simply not sent. Nothing says where a form came from:
 * the server derives that from the text.
 */
export function buildSaveRequest(
  values: ConjugationFormValues,
  editor: AdminConjugationEditor,
): Omit<AdminConjugationSaveRequest, "idempotencyKey"> | null {
  const content = contentOfValues(values, editor.subjects);
  if (!content) return null;
  const config = getConjugationConfig(editor.verb.languageCode);
  const normalized = config
    ? normalizeConjugationContent(content, config)
    : content;
  return {
    tense: editor.tense.code,
    expectedVersion: editor.record?.version ?? null,
    classification: normalized.classification,
    explanation: normalized.explanation,
    forms: Object.entries(normalized.forms).map(([subjectCode, entry]) => ({
      subjectCode,
      form: entry.form,
      acceptedVariations: entry.acceptedVariations,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* Problems with what is typed                                                */
/* -------------------------------------------------------------------------- */

export type ConjugationValueIssues = {
  classification: string | null;
  explanation: string | null;
  /** The first problem with each row, by its index. */
  rows: Record<number, string>;
  /** Everything wrong, in reading order — what a summary lists. */
  all: string[];
};

/** `"yo: use letters only…"` → `"use letters only…"`: inside the row the subject is already the heading. */
function withoutSubjectPrefix(message: string, label: string): string {
  const prefix = `${label}: `;
  return message.startsWith(prefix) ? message.slice(prefix.length) : message;
}

/**
 * What is wrong with what is typed — the domain's rules for saving, plus the one
 * the screen alone can see (other accepted answers typed for a subject that has no
 * form). `requireClassification` is false until the person has tried to save, so a
 * form just opened is not covered in errors.
 */
export function checkValues(
  values: ConjugationFormValues,
  editor: AdminConjugationEditor,
  { requireClassification }: { requireClassification: boolean },
): ConjugationValueIssues {
  const issues: ConjugationValueIssues = {
    classification: null,
    explanation: null,
    rows: {},
    all: [],
  };
  const note = (message: string) => issues.all.push(message);

  if (values.classification === "" && requireClassification) {
    issues.classification = "Choose whether this verb is regular or irregular.";
    note(issues.classification);
  }

  // A form typed under a classification not yet chosen is still checked, as if
  // irregular — the one classification with no rule of its own about the verb.
  const content = contentOfValues(
    { ...values, classification: values.classification || "irregular" },
    editor.subjects,
  );
  const config = getConjugationConfig(editor.verb.languageCode);
  if (content && config) {
    const found = validateConjugationContent(
      normalizeConjugationContent(content, config),
      {
        languageCode: editor.verb.languageCode,
        tenseCode: editor.tense.code,
        infinitive: editor.verb.term,
      },
      "save",
    );
    for (const issue of found) {
      if (issue.code === "known_irregular_marked_regular") {
        issues.classification = issue.message;
      } else if (issue.code === "explanation_too_long") {
        issues.explanation = issue.message;
      } else if (issue.subjectCode) {
        const index = editor.subjects.findIndex(
          (subject) => subject.code === issue.subjectCode,
        );
        const label = editor.subjects[index]?.label ?? issue.subjectCode;
        if (index >= 0 && !(index in issues.rows)) {
          issues.rows[index] = withoutSubjectPrefix(issue.message, label);
        }
      }
      note(issue.message);
    }
  }

  editor.subjects.forEach((subject, index) => {
    const row = values.rows[index];
    if (row && row.form.trim() === "" && row.variations.trim() !== "") {
      const message = "Enter the form before other accepted answers.";
      if (!(index in issues.rows)) issues.rows[index] = message;
      note(`${subject.label}: ${message}`);
    }
  });

  return issues;
}

/* -------------------------------------------------------------------------- */
/* The regular rules' suggestion                                              */
/* -------------------------------------------------------------------------- */

/** What the regular rules suggest for a row, or `null` when they decline this verb. */
export function ruleFormForRow(
  editor: AdminConjugationEditor,
  index: number,
): string | null {
  const subject = editor.subjects[index];
  if (!subject || editor.generation.status !== "available") return null;
  return editor.generation.forms[subject.code] ?? null;
}

/** Fills the rows that have **no form** from the rules, and touches nothing typed. Returns the same object when there is nothing to fill. */
export function fillEmptyRows(
  values: ConjugationFormValues,
  editor: AdminConjugationEditor,
): ConjugationFormValues {
  let changed = false;
  const rows = values.rows.map((row, index) => {
    const suggestion = ruleFormForRow(editor, index);
    if (row.form.trim() !== "" || suggestion === null) return row;
    changed = true;
    return { ...row, form: suggestion };
  });
  return changed ? { ...values, rows } : values;
}

/** Whether any row is still empty *and* the rules have a form for it — what makes "Fill empty forms" worth offering. */
export function canFillEmptyRows(
  values: ConjugationFormValues,
  editor: AdminConjugationEditor,
): boolean {
  return fillEmptyRows(values, editor) !== values;
}

/**
 * Where a row's form would come from if saved as typed: `generated` only when the
 * verb is classified regular and the text is exactly what the rules produce;
 * everything else is `authored`. The same rule the server applies
 * (`deriveFormOrigins`) — shown live so an override is visible as it is typed.
 */
export function originOfRow(
  values: ConjugationFormValues,
  editor: AdminConjugationEditor,
  index: number,
): "generated" | "authored" | null {
  const row = values.rows[index];
  const form = normalizeConjugationText(row?.form ?? "");
  if (form === "") return null;
  return values.classification === "regular" &&
    ruleFormForRow(editor, index) === form
    ? "generated"
    : "authored";
}

/* -------------------------------------------------------------------------- */
/* Where the conjugation stands                                               */
/* -------------------------------------------------------------------------- */

/** The coverage state the editor's record is in — the list's vocabulary, so the two screens agree. */
export function coverageOfEditor(
  editor: AdminConjugationEditor,
): ConjugationCoverageStatus {
  const { record } = editor;
  if (!record) return "missing";
  if (record.status === "published" && record.hasDraft)
    return "changes_pending";
  return record.status;
}

/**
 * What an open draft would change on publishing, as short lines for a person to
 * check: the classification, the explanation, and each subject's form and other
 * accepted answers. Empty when there is no draft (or nothing differs).
 */
export function describeDraftChanges(editor: AdminConjugationEditor): string[] {
  const { live, content } = editor;
  if (!live) return [];
  const lines: string[] = [];

  if (live.classification !== content.classification) {
    const name = (value: typeof live.classification) =>
      value ? CLASSIFICATION_LABELS[value].toLowerCase() : "not set";
    lines.push(
      `Classification: ${name(live.classification)} → ${name(content.classification)}`,
    );
  }
  if ((live.explanation ?? "") !== (content.explanation ?? "")) {
    lines.push("Explanation changed");
  }
  for (const subject of editor.subjects) {
    const before = live.forms.find((f) => f.subjectCode === subject.code);
    const after = content.forms.find((f) => f.subjectCode === subject.code);
    if ((before?.form ?? null) !== (after?.form ?? null)) {
      lines.push(
        `${subject.label}: ${before?.form ?? "(none)"} → ${after?.form ?? "(none)"}`,
      );
    } else if (
      formatVariationsText(before?.acceptedVariations ?? []) !==
      formatVariationsText(after?.acceptedVariations ?? [])
    ) {
      lines.push(`${subject.label}: other accepted answers changed`);
    }
  }
  return lines;
}
