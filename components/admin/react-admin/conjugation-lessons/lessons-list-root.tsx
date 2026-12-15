"use client";

import { ReactAdminProvider } from "../react-admin-provider";
import {
  LessonsListScreen,
  type LessonListLanguage,
} from "./lessons-list-screen";

/** Everything React Admin/Material UI for this screen, in one module, so the dynamic import in `lessons-list-app.tsx` is a single lazy chunk. */
export default function LessonsListRoot({
  signInPath,
  languageId,
  tenseCode,
  languages,
}: {
  signInPath: string;
  languageId: string;
  tenseCode?: string;
  languages: LessonListLanguage[];
}) {
  return (
    <ReactAdminProvider signInPath={signInPath}>
      <LessonsListScreen
        languageId={languageId}
        tenseCode={tenseCode}
        languages={languages}
      />
    </ReactAdminProvider>
  );
}
