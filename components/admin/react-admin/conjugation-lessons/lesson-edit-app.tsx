"use client";

import dynamic from "next/dynamic";

import { FormSkeleton } from "../skeletons";

/**
 * The client-only boundary for a lesson's editor — same shape and reasons as
 * `conjugations/conjugation-edit-app.tsx`: React Admin and Material UI load as a
 * lazy chunk with SSR off, so only the routes that use them download them. The
 * server page renders the heading; this is only the editor.
 */
const LessonEditRoot = dynamic(() => import("./lesson-edit-root"), {
  ssr: false,
  loading: () => <FormSkeleton label="Loading the lesson…" fields={5} />,
});

export function AdminConjugationLessonEditApp(props: {
  signInPath: string;
  lessonKey: string;
  languageId: string;
  tenseCode?: string;
}) {
  return <LessonEditRoot {...props} />;
}
