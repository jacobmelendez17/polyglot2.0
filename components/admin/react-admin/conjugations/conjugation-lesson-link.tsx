"use client";

import NextLink from "next/link";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";

import {
  getConjugationConfig,
  regularGroupOfInfinitive,
} from "@/domains/curriculum/conjugation";
import type { AdminConjugationEditor } from "@/domains/admin";

/**
 * The lesson this verb needs, and the way to it (spec 28 Unit 4). A learner takes
 * a lesson before practicing a verb for the first time: a regular verb's is the
 * one its group shares (`-AR`, `-ER`, `-IR`), an irregular verb has its own. So
 * what to link to follows the verb's *saved* classification, and it is shown
 * here — where an author has just said what the verb is — so a verb is not left
 * without a lesson by accident.
 *
 * A regular verb that fits no group has no lesson that could teach it, and the
 * panel says that instead of linking to nothing: the way out is to classify it
 * irregular and write it a lesson of its own.
 *
 * Nothing is shown until a classification has been saved: there is nothing to
 * say about a verb that is not yet either.
 */
export function ConjugationLessonLink({
  editor,
}: {
  editor: AdminConjugationEditor;
}) {
  const { classification } = editor.content;
  if (!classification) return null;

  const config = getConjugationConfig(editor.verb.languageCode);
  const group =
    classification === "regular" && config
      ? regularGroupOfInfinitive(config, editor.verb.term)
      : null;
  const lessonKey = classification === "irregular" ? editor.id : group?.code;

  const query = new URLSearchParams({
    language: editor.verb.languageId,
    tense: editor.tense.code,
  });

  return (
    <Box component="section" aria-label="Lesson">
      <Typography variant="body2" sx={{ fontWeight: 500 }}>
        Lesson
      </Typography>
      {lessonKey ? (
        <>
          <Typography variant="body2">
            {classification === "irregular"
              ? "This verb is irregular, so learners take a lesson written for this verb alone before they practice it."
              : `This verb is regular, so learners take the lesson shared by regular ${group?.label} verbs before they practice it.`}
          </Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            <Link
              component={NextLink}
              href={`/admin/conjugations/lessons/${encodeURIComponent(lessonKey)}?${query}`}
              underline="always"
              sx={{ color: "text.primary" }}
            >
              {classification === "irregular"
                ? "Edit this verb's lesson"
                : `Edit the regular ${group?.label} lesson`}
            </Link>
          </Typography>
        </>
      ) : (
        <Typography variant="body2">
          No regular pattern fits “{editor.verb.term}”, so no shared lesson can
          teach it and learners can&apos;t practice it as a regular verb.
          Classify it irregular to write a lesson for this verb alone.
        </Typography>
      )}
    </Box>
  );
}
