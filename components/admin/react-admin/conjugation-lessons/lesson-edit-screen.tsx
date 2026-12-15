"use client";

import { useGetOne } from "react-admin";

import type { AdminConjugationLessonEditor } from "@/domains/admin";

import { AdminProblem, blockingError } from "../admin-problem";
import { FormSkeleton } from "../skeletons";
import { useAdminPermissions } from "../use-admin-permissions";
import { LessonEditor } from "./lesson-editor";
import { useLessonCommands } from "./use-lesson-commands";

/**
 * A lesson on its own page (spec 28 Unit 4): the teaching text for one tense,
 * saved as a draft or in place, and published, archived or restored by an Admin.
 * The lesson twin of `conjugations/conjugation-edit-screen.tsx`.
 *
 * The editor is fetched here, not handed down by the page: the version it
 * carries is the token every command sends back, so it must be the server's
 * *current* one — refetched after each command, and never on a tab regaining
 * focus, which could replace what someone is typing with another person's save.
 * What someone else changed meanwhile is found out the honest way: the command is
 * refused as stale, and the person chooses to reload.
 *
 * What may be offered follows the *server's* answer (`GET /api/v1/admin/me`,
 * refetched on focus), never a role name held here. Every endpoint refuses what
 * the caller may not do regardless; nothing here is what protects the content.
 */
export function LessonEditScreen({
  lessonKey,
  languageId,
  tenseCode,
}: {
  /** A regular group (`ar`), or a verb's id for that verb's own lesson. */
  lessonKey: string;
  languageId: string;
  /** The tense to edit; absent means the language's first. */
  tenseCode?: string;
}) {
  const permissions = useAdminPermissions();
  const commands = useLessonCommands();
  const query = useGetOne<AdminConjugationLessonEditor & { id: string }>(
    "conjugationLessons",
    { id: lessonKey, meta: { language: languageId, tense: tenseCode } },
    { refetchOnWindowFocus: false },
  );

  const problem =
    blockingError(query.error, Boolean(query.data)) ??
    blockingError(permissions.error, Boolean(permissions.permissions));
  if (problem) {
    return (
      <AdminProblem
        error={problem}
        onRetry={() => {
          void query.refetch();
          void permissions.refetch();
        }}
      />
    );
  }
  if (!query.data || !permissions.permissions) {
    return <FormSkeleton label="Loading the lesson…" fields={5} />;
  }

  const editor = query.data;
  const canEdit = Boolean(
    permissions.permissions.resources.conjugationLessons?.includes("edit"),
  );
  const canPublish = permissions.permissions.canPublishCurriculum;

  return (
    <LessonEditor
      // A new version means the server holds something else: start the form from it.
      key={`${editor.key}:${editor.tense.code}:${editor.record?.version ?? "new"}`}
      editor={editor}
      canEdit={canEdit}
      canPublish={canPublish}
      commands={commands}
      onReload={() => {
        commands.clearFailure();
        void query.refetch();
      }}
    />
  );
}
