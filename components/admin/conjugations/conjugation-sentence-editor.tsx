"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  archiveConjugationSentenceAction,
  deleteConjugationSentenceAction,
  publishConjugationSentenceAction,
  restoreConjugationSentenceAction,
  saveConjugationSentenceAction,
} from "@/app/(admin)/admin/conjugations/[learningItemId]/sentences/actions";
import type { ActionResult } from "@/app/(admin)/admin/conjugations/[learningItemId]/sentences/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CONJUGATION_SENTENCE_KINDS,
  CONJUGATION_SENTENCE_LIMITS,
  SENTENCE_BLANK,
} from "@/domains/curriculum/conjugation";
import type {
  ConjugationSentenceEditorModel,
  ConjugationSentenceEditorSentence,
  ConjugationSentenceKind,
} from "@/domains/curriculum/conjugation";

const KIND_COPY: Record<
  ConjugationSentenceKind,
  { title: string; stage: string; blurb: string }
> = {
  simple: {
    title: "Simple sentences",
    stage: "Stage 2",
    blurb:
      "Short, clear sentences. The learner sees the translation while they fill in the blank.",
  },
  complex: {
    title: "Complex sentences",
    stage: "Stage 3",
    blurb:
      "Longer sentences. The learner can reveal the translation if they need it.",
  },
};

const STATUS_LABELS: Record<
  ConjugationSentenceEditorSentence["status"],
  string
> = {
  pending: "Pending approval",
  published: "Published",
  archived: "Archived",
};

/** What the form holds while a sentence is being written or changed. */
type FormState = {
  /** `null` when writing a new sentence. */
  sentenceId: string | null;
  version: number | null;
  subjectCode: string;
  kind: ConjugationSentenceKind;
  text: string;
  translation: string;
  answer: string;
  variationsText: string;
  availableFromLevel: string;
};

function emptyForm(
  subjectCode: string,
  kind: ConjugationSentenceKind,
  level: number,
): FormState {
  return {
    sentenceId: null,
    version: null,
    subjectCode,
    kind,
    text: "",
    translation: "",
    answer: "",
    variationsText: "",
    availableFromLevel: String(level),
  };
}

function formOf(sentence: ConjugationSentenceEditorSentence): FormState {
  return {
    sentenceId: sentence.id,
    version: sentence.version,
    subjectCode: sentence.subjectCode,
    kind: sentence.kind,
    text: sentence.text,
    translation: sentence.translation,
    answer: sentence.answer,
    variationsText: sentence.acceptedVariations.join("\n"),
    availableFromLevel: String(sentence.availableFromLevel),
  };
}

/**
 * One verb's practice sentences for one tense (spec 28 §16): the sentences the
 * Stage 2 and Stage 3 exercises are built from, written per subject, approved by
 * an Admin, and counted — a stage opens for learners once every subject has a
 * published sentence of its kind.
 *
 * Every command goes through a Server Action that re-checks the role; the
 * buttons shown here only reflect what the server will allow (`canPublish`), and
 * the page refreshes after each command so the version every next command sends
 * is the current one.
 */
