"use client";

import { ReactAdminProvider } from "../react-admin-provider";
import { LessonEditScreen } from "./lesson-edit-screen";

/** Everything React Admin/Material UI for this screen, in one module, so the dynamic import in `lesson-edit-app.tsx` is a single lazy chunk. */
export default function LessonEditRoot({
  signInPath,
  lessonKey,
  languageId,
  tenseCode,
}: {
  signInPath: string;
  lessonKey: string;
  languageId: string;
  tenseCode?: string;
}) {
  return (
    <ReactAdminProvider signInPath={signInPath}>
      <LessonEditScreen
        lessonKey={lessonKey}
        languageId={languageId}
        tenseCode={tenseCode}
      />
    </ReactAdminProvider>
  );
}
