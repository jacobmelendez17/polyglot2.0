"use client";

import { useEffect, useId, useRef } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormHelperText from "@mui/material/FormHelperText";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Plus, Trash2 } from "lucide-react";

import {
  CONJUGATION_LESSON_LIMITS,
  lessonFieldLabel,
} from "@/domains/curriculum/conjugation";
import type { AdminConjugationLessonEditor } from "@/domains/admin";

import { readableFieldSlots } from "../conjugations/readable-text";
import {
  lessonParagraphSections,
  type LessonFormValues,
  type LessonListField,
  type LessonValueIssues,
} from "./lesson-edit-model";

type ListName = "examples" | LessonListField;

/** What one entry of a list is called, in the singular — for its label and its Remove button. */
const ITEM_NAMES = {
  examples: "Example",
  commonMistakes: "Common mistake",
  usageNotes: "Usage note",
} as const satisfies Record<ListName, string>;

/** Says what each list is for, where it is edited. */
const LIST_HINTS = {
  examples: `Sentences in the language being studied, each with its English translation. Required to publish: at least one. Up to ${CONJUGATION_LESSON_LIMITS.exampleCount}, each part up to ${CONJUGATION_LESSON_LIMITS.sentence} characters.`,
  commonMistakes: `Optional. Slips learners often make with this pattern. Up to ${CONJUGATION_LESSON_LIMITS.listCount}, each up to ${CONJUGATION_LESSON_LIMITS.listItem} characters.`,
  usageNotes: `Optional. Exceptions and extra notes. Up to ${CONJUGATION_LESSON_LIMITS.listCount}, each up to ${CONJUGATION_LESSON_LIMITS.listItem} characters.`,
} as const satisfies Record<ListName, string>;

const noSpellcheckInput = {
  autoComplete: "off",
  spellCheck: false,
} as const;

/**
 * The lesson's fields (spec 28 Unit 4): the text sections, the examples, and the
 * two short lists. Controlled: the values and what is wrong with them come in, an
 * edit goes out; saving and everything else is the caller's.
 *
 * What it adds to plain inputs:
 *
 * - **Sections follow the kind of lesson.** A shared lesson has two; a verb's own
 *   lesson also has the four sections about what makes it irregular. A shared
 *   lesson shows one of those only if it already holds text, so it can be
 *   cleared.
 * - **Rows keep keyboard users where they are.** Adding a row moves focus into
 *   it; removing one moves focus to that list's "Add" button, so it never falls
 *   back to the top of the page.
 * - **Plain text.** Nothing typed here is ever markup; the hints say so only
 *   where it matters (line breaks in a paragraph are kept, in a list entry not).
 */
