"use client";

import dynamic from "next/dynamic";

import { ListSkeleton } from "../skeletons";

/**
 * The client-only boundary for the shared-lesson list — same shape and reasons as
 * `conjugations/conjugations-list-app.tsx`: React Admin and Material UI load as a
 * lazy chunk with SSR off, so only the routes that use them download them.
 */
const LessonsListRoot = dynamic(() => import("./lessons-list-root"), {
  ssr: false,
  loading: () => <ListSkeleton label="Loading lessons…" rows={3} />,
});

export function AdminConjugationLessonsListApp(props: {
  signInPath: string;
  languageId: string;
  tenseCode?: string;
  languages: {
    id: string;
    name: string;
    tenses: { code: string; label: string }[];
  }[];
}) {
  return <LessonsListRoot {...props} />;
}
