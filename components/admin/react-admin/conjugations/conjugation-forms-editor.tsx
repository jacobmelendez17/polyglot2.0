"use client";

import { useId } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { PencilLine, Sparkles } from "lucide-react";

import {
  CONJUGATION_CLASSIFICATIONS,
  CONJUGATION_EXPLANATION_MAX_LENGTH,
  normalizeConjugationText,
} from "@/domains/curriculum/conjugation";
import type { AdminConjugationEditor } from "@/domains/admin";

import {
  canFillEmptyRows,
  fillEmptyRows,
  originOfRow,
  ruleFormForRow,
  type ConjugationFormValues,
  type ConjugationValueIssues,
} from "./conjugation-edit-model";
import { CLASSIFICATION_LABELS } from "./conjugation-labels";
import { readableFieldSlots, readableText } from "./readable-text";

/**
 * Where a form came from, in words and an icon — never color alone. Primary
 * text on an outline or a tint, because muted text falls short of 4.5:1 in the
 * light theme (ui-context.md).
 */
function OriginBadge({ origin }: { origin: "generated" | "authored" }) {
  const Icon = origin === "generated" ? Sparkles : PencilLine;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium text-foreground ${
        origin === "generated"
          ? "border border-border bg-background"
          : "bg-primary/15"
      }`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {origin === "generated" ? "Generated" : "Authored"}
    </span>
  );
}

/**
 * The editor's fields (spec 28 Unit 2): classification, one row per subject of
 * the chart — the form and any other accepted answers — and the explanation.
 * Controlled: the values and what is wrong with them come in, an edit goes out;
 * saving and everything else is the caller's.
 *
 * What it adds to plain inputs:
 *
 * - **Classification is chosen, never assumed.** Nothing is selected for a verb
 *   that has none, and the server refuses a verb on the known-irregular list
 *   called regular.
 * - **The regular rules are a suggestion.** "Fill empty forms" fills only the
 *   rows that are blank, a per-row button offers the rule's form beside a
 *   different one, and nothing typed is ever replaced without being asked.
 * - **Origin is visible as it is typed.** A form is *Generated* only if the verb
 *   is regular and the text is exactly what the rules produce; typing over one
 *   makes it *Authored* — the rule the server applies, shown live.
 */
export function ConjugationFormsEditor({
  editor,
  values,
  issues,
  readOnly,
  onChange,
}: {
  editor: AdminConjugationEditor;
  values: ConjugationFormValues;
  issues: ConjugationValueIssues;
  readOnly: boolean;
  onChange: (next: ConjugationFormValues) => void;
}) {
  const classificationLabelId = useId();
  const setRow = (
    index: number,
    patch: Partial<{ form: string; variations: string }>,
  ) =>
    onChange({
      ...values,
      rows: values.rows.map((row, at) =>
        at === index ? { ...row, ...patch } : row,
      ),
    });

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <FormControl error={Boolean(issues.classification)} disabled={readOnly}>
        <FormLabel id={classificationLabelId} sx={readableText}>
          Classification
        </FormLabel>
        <RadioGroup
          row
          aria-labelledby={classificationLabelId}
          value={values.classification}
          onChange={(event) =>
            onChange({
              ...values,
              classification: event.target
                .value as ConjugationFormValues["classification"],
            })
          }
        >
          {CONJUGATION_CLASSIFICATIONS.map((classification) => (
            <FormControlLabel
              key={classification}
              value={classification}
              control={<Radio />}
              label={CLASSIFICATION_LABELS[classification]}
            />
          ))}
        </RadioGroup>
        <FormHelperText sx={readableText}>
          {issues.classification ??
            "Choose it yourself — a verb is never classified automatically."}
        </FormHelperText>
      </FormControl>

      <Box component="section" aria-label="Forms">
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            mb: 1,
          }}
        >
          <Typography variant="subtitle2" component="h2">
            Forms
          </Typography>
          {!readOnly && editor.generation.status === "available" ? (
            <Button
              type="button"
              size="small"
              variant="outlined"
              startIcon={<Sparkles size={14} aria-hidden="true" />}
              disabled={!canFillEmptyRows(values, editor)}
              onClick={() => onChange(fillEmptyRows(values, editor))}
            >
              Fill empty forms from the regular rules
            </Button>
          ) : null}
        </Box>
        {editor.generation.status === "unavailable" ? (
          <Typography variant="body2" sx={{ mb: 1 }}>
            {editor.generation.message}
          </Typography>
        ) : null}

        <Box>
          {editor.subjects.map((subject, index) => {
            const row = values.rows[index] ?? { form: "", variations: "" };
            const origin = originOfRow(values, editor, index);
            const ruleForm = ruleFormForRow(editor, index);
            const offerRuleForm =
              !readOnly &&
              ruleForm !== null &&
              normalizeConjugationText(row.form) !== ruleForm;
            return (
              <Box
                key={subject.code}
                role="group"
                aria-label={subject.label}
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "9rem 1fr 1fr" },
                  columnGap: 1.5,
                  rowGap: 1,
                  alignItems: "start",
                  py: 1.5,
                  borderTop: "1px solid var(--border-default)",
                }}
              >
                <Typography
                  sx={{
                    fontWeight: 500,
                    pt: { sm: 1 },
                    overflowWrap: "anywhere",
                  }}
                >
                  {subject.label}
                </Typography>
                <TextField
                  label="Form"
                  size="small"
                  fullWidth
                  value={row.form}
                  disabled={readOnly}
                  error={index in issues.rows}
                  helperText={issues.rows[index]}
                  onChange={(event) =>
                    setRow(index, { form: event.target.value })
                  }
                  slotProps={{
                    htmlInput: {
                      autoComplete: "off",
                      autoCapitalize: "none",
                      spellCheck: false,
                    },
                    ...readableFieldSlots,
                  }}
                />
                <TextField
                  label="Other accepted answers"
                  size="small"
                  fullWidth
                  value={row.variations}
                  disabled={readOnly}
                  placeholder="Separate with commas"
                  onChange={(event) =>
                    setRow(index, { variations: event.target.value })
                  }
                  slotProps={{
                    htmlInput: {
                      autoComplete: "off",
                      autoCapitalize: "none",
                      spellCheck: false,
                    },
                    ...readableFieldSlots,
                  }}
                />
                {origin || offerRuleForm ? (
                  <Box
                    sx={{
                      gridColumn: { sm: "2 / -1" },
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: 1,
                    }}
                  >
                    {origin ? <OriginBadge origin={origin} /> : null}
                    {offerRuleForm ? (
                      <Button
                        type="button"
                        size="small"
                        onClick={() => setRow(index, { form: ruleForm })}
                      >
                        Use “{ruleForm}”
                      </Button>
                    ) : null}
                  </Box>
                ) : null}
              </Box>
            );
          })}
        </Box>
      </Box>

      <TextField
        label="Explanation"
        slotProps={readableFieldSlots}
        multiline
        minRows={2}
        maxRows={8}
        fullWidth
        value={values.explanation}
        disabled={readOnly}
        error={Boolean(issues.explanation)}
        helperText={
          issues.explanation ??
          `Optional. A short note on the pattern, mainly for irregular verbs — up to ${CONJUGATION_EXPLANATION_MAX_LENGTH} characters. Line breaks are not kept.`
        }
        onChange={(event) =>
          onChange({ ...values, explanation: event.target.value })
        }
      />
    </Box>
  );
}
