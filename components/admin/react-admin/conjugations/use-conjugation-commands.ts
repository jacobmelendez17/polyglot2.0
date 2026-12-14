import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useDataProvider } from "react-admin";

import type {
  AdminConjugationCommandResult,
  AdminConjugationEditor,
  AdminConjugationSaveRequest,
} from "@/domains/admin";

import {
  describeAdminError,
  type AdminErrorDescription,
} from "../admin-api-error";
import type { AdminDataProvider } from "../admin-data-provider";
import { useIntentKey } from "../use-intent-key";

/** What the person is told after a command went through. */
export type ConjugationNotice =
  "saved" | "unchanged" | "published" | "archived" | "restored" | "discarded";

export const CONJUGATION_NOTICES = {
  saved: "Saved.",
  unchanged: "Nothing to save — there are no changes.",
  published: "Published.",
  archived: "Archived. Learners no longer see it.",
  restored: "Restored as pending. Publish it to make it live again.",
  discarded: "Unpublished changes discarded.",
} as const satisfies Record<ConjugationNotice, string>;

type SaveInput = Omit<AdminConjugationSaveRequest, "idempotencyKey">;

/**
 * The five conjugation commands behind the editor (spec 28 Unit 2), and what
 * the screen needs to say about them: whether one is running, what the server
 * answered, and what went through.
 *
 * Lives in the screen *above* the form, not in it: a successful command bumps the
 * record's version, the editor remounts on the new version (so the form starts
 * from what the server now holds), and what was said — "Saved." — must survive that.
 *
 * Rules that must not drift from the other Admin commands:
 *
 * - **One at a time.** A second press while one is running does nothing.
 * - **Idempotency follows `useIntentKey`**: an identical retry of a failed command
 *   reuses its key (so an answer lost on the way back is replayed, not applied
 *   twice), a changed one gets a new key, and a command that succeeded spends it.
 * - **A refusal is shown, never thrown.** `failure` carries it; what was typed is
 *   kept, so it can be fixed and sent again.
 * - **After success the lists and the editor are marked stale and refetched**
 *   *before* the command reports done, so the next command never carries the old
 *   version.
 */
export function useConjugationCommands() {
  const dataProvider = useDataProvider<AdminDataProvider>();
  const queryClient = useQueryClient();
  const keys = useIntentKey();

  const [failure, setFailure] = useState<AdminErrorDescription | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<ConjugationNotice | null>(null);
  const running = useRef(false);

  async function run(
    fingerprint: unknown,
    send: (idempotencyKey: string) => Promise<AdminConjugationCommandResult>,
    noticeOf: (result: AdminConjugationCommandResult) => ConjugationNotice,
  ): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    setFailure(null);
    setNotice(null);
    try {
      const result = await send(keys.keyFor(fingerprint));
      keys.completed();
      await queryClient.invalidateQueries({ queryKey: ["conjugations"] });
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

  return {
    failure,
    pending,
    notice,
    clearFailure: () => setFailure(null),
    clearNotice: () => setNotice(null),

    /** Saves what is typed. Resolves whether the server accepted it. */
    save(editor: AdminConjugationEditor, request: SaveInput) {
      return run(
        { command: "save", id: editor.id, ...request },
        (idempotencyKey) =>
          dataProvider.saveConjugation(editor.id, {
            ...request,
            idempotencyKey,
          }),
        (result) => (result.changed ? "saved" : "unchanged"),
      );
    },

    publish(editor: AdminConjugationEditor) {
      const version = editor.record?.version;
      if (version === undefined) return Promise.resolve(false);
      return run(
        {
          command: "publish",
          id: editor.id,
          tense: editor.tense.code,
          version,
        },
        (idempotencyKey) =>
          dataProvider.publishConjugation(editor.id, {
            tense: editor.tense.code,
            expectedVersion: version,
            idempotencyKey,
          }),
        () => "published",
      );
    },

    archive(editor: AdminConjugationEditor, reason: string) {
      const version = editor.record?.version;
      if (version === undefined) return Promise.resolve(false);
      const trimmed = reason.trim();
      return run(
        {
          command: "archive",
          id: editor.id,
          tense: editor.tense.code,
          version,
          reason: trimmed,
        },
        (idempotencyKey) =>
          dataProvider.archiveConjugation(editor.id, {
            tense: editor.tense.code,
            expectedVersion: version,
            ...(trimmed === "" ? {} : { reason: trimmed }),
            idempotencyKey,
          }),
        () => "archived",
      );
    },

    restore(editor: AdminConjugationEditor) {
      const version = editor.record?.version;
      if (version === undefined) return Promise.resolve(false);
      return run(
        {
          command: "restore",
          id: editor.id,
          tense: editor.tense.code,
          version,
        },
        (idempotencyKey) =>
          dataProvider.restoreConjugation(editor.id, {
            tense: editor.tense.code,
            expectedVersion: version,
            idempotencyKey,
          }),
        () => "restored",
      );
    },

    discardDraft(editor: AdminConjugationEditor) {
      const version = editor.record?.version;
      if (version === undefined) return Promise.resolve(false);
      return run(
        {
          command: "discard",
          id: editor.id,
          tense: editor.tense.code,
          version,
        },
        (idempotencyKey) =>
          dataProvider.discardConjugationDraft(editor.id, {
            tense: editor.tense.code,
            expectedVersion: version,
            idempotencyKey,
          }),
        () => "discarded",
      );
    },
  };
}

export type ConjugationCommands = ReturnType<typeof useConjugationCommands>;