export function ConjugationSentenceEditor({
  model,
  canPublish,
}: {
  model: ConjugationSentenceEditorModel;
  canPublish: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(
    null,
  );

  const target = {
    learningItemId: model.verb.learningItemId,
    tenseCode: model.tense.code,
  };

  function run(
    task: () => Promise<ActionResult<unknown>>,
    onDone?: () => void,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await task();
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      onDone?.();
      router.refresh();
    });
  }

  function save() {
    if (!form) return;
    const level = Number(form.availableFromLevel);
    run(
      () =>
        saveConjugationSentenceAction({
          ...target,
          sentenceId: form.sentenceId,
          expectedVersion: form.version,
          idempotencyKey: crypto.randomUUID(),
          content: {
            subjectCode: form.subjectCode,
            kind: form.kind,
            text: form.text,
            translation: form.translation,
            answer: form.answer,
            acceptedVariations: form.variationsText
              .split("\n")
              .map((line) => line.trim())
              .filter((line) => line !== ""),
            availableFromLevel: Number.isInteger(level) ? level : 0,
          },
        }),
      () => setForm(null),
    );
  }

  function command(
    action: (input: {
      learningItemId: string;
      tenseCode: string;
      sentenceId: string;
      expectedVersion: number;
      idempotencyKey: string;
    }) => Promise<ActionResult<unknown>>,
    sentence: ConjugationSentenceEditorSentence,
  ) {
    run(
      () =>
        action({
          ...target,
          sentenceId: sentence.id,
          expectedVersion: sentence.version,
          idempotencyKey: crypto.randomUUID(),
        }),
      () => setConfirmingDeleteId(null),
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-foreground">
        Write one sentence per subject for each kind of exercise, with{" "}
        <code className="rounded bg-muted px-1">{SENTENCE_BLANK}</code> where
        the conjugated verb goes. A stage opens for learners once every subject
        has a <strong>published</strong> sentence of its kind. Learners are
        given a sentence only once they reach the level it is available from,
        and when several fit they get a different one each time.
      </p>

      {model.tenses.length > 1 ? (
        <nav aria-label="Tense" className="flex flex-wrap gap-2 text-sm">
          {model.tenses.map((tense) => (
            <a
              key={tense.code}
              href={`?tense=${tense.code}`}
              aria-current={
                tense.code === model.tense.code ? "page" : undefined
              }
              className="rounded-md border border-border px-3 py-1 text-foreground aria-[current=page]:bg-muted"
            >
              {tense.label}
            </a>
          ))}
        </nav>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-state-error">
          {error}
        </p>
      ) : null}

      {CONJUGATION_SENTENCE_KINDS.map((kind) => {
        const copy = KIND_COPY[kind];
        const coverage = model.coverage.find((entry) => entry.kind === kind);
        const missingLabels = (coverage?.missingSubjectCodes ?? []).map(
          (code) =>
            model.subjects.find((subject) => subject.code === code)?.label ??
            code,
        );
        return (
          <section
            key={kind}
            aria-labelledby={`sentences-${kind}-heading`}
            className="flex flex-col gap-4"
          >
            <div>
              <h2
                id={`sentences-${kind}-heading`}
                className="font-heading text-lg font-semibold text-foreground"
              >
                {copy.title} · {copy.stage}
              </h2>
              <p className="mt-1 text-sm text-foreground">{copy.blurb}</p>
              <p
                className="mt-1 text-sm font-medium text-foreground"
                data-complete={coverage?.isComplete ? "true" : "false"}
              >
                {coverage?.isComplete
                  ? `Ready: every subject has a published sentence, so learners can practice ${copy.stage}.`
                  : `Not ready: still needs a published sentence for ${missingLabels.join(", ")}. Until then, learners' items wait at the stage before.`}
              </p>
            </div>

            <ul className="flex flex-col gap-4">
              {model.subjects.map((subject) => {
                const sentences = model.sentences.filter(
                  (sentence) =>
                    sentence.kind === kind &&
                    sentence.subjectCode === subject.code,
                );
                const isFormHere =
                  form !== null &&
                  form.kind === kind &&
                  form.subjectCode === subject.code;
                return (
                  <li
                    key={subject.code}
                    className="rounded-xl border border-border bg-card p-4"
                  >
                    <h3 className="text-sm font-semibold text-foreground">
                      {subject.label}
                    </h3>

                    {sentences.length === 0 ? (
                      <p className="mt-2 text-sm text-foreground">
                        No sentences yet.
                      </p>
                    ) : (
                      <ul className="mt-2 flex flex-col gap-3">
                        {sentences.map((sentence) => (
                          <li
                            key={sentence.id}
                            data-status={sentence.status}
                            className="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0"
                          >
                            <p className="text-base text-foreground">
                              {sentence.text}
                            </p>
                            <p className="text-sm text-foreground">
                              {sentence.translation}
                            </p>
                            <p className="text-sm text-foreground">
                              Answer: <strong>{sentence.answer}</strong>
                              {sentence.acceptedVariations.length > 0
                                ? ` (also accepted: ${sentence.acceptedVariations.join(", ")})`
                                : ""}
                              {" · "}Available from level{" "}
                              {sentence.availableFromLevel}
                              {" · "}
                              <span className="font-medium">
                                {STATUS_LABELS[sentence.status]}
                              </span>
                            </p>
                            <SentenceActions
                              sentence={sentence}
                              canPublish={canPublish}
                              isPending={isPending}
                              isConfirmingDelete={
                                confirmingDeleteId === sentence.id
                              }
                              onEdit={() => setForm(formOf(sentence))}
                              onPublish={() =>
                                command(
                                  publishConjugationSentenceAction,
                                  sentence,
                                )
                              }
                              onArchive={() =>
                                command(
                                  archiveConjugationSentenceAction,
                                  sentence,
                                )
                              }
                              onRestore={() =>
                                command(
                                  restoreConjugationSentenceAction,
                                  sentence,
                                )
                              }
                              onAskDelete={() =>
                                setConfirmingDeleteId(sentence.id)
                              }
                              onCancelDelete={() => setConfirmingDeleteId(null)}
                              onDelete={() =>
                                command(
                                  deleteConjugationSentenceAction,
                                  sentence,
                                )
                              }
                            />
                          </li>
                        ))}
                      </ul>
                    )}

                    {isFormHere && form ? (
                      <SentenceForm
                        form={form}
                        subjectLabel={subject.label}
                        isPending={isPending}
                        onChange={setForm}
                        onSave={save}
                        onCancel={() => setForm(null)}
                      />
                    ) : (
                      <div className="mt-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isPending}
                          onClick={() =>
                            setForm(
                              emptyForm(
                                subject.code,
                                kind,
                                model.verb.levelNumber,
                              ),
                            )
                          }
                        >
                          Add a{" "}
                          {copy.title.toLowerCase().replace(" sentences", "")}{" "}
                          sentence for {subject.label}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function SentenceActions({
  sentence,
  canPublish,
  isPending,
  isConfirmingDelete,
  onEdit,
  onPublish,
  onArchive,
  onRestore,
  onAskDelete,
  onCancelDelete,
  onDelete,
}: {
  sentence: ConjugationSentenceEditorSentence;
  canPublish: boolean;
  isPending: boolean;
  isConfirmingDelete: boolean;
  onEdit: () => void;
  onPublish: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
}) {
  const subject = `sentence “${sentence.text}”`;

  if (isConfirmingDelete) {
    return (
      <div className="flex flex-wrap items-center gap-2" role="group">
        <span className="text-sm text-foreground">
          Delete this sentence for good?
        </span>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={isPending}
          onClick={onDelete}
          aria-label={`Confirm deleting ${subject}`}
        >
          Delete
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCancelDelete}
        >
          Keep it
        </Button>
      </div>
    );
  }

  const { status } = sentence;
  // A published sentence is changed only by someone who may publish; the
  // server enforces it, and the button is simply not offered otherwise.
  const canEdit =
    status === "pending" || (status === "published" && canPublish);
  const canDelete =
    status === "pending" || (status === "archived" && canPublish);

  return (
    <div className="flex flex-wrap gap-2">
      {canEdit ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={onEdit}
          aria-label={`Edit ${subject}`}
        >
          Edit
        </Button>
      ) : null}
      {canPublish && status === "pending" ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isPending}
          onClick={onPublish}
          aria-label={`Publish ${subject}`}
        >
          Publish
        </Button>
      ) : null}
      {canPublish && status !== "archived" ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={onArchive}
          aria-label={`Archive ${subject}`}
        >
          Archive
        </Button>
      ) : null}
      {canPublish && status === "archived" ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={onRestore}
          aria-label={`Restore ${subject}`}
        >
          Restore
        </Button>
      ) : null}
      {canDelete ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={onAskDelete}
          aria-label={`Delete ${subject}`}
        >
          Delete
        </Button>
      ) : null}
    </div>
  );
}

function SentenceForm({
  form,
  subjectLabel,
  isPending,
  onChange,
  onSave,
  onCancel,
}: {
  form: FormState;
  subjectLabel: string;
  isPending: boolean;
  onChange: (next: FormState) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const field = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    onChange({ ...form, [key]: value });
  const idPrefix = `sentence-form-${form.kind}-${form.subjectCode}`;

  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-lg border border-dashed border-border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
      aria-label={`${form.sentenceId ? "Edit" : "New"} sentence for ${subjectLabel}`}
    >
      <label className="text-sm" htmlFor={`${idPrefix}-text`}>
        <span className="font-medium text-foreground">
          Sentence, with {SENTENCE_BLANK} where the verb goes
        </span>
        <Input
          id={`${idPrefix}-text`}
          className="mt-1"
          value={form.text}
          maxLength={CONJUGATION_SENTENCE_LIMITS.text * 2}
          placeholder={`Ella ${SENTENCE_BLANK} en la biblioteca.`}
          onChange={(event) => field("text", event.target.value)}
        />
      </label>
      <label className="text-sm" htmlFor={`${idPrefix}-translation`}>
        <span className="font-medium text-foreground">Translation</span>
        <Input
          id={`${idPrefix}-translation`}
          className="mt-1"
          value={form.translation}
          maxLength={CONJUGATION_SENTENCE_LIMITS.translation * 2}
          onChange={(event) => field("translation", event.target.value)}
        />
      </label>
      <label className="text-sm" htmlFor={`${idPrefix}-answer`}>
        <span className="font-medium text-foreground">
          Answer (what fills the blank)
        </span>
        <Input
          id={`${idPrefix}-answer`}
          className="mt-1 max-w-xs"
          value={form.answer}
          maxLength={CONJUGATION_SENTENCE_LIMITS.answer * 2}
          onChange={(event) => field("answer", event.target.value)}
        />
      </label>
      <label className="text-sm" htmlFor={`${idPrefix}-variations`}>
        <span className="font-medium text-foreground">
          Other accepted answers, one per line (optional)
        </span>
        <Textarea
          id={`${idPrefix}-variations`}
          className="mt-1 max-w-xs"
          rows={2}
          value={form.variationsText}
          onChange={(event) => field("variationsText", event.target.value)}
        />
      </label>
      <label className="text-sm" htmlFor={`${idPrefix}-level`}>
        <span className="font-medium text-foreground">
          Available from level
        </span>
        <Input
          id={`${idPrefix}-level`}
          className="mt-1 w-28"
          type="number"
          min={1}
          max={CONJUGATION_SENTENCE_LIMITS.level}
          value={form.availableFromLevel}
          onChange={(event) => field("availableFromLevel", event.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={isPending}
        >
          Save sentence
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
