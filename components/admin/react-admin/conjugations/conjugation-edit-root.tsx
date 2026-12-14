"use client";

import { ReactAdminProvider } from "../react-admin-provider";
import { ConjugationEditScreen } from "./conjugation-edit-screen";

/** Everything React Admin/Material UI for this screen, in one module, so the dynamic import in `conjugation-edit-app.tsx` is a single lazy chunk. */
export default function ConjugationEditRoot({
  signInPath,
  learningItemId,
  tenseCode,
}: {
  signInPath: string;
  learningItemId: string;
  tenseCode?: string;
}) {
  return (
    <ReactAdminProvider signInPath={signInPath}>
      <ConjugationEditScreen
        learningItemId={learningItemId}
        tenseCode={tenseCode}
      />
    </ReactAdminProvider>
  );
}
