import { describe, expect, it } from "vitest";

import { CONJUGATION_LESSON_LIMITS } from "@/domains/curriculum/conjugation";

import {
  content,
  draftedSharedEditor,
  incompleteSharedEditor,
  LANGUAGE_ID,
  newSharedEditor,
  pendingIrregularEditor,
  pendingSharedEditor,
  publishedSharedEditor,
  WRITTEN_SHARED,
} from "./lesson-fixtures";
import {
  buildLessonSaveRequest,
  checkLessonValues,
  contentOfLessonValues,
  coverageOfLessonEditor,
  describeLessonDraftChanges,
  describeLessonSubject,
  hasUnsavedLessonChanges,
  lessonParagraphSections,
  readLessonValues,
  type LessonFormValues,
} from "./lesson-edit-model";

function valuesOf(
  overrides: Partial<LessonFormValues> = {},
  editor = pendingSharedEditor(),
): LessonFormValues {
  return { ...readLessonValues(editor), ...overrides };
}

describe("readLessonValues", () => {
  it("shows a section nobody has written as an empty box, not as the word null", () => {
    const values = readLessonValues(newSharedEditor());

    expect(values).toEqual({
      tenseUsage: "",
      explanation: "",
      stemChanges: "",
      spellingChanges: "",
      irregularEndings: "",
      similarPatterns: "",
      examples: [],
      commonMistakes: [],
      usageNotes: [],
    });
  });

  it("starts from what the server shows, and does not share its lists with the editor's copy", () => {
    const editor = pendingSharedEditor();
    const values = readLessonValues(editor);

    values.examples[0]!.sentence = "changed";
    values.commonMistakes.push("another");

    expect(editor.content.examples[0]?.sentence).toBe("Yo hablo español.");
    expect(editor.content.commonMistakes).toHaveLength(1);
  });
});

describe("contentOfLessonValues", () => {
  it("turns an empty section back into nothing written", () => {
    const result = contentOfLessonValues(readLessonValues(newSharedEditor()));

    expect(result.tenseUsage).toBeNull();
    expect(result.stemChanges).toBeNull();
  });

  it("round-trips what the server showed", () => {
    const editor = pendingSharedEditor();

    expect(contentOfLessonValues(readLessonValues(editor))).toEqual(
      editor.content,
    );
  });
});

describe("hasUnsavedLessonChanges", () => {
  const editor = pendingSharedEditor();

  it("is false for what was just read", () => {
    expect(hasUnsavedLessonChanges(readLessonValues(editor), editor)).toBe(
      false,
    );
  });

  it("is false when what differs is only what the server would clean away", () => {
    const values = valuesOf({
      explanation: "  Drop -ar and add the ending for the subject.  ",
      commonMistakes: ["Forgetting the -s on tú forms.", "   "],
    });

    expect(hasUnsavedLessonChanges(values, editor)).toBe(false);
  });

  it("is true once a section's words change", () => {
    expect(
      hasUnsavedLessonChanges(
        valuesOf({ tenseUsage: "Something else." }),
        editor,
      ),
    ).toBe(true);
  });

  it("is true for a new example, but not for a new blank one", () => {
    const added = valuesOf({
      examples: [
        ...editor.content.examples,
        { sentence: "Tú hablas.", translation: "You speak." },
      ],
    });
    const blank = valuesOf({
      examples: [...editor.content.examples, { sentence: "", translation: "" }],
    });

    expect(hasUnsavedLessonChanges(added, editor)).toBe(true);
    expect(hasUnsavedLessonChanges(blank, editor)).toBe(false);
  });

  it("is true when a written section is emptied", () => {
    expect(hasUnsavedLessonChanges(valuesOf({ explanation: "" }), editor)).toBe(
      true,
    );
  });
});

describe("buildLessonSaveRequest", () => {
  it("saves a lesson nobody has started as a creation", () => {
    const editor = newSharedEditor();

    const request = buildLessonSaveRequest(
      valuesOf({ explanation: "How the endings work." }, editor),
      editor,
    );

    expect(request).toEqual({
      language: LANGUAGE_ID,
      tense: "present_indicative",
      expectedVersion: null,
      content: content({ explanation: "How the endings work." }),
    });
  });

  it("sends the version the editor last saw, so a stale save is a conflict", () => {
    const editor = draftedSharedEditor();

    expect(
      buildLessonSaveRequest(readLessonValues(editor), editor).expectedVersion,
    ).toBe(4);
  });

  it("sends the text as the server will store it: trimmed, with blank rows and empty examples dropped", () => {
    const editor = pendingSharedEditor();

    const request = buildLessonSaveRequest(
      valuesOf({
        tenseUsage: "  Now.  ",
        explanation: "",
        examples: [
          { sentence: " Yo hablo. ", translation: " I speak. " },
          { sentence: "", translation: "" },
        ],
        commonMistakes: ["", "  One  "],
        usageNotes: [],
      }),
      editor,
    );

    expect(request.content).toEqual(
      content({
        tenseUsage: "Now.",
        examples: [{ sentence: "Yo hablo.", translation: "I speak." }],
        commonMistakes: ["One"],
      }),
    );
  });

  it("names the lesson by nothing but the language and tense — the lesson itself is the address", () => {
    const editor = pendingIrregularEditor();

    const request = buildLessonSaveRequest(readLessonValues(editor), editor);

    expect(Object.keys(request).sort()).toEqual([
      "content",
      "expectedVersion",
      "language",
      "tense",
    ]);
  });
});

