"use client";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Check } from "lucide-react";

import type { AdminConjugationEditor } from "@/domains/admin";

import { ConjugationCoverageBadge } from "./conjugation-coverage-badge";
import { coverageOfEditor } from "./conjugation-edit-model";
import { ConjugationLessonLink } from "./conjugation-lesson-link";

/** What the state means for a learner, in a sentence. */
function describeState(editor: AdminConjugationEditor): string {
  const { record } = editor;
  if (!record) {
    return "Nothing is saved for this verb yet. Choose a classification and enter the forms, then save.";
  }
  switch (record.status) {
    case "pending":
      return "Saved, but not live. Learners can't practice this verb until it is published.";
    case "archived":
      return "Withdrawn. Learners can't practice this verb. Restore it to edit it again.";
    case "published":
      return record.hasDraft
        ? "Live, with unpublished changes. Learners still see the version below until the changes are published."
        : "Live. Learners can practice this verb.";
  }
}

/**
 * Where this verb's conjugation stands, what learners see right now, and what
 * stands in the way of publishing (spec 28 §16.5: the editor must say when
 * coverage is incomplete). Read-only: every decision is made below it.
 *
 * "What learners see now" appears only while an unpublished edit makes it
 * differ from what the form shows — the editor works on the draft, and a person
 * deciding whether to publish it needs to see what it would replace.
 */
export function ConjugationStatusPanel({
  editor,
}: {
  editor: AdminConjugationEditor;
}) {
  const { readiness, live, subjects } = editor;
  const blocked = readiness.issues.length > 0;

  return (
    <Box
      component="section"
      aria-label="Status"
      sx={{
        border: "1px solid var(--border-default)",
        borderRadius: "calc(var(--radius) * 1.4)",
        p: 2,
        mb: 3,
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
      }}
    >
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 1.5,
        }}
      >
        <ConjugationCoverageBadge status={coverageOfEditor(editor)} />
        <Typography variant="body2" sx={{ flex: "1 1 18rem" }}>
          {describeState(editor)}
        </Typography>
      </Box>

      {readiness.ready ? (
        // Primary text beside a green check: the success color itself is too
        // faint to read as text on the page (4.5:1, ui-context.md).
        <Typography
          variant="body2"
          sx={{ display: "flex", alignItems: "center", gap: 0.75 }}
        >
          <Box
            component="span"
            sx={{ display: "inline-flex", color: "success.main" }}
          >
            <Check size={16} aria-hidden="true" />
          </Box>
          Ready to publish.
        </Typography>
      ) : blocked ? (
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            To publish, fix:
          </Typography>
          <Box
            component="ul"
            sx={{ m: 0, mt: 0.5, pl: 2.5, listStyle: "disc" }}
          >
            {readiness.issues.map((issue) => (
              <Typography
                component="li"
                variant="body2"
                key={`${issue.code}:${issue.subjectCode ?? ""}`}
              >
                {issue.message}
              </Typography>
            ))}
          </Box>
        </Box>
      ) : null}

      {live ? (
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            What learners see now
          </Typography>
          <Box
            component="dl"
            aria-label="Live forms"
            sx={{
              display: "grid",
              gridTemplateColumns: "max-content 1fr",
              columnGap: 2,
              rowGap: 0.25,
              m: 0,
              mt: 0.5,
            }}
          >
            {subjects.map((subject) => {
              const entry = live.forms.find(
                (form) => form.subjectCode === subject.code,
              );
              return [
                <Box
                  component="dt"
                  key={`${subject.code}-subject`}
                  sx={{ fontSize: "0.875rem", fontWeight: 500 }}
                >
                  {subject.label}
                </Box>,
                <Box
                  component="dd"
                  key={`${subject.code}-form`}
                  sx={{ m: 0, fontSize: "0.875rem" }}
                >
                  {entry ? entry.form : "—"}
                </Box>,
              ];
            })}
          </Box>
        </Box>
      ) : null}

      <ConjugationLessonLink editor={editor} />
    </Box>
  );
}
