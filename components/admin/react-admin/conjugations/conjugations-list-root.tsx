"use client";

import { ReactAdminProvider } from "../react-admin-provider";
import { ConjugationsListScreen } from "./conjugations-list-screen";

/** Everything React Admin/Material UI for this screen, in one module, so the dynamic import in `conjugations-list-app.tsx` is a single lazy chunk. */
export default function ConjugationsListRoot({
  signInPath,
  languages,
  levels,
}: {
  signInPath: string;
  languages: {
    id: string;
    name: string;
    tenses: { code: string; label: string }[];
  }[];
  levels: { id: string; levelNumber: number }[];
}) {
  return (
    <ReactAdminProvider signInPath={signInPath}>
      <ConjugationsListScreen languages={languages} levels={levels} />
    </ReactAdminProvider>
  );
}