describe("checkLessonValues", () => {
  const editor = pendingSharedEditor();

  it("finds nothing wrong with a lesson written in full", () => {
    expect(checkLessonValues(readLessonValues(editor), editor).all).toEqual([]);
  });

  it("lets a lesson be written a section at a time: an empty one is fine to save", () => {
    const empty = newSharedEditor();

    expect(checkLessonValues(readLessonValues(empty), empty).all).toEqual([]);
  });

  it("names a section that is too long, by the name the editor gives it", () => {
    const issues = checkLessonValues(
      valuesOf({
        tenseUsage: "x".repeat(CONJUGATION_LESSON_LIMITS.tenseUsage + 1),
      }),
      editor,
    );

    expect(issues.fields.tenseUsage).toBe(
      `When this tense is used can be at most ${CONJUGATION_LESSON_LIMITS.tenseUsage} characters.`,
    );
    expect(issues.all).toEqual([issues.fields.tenseUsage]);
  });

  it("asks for both halves of an example, on the row it is typed in", () => {
    const issues = checkLessonValues(
      valuesOf({
        examples: [
          { sentence: "Yo hablo.", translation: "I speak." },
          { sentence: "Tú hablas.", translation: "" },
        ],
      }),
      editor,
    );

    expect(issues.examples).toEqual({
      1: "Example 2: write both the sentence and its English translation, or remove it.",
    });
  });

  it("numbers an example as the person sees it when a blank row sits above it", () => {
    const issues = checkLessonValues(
      valuesOf({
        examples: [
          { sentence: "", translation: "" },
          { sentence: "Yo hablo.", translation: "" },
        ],
      }),
      editor,
    );

    // The server counts the examples it will keep (this is its first); the form's rows are 1 and 2.
    expect(issues.examples).toEqual({
      1: "Example 2: write both the sentence and its English translation, or remove it.",
    });
    expect(issues.all).toEqual([issues.examples[1]]);
  });

  it("puts a too-long mistake on its own row, numbered as the person sees it", () => {
    const issues = checkLessonValues(
      valuesOf({
        commonMistakes: [
          "",
          "x".repeat(CONJUGATION_LESSON_LIMITS.listItem + 1),
        ],
      }),
      editor,
    );

    expect(Object.keys(issues.items.commonMistakes)).toEqual(["1"]);
    expect(issues.items.commonMistakes[1]).toBe(
      `Common mistakes, item 2: at most ${CONJUGATION_LESSON_LIMITS.listItem} characters.`,
    );
    expect(issues.items.usageNotes).toEqual({});
  });

  it("refuses more examples than a lesson may hold", () => {
    const examples = Array.from(
      { length: CONJUGATION_LESSON_LIMITS.exampleCount + 1 },
      (_, index) => ({
        sentence: `Frase ${index}`,
        translation: `Phrase ${index}`,
      }),
    );

    const issues = checkLessonValues(valuesOf({ examples }), editor);

    expect(issues.fields.examples).toBe(
      `At most ${CONJUGATION_LESSON_LIMITS.exampleCount} examples.`,
    );
  });

  it("tells the person to take an irregular-only section out of a shared lesson", () => {
    const issues = checkLessonValues(
      valuesOf({ stemChanges: "e → ie" }),
      editor,
    );

    expect(issues.fields.stemChanges).toContain("Stem changes");
    expect(issues.fields.stemChanges).toContain("shared lesson");
  });

  it("does not hold an irregular lesson to the shared lesson's rule", () => {
    const irregular = pendingIrregularEditor();

    expect(
      checkLessonValues(
        valuesOf({ stemChanges: "e → ie" }, irregular),
        irregular,
      ).all,
    ).toEqual([]);
  });

  it("does not ask for what only publishing needs", () => {
    // The editor reports those separately, from the server's own readiness.
    const unfinished = incompleteSharedEditor();

    expect(
      checkLessonValues(readLessonValues(unfinished), unfinished).all,
    ).toEqual([]);
  });
});

