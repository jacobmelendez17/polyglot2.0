"use client";

import { useGetOne } from "react-admin";

import type { AdminConjugationEditor } from "@/domains/admin";

import { AdminProblem, blockingError } from "../admin-problem";
import { FormSkeleton } from "../skeletons";
import { useAdminPermissions } from "../use-admin-permissions";
import { ConjugationEditor } from "./conjugation-editor";
import { useConjugationCommands } from "./use-conjugation-commands";

/**
 * A verb's conjugation on its own page (spec 28 Unit 2): the forms for one tense,
 * saved as a draft or in place, and published, archived or restored by an Admin.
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
export function ConjugationEditScreen({
  learningItemId,
  tenseCode,
}: {
  learningItemId: string;
  /** The tense to edit; absent means the language's first. */
  tenseCode?: string;
}) {
  const permissions = useAdminPermissions();
  const commands = useConjugationCommands();
  const query = useGetOne<AdminConjugationEditor>(
    "conjugations",
    { id: learningItemId, meta: { tense: tenseCode } },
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
    return <FormSkeleton label="Loading the conjugation…" fields={6} />;
  }

  const editor = query.data;
  // The vocabulary item itself being archived locks everything, as it does on the server.
  const unlocked = editor.verb.status !== "archived";
  const canEdit =
    unlocked &&
    Boolean(permissions.permissions.resources.conjugations?.includes("edit"));
  const canPublish = unlocked && permissions.permissions.canPublishCurriculum;

  return (
    <ConjugationEditor
      // A new version means the server holds something else: start the form from it.
      key={`${editor.id}:${editor.tense.code}:${editor.record?.version ?? "new"}`}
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