export function LessonFieldsEditor({
  editor,
  values,
  issues,
  readOnly,
  onChange,
}: {
  editor: AdminConjugationLessonEditor;
  values: LessonFormValues;
  issues: LessonValueIssues;
  readOnly: boolean;
  onChange: (next: LessonFormValues) => void;
}) {
  const baseId = useId();
  const pendingFocus = useRef<string | null>(null);

  // After a render that added or removed a row, put focus where the person's
  // attention is. Cleared as soon as it is used.
  useEffect(() => {
    if (pendingFocus.current === null) return;
    document.getElementById(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  });

  const rowId = (list: ListName, index: number, part: string) =>
    `${baseId}-${list}-${index}-${part}`;
  const addButtonId = (list: ListName) => `${baseId}-${list}-add`;

  const setExample = (
    index: number,
    patch: Partial<LessonFormValues["examples"][number]>,
  ) =>
    onChange({
      ...values,
      examples: values.examples.map((example, at) =>
        at === index ? { ...example, ...patch } : example,
      ),
    });
  const addExample = () => {
    pendingFocus.current = rowId(
      "examples",
      values.examples.length,
      "sentence",
    );
    onChange({
      ...values,
      examples: [...values.examples, { sentence: "", translation: "" }],
    });
  };
  const removeExample = (index: number) => {
    pendingFocus.current = addButtonId("examples");
    onChange({
      ...values,
      examples: values.examples.filter((_, at) => at !== index),
    });
  };

  const setItem = (list: LessonListField, index: number, text: string) =>
    onChange({
      ...values,
      [list]: values[list].map((item, at) => (at === index ? text : item)),
    });
  const addItem = (list: LessonListField) => {
    pendingFocus.current = rowId(list, values[list].length, "text");
    onChange({ ...values, [list]: [...values[list], ""] });
  };
  const removeItem = (list: LessonListField, index: number) => {
    pendingFocus.current = addButtonId(list);
    onChange({
      ...values,
      [list]: values[list].filter((_, at) => at !== index),
    });
  };

  const exampleLimit = CONJUGATION_LESSON_LIMITS.exampleCount;
  const listLimit = CONJUGATION_LESSON_LIMITS.listCount;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {lessonParagraphSections(editor.kind, values).map((section) => (
        <TextField
          key={section.field}
          label={section.label}
          slotProps={readableFieldSlots}
          multiline
          minRows={section.minRows}
          maxRows={14}
          fullWidth
          value={values[section.field]}
          disabled={readOnly}
          error={Boolean(issues.fields[section.field])}
          helperText={issues.fields[section.field] ?? section.hint}
          onChange={(event) =>
            onChange({ ...values, [section.field]: event.target.value })
          }
        />
      ))}

      <Box component="section" aria-label="Examples">
        <Typography variant="subtitle2" component="h2">
          {lessonFieldLabel(editor.kind, "examples")}
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          {LIST_HINTS.examples}
        </Typography>
        {issues.fields.examples ? (
          <FormHelperText error sx={{ mb: 1 }}>
            {issues.fields.examples}
          </FormHelperText>
        ) : null}

        {values.examples.map((example, index) => (
          <Box
            key={index}
            role="group"
            aria-label={`${ITEM_NAMES.examples} ${index + 1}`}
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr auto" },
              columnGap: 1.5,
              rowGap: 1,
              alignItems: "start",
              py: 1.5,
              borderTop: "1px solid var(--border-default)",
            }}
          >
            <TextField
              id={rowId("examples", index, "sentence")}
              label="Sentence"
              size="small"
              fullWidth
              multiline
              value={example.sentence}
              disabled={readOnly}
              error={index in issues.examples}
              onChange={(event) =>
                setExample(index, { sentence: event.target.value })
              }
              slotProps={{
                htmlInput: noSpellcheckInput,
                ...readableFieldSlots,
              }}
            />
            <TextField
              id={rowId("examples", index, "translation")}
              label="English translation"
              size="small"
              fullWidth
              multiline
              value={example.translation}
              disabled={readOnly}
              error={index in issues.examples}
              onChange={(event) =>
                setExample(index, { translation: event.target.value })
              }
              slotProps={{
                htmlInput: noSpellcheckInput,
                ...readableFieldSlots,
              }}
            />
            {!readOnly ? (
              <Button
                type="button"
                size="small"
                color="inherit"
                startIcon={<Trash2 size={14} aria-hidden="true" />}
                aria-label={`Remove ${ITEM_NAMES.examples.toLowerCase()} ${index + 1}`}
                onClick={() => removeExample(index)}
                sx={{ mt: { sm: 0.5 } }}
              >
                Remove
              </Button>
            ) : null}
            {index in issues.examples ? (
              <FormHelperText error sx={{ gridColumn: "1 / -1", m: 0 }}>
                {issues.examples[index]}
              </FormHelperText>
            ) : null}
          </Box>
        ))}

        {!readOnly ? (
          <Button
            id={addButtonId("examples")}
            type="button"
            size="small"
            variant="outlined"
            startIcon={<Plus size={14} aria-hidden="true" />}
            disabled={values.examples.length >= exampleLimit}
            onClick={addExample}
            sx={{ mt: 1 }}
          >
            Add example
          </Button>
        ) : null}
      </Box>

      {(["commonMistakes", "usageNotes"] as const).map((list) => (
        <Box
          key={list}
          component="section"
          aria-label={lessonFieldLabel(editor.kind, list)}
        >
          <Typography variant="subtitle2" component="h2">
            {lessonFieldLabel(editor.kind, list)}
          </Typography>
          <Typography variant="body2" sx={{ mb: 1 }}>
            {LIST_HINTS[list]}
          </Typography>
          {issues.fields[list] ? (
            <FormHelperText error sx={{ mb: 1 }}>
              {issues.fields[list]}
            </FormHelperText>
          ) : null}

          {values[list].map((item, index) => (
            <Box
              key={index}
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr auto" },
                columnGap: 1.5,
                rowGap: 0.5,
                alignItems: "start",
                py: 1,
              }}
            >
              <TextField
                id={rowId(list, index, "text")}
                label={`${ITEM_NAMES[list]} ${index + 1}`}
                size="small"
                fullWidth
                multiline
                value={item}
                disabled={readOnly}
                error={index in issues.items[list]}
                helperText={issues.items[list][index]}
                onChange={(event) => setItem(list, index, event.target.value)}
                slotProps={{
                  htmlInput: noSpellcheckInput,
                  ...readableFieldSlots,
                }}
              />
              {!readOnly ? (
                <Button
                  type="button"
                  size="small"
                  color="inherit"
                  startIcon={<Trash2 size={14} aria-hidden="true" />}
                  aria-label={`Remove ${ITEM_NAMES[list].toLowerCase()} ${index + 1}`}
                  onClick={() => removeItem(list, index)}
                  sx={{ mt: { sm: 0.5 } }}
                >
                  Remove
                </Button>
              ) : null}
            </Box>
          ))}

          {!readOnly ? (
            <Button
              id={addButtonId(list)}
              type="button"
              size="small"
              variant="outlined"
              startIcon={<Plus size={14} aria-hidden="true" />}
              disabled={values[list].length >= listLimit}
              onClick={() => addItem(list)}
              sx={{ mt: 0.5 }}
            >
              Add {ITEM_NAMES[list].toLowerCase()}
            </Button>
          ) : null}
        </Box>
      ))}
    </Box>
  );
}