describe("lessonParagraphSections", () => {
  it("offers a shared lesson the two sections a shared lesson has", () => {
    const sections = lessonParagraphSections("shared", valuesOf());

    expect(sections.map((section) => [section.field, section.label])).toEqual([
      ["tenseUsage", "When this tense is used"],
      ["explanation", "How the endings work"],
    ]);
  });

  it("offers an irregular lesson its own sections, and names the explanation for what it is", () => {
    const editor = pendingIrregularEditor();

    const sections = lessonParagraphSections(
      "irregular",
      readLessonValues(editor),
    );

    expect(sections.map((section) => section.label)).toEqual([
      "When this tense is used",
      "What makes it irregular",
      "Stem changes",
      "Spelling changes",
      "Irregular endings",
      "Similar patterns you already know",
    ]);
  });

  it("still shows an irregular-only section in a shared lesson that has text in one, so it can be cleared", () => {
    const sections = lessonParagraphSections(
      "shared",
      valuesOf({ spellingChanges: "g → gu" }),
    );

    expect(sections.map((section) => section.field)).toEqual([
      "tenseUsage",
      "explanation",
      "spellingChanges",
    ]);
  });

  it("says what is required to publish, and how long each may be", () => {
    const [usage, explanation] = lessonParagraphSections("shared", valuesOf());

    expect(usage?.hint).toBe(
      `When speakers use this tense. Required to publish. Up to ${CONJUGATION_LESSON_LIMITS.tenseUsage} characters.`,
    );
    expect(explanation?.hint).toContain("Required to publish.");
    expect(explanation?.limit).toBe(CONJUGATION_LESSON_LIMITS.explanation);

    const irregularUsage = lessonParagraphSections(
      "irregular",
      readLessonValues(pendingIrregularEditor()),
    )[0];
    expect(irregularUsage?.hint).toMatch(/^Optional\./);
  });
});

describe("coverageOfLessonEditor", () => {
  it.each([
    ["missing", newSharedEditor()],
    ["pending", pendingSharedEditor()],
    ["published", publishedSharedEditor()],
    ["changes_pending", draftedSharedEditor()],
    [
      "archived",
      pendingSharedEditor({
        record: { status: "archived", version: 5, hasDraft: false },
      }),
    ],
  ] as const)("is %s", (status, editor) => {
    expect(coverageOfLessonEditor(editor)).toBe(status);
  });
});

describe("describeLessonDraftChanges", () => {
  it("is empty when nothing is waiting", () => {
    expect(describeLessonDraftChanges(publishedSharedEditor())).toEqual([]);
  });

  it("names each section that differs from what learners read", () => {
    expect(describeLessonDraftChanges(draftedSharedEditor())).toEqual([
      "How the endings work: changed",
    ]);
  });

  it("says added, removed and changed for a paragraph", () => {
    const lines = describeLessonDraftChanges(
      draftedSharedEditor({
        live: content({
          ...WRITTEN_SHARED,
          tenseUsage: null,
          explanation: "Old.",
        }),
        content: content({ ...WRITTEN_SHARED, explanation: null }),
      }),
    );

    expect(lines).toEqual([
      "When this tense is used: added",
      "How the endings work: removed",
    ]);
  });

  it("counts the examples, mistakes and notes that were added or removed, and says changed when only a word moved", () => {
    const lines = describeLessonDraftChanges(
      draftedSharedEditor({
        live: WRITTEN_SHARED,
        content: content({
          ...WRITTEN_SHARED,
          examples: [
            ...WRITTEN_SHARED.examples,
            { sentence: "Tú hablas.", translation: "You speak." },
          ],
          commonMistakes: [],
          usageNotes: ["Subject pronouns are usually left out."],
        }),
      }),
    );

    expect(lines).toEqual([
      "Examples: 1 → 2",
      "Common mistakes: 1 → 0",
      "Usage notes and exceptions: changed",
    ]);
  });
});

describe("describeLessonSubject", () => {
  it("names a shared lesson's group, and an irregular lesson's verb", () => {
    expect(describeLessonSubject(pendingSharedEditor())).toBe(
      "regular -AR verbs",
    );
    expect(describeLessonSubject(pendingIrregularEditor())).toBe("“tener”");
  });

  it("does not leave a double space when the group is missing", () => {
    expect(describeLessonSubject(pendingSharedEditor({ group: null }))).toBe(
      "regular verbs",
    );
  });
});
