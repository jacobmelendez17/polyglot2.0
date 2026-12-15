"use client";

import { useState } from "react";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";

import type { AdminConjugationLessonEditor } from "@/domains/admin";
import { CONJUGATION_LESSON_ARCHIVE_REASON_MAX } from "@/domains/curriculum/conjugation";

import {
  BulkCommandDialog,
  ImpactNotes,
} from "../curriculum/bulk-command-dialog";
import { readableFieldSlots } from "../conjugations/readable-text";
import {
  describeLessonDraftChanges,
  describeLessonSubject,
} from "./lesson-edit-model";
import type { LessonCommands } from "./use-lesson-commands";

export type LessonDialogKind = "publish" | "archive" | "restore" | "discard";

/**
 * The confirmation around one of the four commands that change what learners
 * can read or throw work away (spec 28 Unit 4): what it will do, said before
 * anything is sent, and the failure handling every Admin command dialog shares
 * (`BulkCommandDialog`): a refusal appears **in the dialog**, a stale one offers
 * only a reload — never a blind retry on an old version — and a lost permission
 * offers only "Close".
 *
 * Save is not here: it is the form's own button, and it changes nothing a
 * learner reads.
 */
export function LessonCommandDialog({
  kind,
  editor,
  commands,
  onClose,
  onReload,
}: {
  kind: LessonDialogKind;
  editor: AdminConjugationLessonEditor;
  commands: LessonCommands;
  onClose: () => void;
  onReload: () => void;
}) {
  const [reason, setReason] = useState("");
  const title = editor.title;
  const subject = describeLessonSubject(editor);
  const record = editor.record;
  const hasDraft = record?.hasDraft ?? false;
  const wasLive = record?.status === "published";

  async function confirm() {
    const accepted =
      kind === "publish"
        ? await commands.publish(editor)
        : kind === "archive"
          ? await commands.archive(editor, reason)
          : kind === "restore"
            ? await commands.restore(editor)
            : await commands.discardDraft(editor);
    if (accepted) onClose();
  }

  const shared = {
    titleId: `lesson-${kind}-title`,
    pending: commands.pending,
    failure: commands.failure,
    onConfirm: () => void confirm(),
    onClose,
    onReload,
    reloadLabel: "Reload this page",
  } as const;

  if (kind === "publish") {
    return (
      <BulkCommandDialog
        {...shared}
        title={hasDraft ? "Publish these changes?" : "Publish this lesson?"}
        confirmLabel="Publish"
        pendingLabel="Publishing…"
      >
        {hasDraft ? (
          <>
            <Typography>
              Learners will read your changes to “{title}” instead of the lesson
              they read now.
            </Typography>
            <ImpactNotes notes={describeLessonDraftChanges(editor)} />
          </>
        ) : (
          <>
            <Typography>Make “{title}” available to learners?</Typography>
            <ImpactNotes
              notes={[
                `Learners who haven't taken it will be offered it before they practice ${subject}.`,
                "You can archive it again at any time.",
              ]}
            />
          </>
        )}
      </BulkCommandDialog>
    );
  }

  if (kind === "archive") {
    return (
      <BulkCommandDialog
        {...shared}
        title="Archive this lesson?"
        confirmLabel="Archive"
        pendingLabel="Archiving…"
        destructive
      >
        <Typography>Archive “{title}”?</Typography>
        <ImpactNotes
          notes={[
            wasLive
              ? `Learners who haven't taken it can't start ${subject} until it is published again.`
              : "It was never live, so learners see no change.",
            ...(wasLive
              ? [
                  "Learners who already took it keep that, but can't read it again until it is published again.",
                ]
              : []),
            "Learners' progress is kept.",
            ...(hasDraft ? ["Its unpublished changes are discarded."] : []),
            "You can restore it later; it comes back as pending and must be published again.",
          ]}
        />
        <TextField
          label="Reason (optional)"
          size="small"
          fullWidth
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          slotProps={{
            htmlInput: { maxLength: CONJUGATION_LESSON_ARCHIVE_REASON_MAX },
            ...readableFieldSlots,
          }}
          sx={{ mt: 2 }}
        />
      </BulkCommandDialog>
    );
  }

  if (kind === "restore") {
    return (
      <BulkCommandDialog
        {...shared}
        title="Restore this lesson?"
        confirmLabel="Restore"
        pendingLabel="Restoring…"
      >
        <Typography>Restore “{title}”?</Typography>
        <ImpactNotes
          notes={[
            "It comes back as pending, so learners won't see it until it is published again.",
          ]}
        />
      </BulkCommandDialog>
    );
  }

  return (
    <BulkCommandDialog
      {...shared}
      title="Discard unpublished changes?"
      confirmLabel="Discard changes"
      pendingLabel="Discarding…"
      destructive
    >
      <Typography>Throw away the unpublished changes to “{title}”?</Typography>
      <ImpactNotes
        notes={[
          "What learners read now is not affected.",
          "The discarded changes can't be recovered.",
        ]}
      />
    </BulkCommandDialog>
  );
}
