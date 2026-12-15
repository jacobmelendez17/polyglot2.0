"use client";

import { useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";

import type { AdminConjugationLessonEditor } from "@/domains/admin";

import { isDenial } from "../admin-api-error";
import { destructiveOutlineSx } from "../conjugations/readable-text";
import {
  LessonCommandDialog,
  type LessonDialogKind,
} from "./lesson-command-dialogs";
import {
  buildLessonSaveRequest,
  checkLessonValues,
  hasUnsavedLessonChanges,
  readLessonValues,
  type LessonFormValues,
} from "./lesson-edit-model";
import { LessonFieldsEditor } from "./lesson-fields-editor";
import { LessonStatusPanel } from "./lesson-status-panel";
import { LESSON_NOTICES, type LessonCommands } from "./use-lesson-commands";

/**
 * One lesson for one tense, as it is edited (spec 28 Unit 4): what stands, the
 * text, and the commands that follow from where it stands. The lesson twin of
 * `conjugations/conjugation-editor.tsx`, under the same rules.
 *
 * It is **remounted** by its screen whenever the record's version changes, so the
 * values here always start from what the server now holds — a save, a publish or
 * a reload never leaves the form showing text the server has since changed. What
 * was said about the last command lives above it (`commands`), so it survives
 * that.
 *
 * What may be done follows from the server's own answer about who is asking
 * (`canEdit`, `canPublish`) and from where the lesson stands; the endpoints
 * refuse everything else regardless, so none of this is what protects the data.
 *
 * Only one thing at a time is in flight, and the commands that change what
 * learners read or throw work away are offered only when nothing typed is
 * unsaved — they act on what is *saved*, and offering them beside unsaved text
 * would invite acting on something other than what is on screen.
 */
export function LessonEditor({
  editor,
  canEdit,
  canPublish,
  commands,
  onReload,
}: {
  editor: AdminConjugationLessonEditor;
  canEdit: boolean;
  canPublish: boolean;
  commands: LessonCommands;
  /** Fetches what the server holds now. A changed version remounts this editor. */
  onReload: () => void;
}) {
  const [values, setValues] = useState<LessonFormValues>(() =>
    readLessonValues(editor),
  );
  const [attempted, setAttempted] = useState(false);
  const [dialog, setDialog] = useState<LessonDialogKind | null>(null);

  const dirty = hasUnsavedLessonChanges(values, editor);
  const issues = checkLessonValues(values, editor);
  const { record } = editor;
  const busy = commands.pending;
  const archived = record?.status === "archived";

  function open(kind: LessonDialogKind) {
    commands.clearFailure();
    setDialog(kind);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canEdit || busy) return;
    setAttempted(true);
    if (issues.all.length > 0) return;
    await commands.save(editor, buildLessonSaveRequest(values, editor));
  }

  const showFailure = commands.failure && !dialog;
  const stale = commands.failure?.kind === "conflict";

  return (
    <Box sx={{ maxWidth: 820 }}>
      <LessonStatusPanel editor={editor} />

      <Box role="status" aria-live="polite">
        {commands.notice && !dirty ? (
          <Alert severity="success" sx={{ mb: 2 }}>
            {LESSON_NOTICES[commands.notice]}
          </Alert>
        ) : null}
      </Box>

      {archived ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          This lesson is archived, so it can&apos;t be edited.
          {canPublish ? " Restore it to edit it again." : null}
        </Alert>
      ) : !canEdit ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          You can view this lesson but not change it.
        </Alert>
      ) : null}

      <Box component="form" noValidate aria-label="Lesson" onSubmit={save}>
        <LessonFieldsEditor
          editor={editor}
          values={values}
          issues={issues}
          readOnly={!canEdit || archived}
          onChange={setValues}
        />

        {attempted && issues.all.length > 0 ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            <Typography variant="body2" sx={{ fontWeight: 500 }}>
              Fix these before saving:
            </Typography>
            <Box component="ul" sx={{ m: 0, pl: 2.5, listStyle: "disc" }}>
              {issues.all.map((message) => (
                <Typography component="li" variant="body2" key={message}>
                  {message}
                </Typography>
              ))}
            </Box>
          </Alert>
        ) : null}

        {showFailure ? (
          <Alert
            severity={isDenial(commands.failure) ? "warning" : "error"}
            sx={{ mt: 2 }}
            action={
              stale ? (
                <Button color="inherit" size="small" onClick={onReload}>
                  Reload latest
                </Button>
              ) : undefined
            }
          >
            {commands.failure?.message}
            {stale ? " Reloading replaces what you typed." : null}
          </Alert>
        ) : null}

        {canEdit && !archived ? (
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 1.5,
              mt: 3,
            }}
          >
            <Button type="submit" variant="contained" disabled={!dirty || busy}>
              Save
            </Button>
            <Button
              type="button"
              color="inherit"
              disabled={!dirty || busy}
              onClick={() => {
                setValues(readLessonValues(editor));
                setAttempted(false);
              }}
            >
              Revert edits
            </Button>
            <Box role="status" aria-live="polite">
              {dirty ? (
                <Typography variant="body2">
                  You have unsaved changes.
                </Typography>
              ) : null}
            </Box>
          </Box>
        ) : null}
      </Box>

      {record ? (
        <Box
          component="section"
          aria-label="Publishing"
          sx={{
            mt: 4,
            pt: 2,
            borderTop: "1px solid var(--border-default)",
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
          }}
        >
          <Typography variant="subtitle2" component="h2">
            Publishing
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {canPublish &&
            (record.status === "pending" ||
              (record.status === "published" && record.hasDraft)) ? (
              <Button
                variant="contained"
                disabled={!editor.readiness.ready || dirty || busy}
                onClick={() => open("publish")}
              >
                {record.hasDraft ? "Publish changes" : "Publish"}
              </Button>
            ) : null}
            {canEdit && record.hasDraft ? (
              <Button
                variant="outlined"
                color="inherit"
                disabled={dirty || busy}
                onClick={() => open("discard")}
              >
                Discard unpublished changes
              </Button>
            ) : null}
            {canPublish && archived ? (
              <Button
                variant="outlined"
                disabled={busy}
                onClick={() => open("restore")}
              >
                Restore
              </Button>
            ) : null}
            {canPublish &&
            (record.status === "pending" || record.status === "published") ? (
              <Button
                variant="outlined"
                color="inherit"
                sx={destructiveOutlineSx}
                disabled={dirty || busy}
                onClick={() => open("archive")}
              >
                Archive
              </Button>
            ) : null}
          </Box>
          {!canPublish ? (
            <Typography variant="body2">
              Only an Admin can publish, archive or restore a lesson.
            </Typography>
          ) : dirty ? (
            <Typography variant="body2">
              Save or revert your edits to publish or archive.
            </Typography>
          ) : null}
        </Box>
      ) : null}

      {dialog ? (
        <LessonCommandDialog
          kind={dialog}
          editor={editor}
          commands={commands}
          onClose={() => {
            commands.clearFailure();
            setDialog(null);
          }}
          onReload={() => {
            setDialog(null);
            onReload();
          }}
        />
      ) : null}
    </Box>
  );
}
