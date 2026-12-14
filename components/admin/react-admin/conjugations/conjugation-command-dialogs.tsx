"use client";

import { useState } from "react";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";

import { CONJUGATION_ARCHIVE_REASON_MAX } from "@/domains/admin";
import type { AdminConjugationEditor } from "@/domains/admin";

import {
  BulkCommandDialog,
  ImpactNotes,
} from "../curriculum/bulk-command-dialog";
import { describeDraftChanges } from "./conjugation-edit-model";
import { readableFieldSlots } from "./readable-text";
import type { ConjugationCommands } from "./use-conjugation-commands";

export type ConjugationDialogKind =
  "publish" | "archive" | "restore" | "discard";

/**
 * The confirmation around one of the four commands that change what learners
 * can see or throw work away (spec 28 Unit 2): what it will do, said before
 * anything is sent, and the failure handling every Admin command dialog shares
 * (`BulkCommandDialog`): a refusal appears **in the dialog**, a stale one offers
 * only a reload — never a blind retry on an old version — and a lost permission
 * offers only "Close".
 *
 * Save is not here: it is the form's own button, and it changes nothing a learner
 * sees.
 */
export function ConjugationCommandDialog({
  kind,
  editor,
  commands,
  onClose,
  onReload,
}: {
  kind: ConjugationDialogKind;
  editor: AdminConjugationEditor;
  commands: ConjugationCommands;
  onClose: () => void;
  onReload: () => void;
}) {
  const [reason, setReason] = useState("");
  const term = editor.verb.term;
  const tense = editor.tense.label.toLowerCase();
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
    titleId: `conjugation-${kind}-title`,
    pending: commands.pending,
    failure: commands.failure,
    onConfirm: () => void confirm(),
    onClose,
    onReload,
    reloadLabel: "Reload this page",
  } as const;

  if (kind === "publish") {
    const changes = describeDraftChanges(editor);
    return (
      <BulkCommandDialog
        {...shared}
        title={
          hasDraft ? "Publish these changes?" : "Publish this conjugation?"
        }
        confirmLabel="Publish"
        pendingLabel="Publishing…"
      >
        {hasDraft ? (
          <>
            <Typography>
              Learners will see your changes to “{term}” ({tense}) instead of
              the forms they see now.
            </Typography>
            <ImpactNotes notes={changes} />
          </>
        ) : (
          <>
            <Typography>
              Make “{term}” ({tense}) available to learners?
            </Typography>
            <ImpactNotes notes={["You can archive it again at any time."]} />
          </>
        )}
      </BulkCommandDialog>
    );
  }

  if (kind === "archive") {
    return (
      <BulkCommandDialog
        {...shared}
        title="Archive this conjugation?"
        confirmLabel="Archive"
        pendingLabel="Archiving…"
        destructive
      >
        <Typography>
          Archive “{term}” ({tense})?
        </Typography>
        <ImpactNotes
          notes={[
            wasLive
              ? "Learners can no longer practice it."
              : "It was never live, so learners see no change.",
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
            htmlInput: { maxLength: CONJUGATION_ARCHIVE_REASON_MAX },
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
        title="Restore this conjugation?"
        confirmLabel="Restore"
        pendingLabel="Restoring…"
      >
        <Typography>
          Restore “{term}” ({tense})?
        </Typography>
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
      <Typography>
        Throw away the unpublished changes to “{term}” ({tense})?
      </Typography>
      <ImpactNotes
        notes={[
          "What learners see now is not affected.",
          "The discarded changes can't be recovered.",
        ]}
      />
    </BulkCommandDialog>
  );
}
