"use client";

import dynamic from "next/dynamic";

import { ListSkeleton } from "../skeletons";

/**
 * The client-only boundary for the conjugation coverage list — same shape and
 * reasons as `dictionary-list-app.tsx`: React Admin and Material UI load as a
 * lazy chunk with SSR off, so only the routes that use them download them.
 */
const ConjugationsListRoot = dynamic(() => import("./conjugations-list-root"), {
  ssr: false,
  loading: () => <ListSkeleton label="Loading conjugations…" rows={6} />,
});

export function AdminConjugationsListApp(props: {
  signInPath: string;
  languages: {
    id: string;
    name: string;
    tenses: { code: string; label: string }[];
  }[];
  /** The selected language's levels — the filter's choices. */
  levels: { id: string; levelNumber: number }[];
}) {
  return <ConjugationsListRoot {...props} />;
}
