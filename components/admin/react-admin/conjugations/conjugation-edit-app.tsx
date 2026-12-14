"use client";

import dynamic from "next/dynamic";

import { FormSkeleton } from "../skeletons";

/**
 * The client-only boundary for a verb's conjugation editor — same shape and
 * reasons as `level-edit-app.tsx`: React Admin and Material UI load as a lazy
 * chunk with SSR off, so only the routes that use them download them. The server
 * page renders the heading; this is only the editor.
 */
const ConjugationEditRoot = dynamic(() => import("./conjugation-edit-root"), {
  ssr: false,
  loading: () => <FormSkeleton label="Loading the conjugation…" fields={6} />,
});

export function AdminConjugationEditApp(props: {
  signInPath: string;
  learningItemId: string;
  tenseCode?: string;
}) {
  return <ConjugationEditRoot {...props} />;
}
