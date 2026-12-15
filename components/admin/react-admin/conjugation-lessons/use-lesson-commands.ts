import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useDataProvider } from "react-admin";

import type {
  AdminConjugationLessonCommandResult,
  AdminConjugationLessonEditor,
  AdminConjugationLessonSaveRequest,
} from "@/domains/admin";

import {
  describeAdminError,
  type AdminErrorDescription,
} from "../admin-api-error";
import type { AdminDataProvider } from "../admin-data-provider";
import { useIntentKey } from "../use-intent-key";

/** What the person is told after a command went through. */
export type LessonNotice =
  "saved" | "unchanged" | "published" | "archived" | "restored" | "discarded";

export const LESSON_NOTICES = {
  saved: "Saved.",
  unchanged: "Nothing to save — there are no changes.",
  published: "Published.",
  archived: "Archived. Learners no longer see it.",
  restored: "Restored as pending. Publish it to make it live again.",
  discarded: "Unpublished changes discarded.",
} as const satisfies Record<LessonNotice, string>;

type SaveInput = Omit<AdminConjugationLessonSaveRequest, "idempotencyKey">;

/**
 * The five lesson commands behind the editor (spec 28 Unit 4), and what the
 * screen needs to say about them: whether one is running, what the server
 * answered, and what went through. The lesson twin of
 * `conjugations/use-conjugation-commands.ts`, under the same rules:
 *
 * - **One at a time.** A second press while one is running does nothing.
 * - **Idempotency follows `useIntentKey`**: an identical retry of a failed
 *   command reuses its key (so an answer lost on the way back is replayed, not
 *   applied twice), a changed one gets a new key, and a command that succeeded
 *   spends it.
 * - **A refusal is shown, never thrown.** `failure` carries it; what was typed is
 *   kept, so it can be fixed and sent again.
 * - **After success the editor and the list are marked stale and refetched**
 *   *before* the command reports done, so the next command never carries the old
 *   version.
 *
 * It lives in the screen *above* the form, not in it: a successful command bumps
 * the version, the editor remounts on the new one (so the form starts from what
 * the server now holds), and what was said — "Saved." — must survive that.
 */
export function useLessonCommands() {
  const dataProvider = useDataProvider<AdminDataProvider>();
  const queryClient = useQueryClient();
  const keys = useIntentKey();

  const [failure, setFailure] = useState<AdminErrorDescription | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<LessonNotice | null>(null);
  const running = useRef(false);

  async function run(
    fingerprint: unknown,
    send: (
      idempotencyKey: string,
    ) => Promise<AdminConjugationLessonCommandResult>,
    noticeOf: (result: AdminConjugationLessonCommandResult) => LessonNotice,
  ): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    setFailure(null);
    setNotice(null);
    try {
      const result = await send(keys.keyFor(fingerprint));
      keys.completed();
      await queryClient.invalidateQueries({
        queryKey: ["conjugationLessons"],
      });
      setNotice(noticeOf(result));
      return true;
    } catch (error) {
      setFailure(describeAdminError(error));
      return false;
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  /** What every command after the first save sends: where the lesson is, and the version being acted on. */
  function target(editor: AdminConjugationLessonEditor, version: number) {
    return {
      language: editor.languageId,
      tense: editor.tense.code,
      expectedVersion: version,
    };
  }

  return {
    failure,
    pending,
    notice,
    clearFailure: () => setFailure(null),
    clearNotice: () => setNotice(null),

    /** Saves what is typed. Resolves whether the server accepted it. */
    save(editor: AdminConjugationLessonEditor, request: SaveInput) {
      return run(
        { command: "save", key: editor.key, ...request },
        (idempotencyKey) =>
          dataProvider.saveConjugationLesson(editor.key, {
            ...request,
            idempotencyKey,
          }),
        (result) => (result.changed ? "saved" : "unchanged"),
      );
    },

    publish(editor: AdminConjugationLessonEditor) {
      const version = editor.record?.version;
      if (version === undefined) return Promise.resolve(false);
      return run(
        { command: "publish", key: editor.key, ...target(editor, version) },
        (idempotencyKey) =>
          dataProvider.publishConjugationLesson(editor.key, {
            ...target(editor, version),
            idempotencyKey,
          }),
        () => "published",
      );
    },

    archive(editor: AdminConjugationLessonEditor, reason: string) {
      const version = editor.record?.version;
      if (version === undefined) return Promise.resolve(false);
      const trimmed = reason.trim();
      return run(
        {
          command: "archive",
          key: editor.key,
          ...target(editor, version),
          reason: trimmed,
        },
        (idempotencyKey) =>
          dataProvider.archiveConjugationLesson(editor.key, {
            ...target(editor, version),
            ...(trimmed === "" ? {} : { reason: trimmed }),
            idempotencyKey,
          }),
        () => "archived",
      );
    },

    restore(editor: AdminConjugationLessonEditor) {
      const version = editor.record?.version;
      if (version === undefined) return Promise.resolve(false);
      return run(
        { command: "restore", key: editor.key, ...target(editor, version) },
        (idempotencyKey) =>
          dataProvider.restoreConjugationLesson(editor.key, {
            ...target(editor, version),
            idempotencyKey,
          }),
        () => "restored",
      );
    },

    discardDraft(editor: AdminConjugationLessonEditor) {
      const version = editor.record?.version;
      if (version === undefined) return Promise.resolve(false);
      return run(
        { command: "discard", key: editor.key, ...target(editor, version) },
        (idempotencyKey) =>
          dataProvider.discardConjugationLessonDraft(editor.key, {
            ...target(editor, version),
            idempotencyKey,
          }),
        () => "discarded",
      );
    },
  };
}

export type LessonCommands = ReturnType<typeof useLessonCommands>;
