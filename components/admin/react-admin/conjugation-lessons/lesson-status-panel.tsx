"use client";

import NextLink from "next/link";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Check } from "lucide-react";

import type { AdminConjugationLessonEditor } from "@/domains/admin";

import { ConjugationCoverageBadge } from "../conjugations/conjugation-coverage-badge";
import {
  coverageOfLessonEditor,
  describeLessonDraftChanges,
  describeLessonSubject,
} from "./lesson-edit-model";

/** What the state means for a learner, in a sentence. */
function describeState(editor: AdminConjugationLessonEditor): string {
  const { record } = editor;
  const subject = describeLessonSubject(editor);
  if (!record) {
    return `Nothing is saved for this lesson yet. Learners who haven't taken it can't start ${subject} until it is written and published.`;
  }
  switch (record.status) {
    case "pending":
      return `Saved, but not live. Learners who haven't taken it can't start ${subject} until it is published.`;
    case "archived":
      return `Withdrawn. Learners who haven't taken it can't start ${subject}. Restore it to edit it again.`;
    case "published":
      return record.hasDraft
        ? "Live, with unpublished changes. Learners still read the published text until the changes are published."
        : `Live. Learners take this lesson before they practice ${subject}.`;
  }
}

/** The part of a form that stays and the part that carries the pattern, the way a learner sees it. */
function FormText({
  form,
  breakdown,
}: {
  form: string;
  breakdown: { lead: string; stem: string; ending: string } | null;
}) {
  if (!breakdown) return <>{form}</>;
  return (
    <>
      {breakdown.lead}
      {breakdown.stem}
      <Box component="strong" sx={{ fontWeight: 700 }}>
        {breakdown.ending}
      </Box>
    </>
  );
}

const referenceListSx = {
  display: "grid",
  gridTemplateColumns: "max-content 1fr",
  columnGap: 2,
  rowGap: 0.25,
  m: 0,
  mt: 0.5,
} as const;

/**
 * What a learner is shown *beside* the author's text — context for the person
 * writing, never saved, so no one repeats it in prose. A shared lesson shows the
 * endings of the pattern and an example regular verb's chart; a verb's own
 * lesson shows that verb's forms, with what departs from the regular pattern
 * marked.
 */
function ShownWithLesson({ editor }: { editor: AdminConjugationLessonEditor }) {
  const { reference } = editor;

  return (
    <Box component="section" aria-label="Shown with this lesson">
      <Typography variant="body2" sx={{ fontWeight: 500 }}>
        Shown with this lesson
      </Typography>
      <Typography variant="body2">
        {editor.kind === "shared"
          ? "Learners also see this table of endings, and the chart of the earliest regular verb in this group that has a published conjugation. You don't write them."
          : "Learners also see this verb's chart, with what differs from the regular pattern marked. You don't write it."}
      </Typography>

      {reference?.kind === "endings" ? (
        <Box component="dl" aria-label="Endings" sx={referenceListSx}>
          {reference.endings.map((entry) => [
            <Box
              component="dt"
              key={`${entry.subjectCode}-subject`}
              sx={{ fontSize: "0.875rem", fontWeight: 500 }}
            >
              {entry.subjectLabel}
            </Box>,
            <Box
              component="dd"
              key={`${entry.subjectCode}-ending`}
              sx={{ m: 0, fontSize: "0.875rem" }}
            >
              -{entry.ending}
            </Box>,
          ])}
        </Box>
      ) : null}

      {reference?.kind === "forms" ? (
        <Box component="dl" aria-label="Forms" sx={referenceListSx}>
          {reference.forms.map((entry) => [
            <Box
              component="dt"
              key={`${entry.subjectCode}-subject`}
              sx={{ fontSize: "0.875rem", fontWeight: 500 }}
            >
              {entry.subjectLabel}
            </Box>,
            <Box
              component="dd"
              key={`${entry.subjectCode}-form`}
              sx={{ m: 0, fontSize: "0.875rem" }}
            >
              <FormText form={entry.form} breakdown={entry.breakdown} />
              {entry.breakdown && !entry.breakdown.followsRegularPattern
                ? " — differs from the regular pattern"
                : null}
            </Box>,
          ])}
        </Box>
      ) : null}

      {editor.kind === "irregular" && !reference && editor.verb ? (
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          No forms are saved for “{editor.verb.term}” yet, so there is no chart
          to show. Save its conjugation first.
        </Typography>
      ) : null}

      {editor.kind === "irregular" && editor.verb ? (
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          <Link
            component={NextLink}
            href={`/admin/conjugations/${editor.verb.learningItemId}?${new URLSearchParams({ tense: editor.tense.code })}`}
            underline="always"
            sx={{ color: "text.primary" }}
          >
            Edit the forms of “{editor.verb.term}”
          </Link>
        </Typography>
      ) : null}
    </Box>
  );
}

/**
 * Where this lesson stands, what stands in the way of publishing, and what
 * learners are shown with it (spec 28 §16.5: the editor must say when coverage is
 * incomplete). Read-only: every decision is made below it.
 *
 * The list of unpublished changes appears only while a draft makes the lesson
 * differ from what learners read — the editor works on the draft, and a person
 * deciding whether to publish needs to see what it would replace.
 */
export function LessonStatusPanel({
  editor,
}: {
  editor: AdminConjugationLessonEditor;
}) {
  const { readiness } = editor;
  const blocked = readiness.issues.length > 0;
  const changes = describeLessonDraftChanges(editor);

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
        <ConjugationCoverageBadge status={coverageOfLessonEditor(editor)} />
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
                key={`${issue.code}:${issue.field ?? ""}:${issue.index ?? ""}`}
              >
                {issue.message}
              </Typography>
            ))}
          </Box>
        </Box>
      ) : null}

      {changes.length > 0 ? (
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            Waiting to be published
          </Typography>
          <Box
            component="ul"
            aria-label="Unpublished changes"
            sx={{ m: 0, mt: 0.5, pl: 2.5, listStyle: "disc" }}
          >
            {changes.map((line) => (
              <Typography component="li" variant="body2" key={line}>
                {line}
              </Typography>
            ))}
          </Box>
        </Box>
      ) : null}

      <ShownWithLesson editor={editor} />
    </Box>
  );
}
