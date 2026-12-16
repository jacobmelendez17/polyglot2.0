"use client";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";

import { AccentHelpers } from "@/components/shared/accent-helpers";
import { AnswerInput } from "@/components/shared/answer-input";
import { Button } from "@/components/ui/button";
import type {
  ConjugationExerciseCellView,
  ConjugationExerciseView,
} from "@/domains/practice/conjugation";

import type { SubmittedAnswerInput } from "./conjugation-exercise-controls";
import { ConjugationExerciseHeader } from "./conjugation-exercise-header";
import { ConjugationExerciseResult } from "./conjugation-exercise-result";

type ConjugationChartExerciseProps = {
  exercise: ConjugationExerciseView;
  stepNumber: number;
  stepCount: number;
  isLastStep: boolean;
  characterHelpers: readonly string[];
  isSubmitting: boolean;
  onCheck: (answers: SubmittedAnswerInput[]) => void;
  onContinue: () => void;
  onExit: () => void;
};

/**
 * The Stage 1 exercise (spec 28 §9, §10): the whole chart at once, one input
 * per subject. Enter moves down the rows and, on the last, to the Check button
 * — it never submits by itself, so a half-filled chart is never checked by
 * accident. Checking grades every row exactly on the server: right rows lock,
 * wrong rows show what was expected and come back empty to be typed again,
 * until every row has been typed right. Only the first try of each row counts
 * towards the result.
 */
export function ConjugationChartExercise({
  exercise,
  stepNumber,
  stepCount,
  isLastStep,
  characterHelpers,
  isSubmitting,
  onCheck,
  onContinue,
  onExit,
}: ConjugationChartExerciseProps) {
  const pending = exercise.cells.filter((cell) => cell.status === "pending");
  // A new round — the first, or one after a check that left misses — remounts
  // its inputs empty, so there is nothing to reset imperatively.
  const roundKey = pending
    .map((cell) => `${cell.subjectCode}:${cell.tryNumber}`)
    .join("|");

  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col px-4 py-6">
      <ConjugationExerciseHeader
        exercise={exercise}
        stepNumber={stepNumber}
        stepCount={stepCount}
        onExit={onExit}
      />

      <div className="flex flex-1 flex-col items-center gap-6 py-8">
        {exercise.isFinished && exercise.outcome ? (
          <>
            <ul
              aria-label="Your chart"
              className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2"
            >
              {exercise.cells.map((cell) => (
                <DoneCell key={cell.subjectCode} cell={cell} />
              ))}
            </ul>
            <ConjugationExerciseResult outcome={exercise.outcome} />
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={onContinue}
            >
              {isLastStep ? "See summary" : "Next exercise"}
            </Button>
          </>
        ) : (
          <ChartRound
            key={roundKey}
            exercise={exercise}
            characterHelpers={characterHelpers}
            isSubmitting={isSubmitting}
            onCheck={onCheck}
          />
        )}
      </div>
    </div>
  );
}

function DoneCell({ cell }: { cell: ConjugationExerciseCellView }) {
  return (
    <li
      data-subject={cell.subjectCode}
      data-status="done"
      className="flex items-center justify-between gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
    >
      <span className="text-sm text-foreground">{cell.subjectLabel}</span>
      <span className="flex items-center gap-2 font-heading text-xl font-semibold text-foreground">
        <Check className="h-4 w-4 text-state-success" aria-hidden="true" />
        <span className="sr-only">Correct: </span>
        {cell.doneAnswer}
      </span>
    </li>
  );
}

function ChartRound({
  exercise,
  characterHelpers,
  isSubmitting,
  onCheck,
}: {
  exercise: ConjugationExerciseView;
  characterHelpers: readonly string[];
  isSubmitting: boolean;
  onCheck: (answers: SubmittedAnswerInput[]) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const checkButton = useRef<HTMLButtonElement>(null);
  const activeSubject = useRef<string | null>(null);
  const submittedRef = useRef(false);

  const pending = exercise.cells.filter((cell) => cell.status === "pending");
  const hasAnswer = pending.some(
    (cell) => (values[cell.subjectCode] ?? "").trim() !== "",
  );

  // Start on the first row that needs an answer.
  useEffect(() => {
    inputs.current.values().next().value?.focus();
  }, []);

  function insertCharacter(character: string) {
    const subject = activeSubject.current;
    const input = subject ? inputs.current.get(subject) : undefined;
    if (!subject || !input) return;
    const current = values[subject] ?? "";
    const start = input.selectionStart ?? current.length;
    const end = input.selectionEnd ?? current.length;
    setValues((all) => ({
      ...all,
      [subject]: current.slice(0, start) + character + current.slice(end),
    }));
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(
        start + character.length,
        start + character.length,
      );
    });
  }

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
    index: number,
  ) {
    if (event.key !== "Enter") return;
    // Enter walks down the rows; only the button checks.
    event.preventDefault();
    const next = pending[index + 1];
    if (next) inputs.current.get(next.subjectCode)?.focus();
    else checkButton.current?.focus();
  }

  function handleCheck() {
    // Held in a ref in the same breath as the click, so a fast double click
    // cannot send the round twice before the screen has caught up.
    if (submittedRef.current || !hasAnswer) return;
    submittedRef.current = true;
    onCheck(
      pending.map((cell) => ({
        subjectCode: cell.subjectCode,
        tryNumber: cell.tryNumber,
        answer: values[cell.subjectCode] ?? "",
      })),
    );
  }

  // A failed or finished check hands control back; allow the next one.
  useEffect(() => {
    if (!isSubmitting) submittedRef.current = false;
  }, [isSubmitting]);

  return (
    <>
      <p className="text-center text-sm text-foreground">
        Type each form. Accents count. Leave a row empty if you don&apos;t know
        it — you&apos;ll see the answer.
      </p>

      <ul
        aria-label="Conjugation chart"
        className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2"
      >
        {exercise.cells.map((cell) => {
          if (cell.status === "done") {
            return <DoneCell key={cell.subjectCode} cell={cell} />;
          }
          const index = pending.findIndex(
            (candidate) => candidate.subjectCode === cell.subjectCode,
          );
          const inputId = `chart-${cell.subjectCode}`;
          const missId = `${inputId}-miss`;
          return (
            <li
              key={cell.subjectCode}
              data-subject={cell.subjectCode}
              data-status="pending"
              className="flex flex-col gap-1 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
            >
              <label htmlFor={inputId} className="text-sm text-foreground">
                {cell.subjectLabel}
              </label>
              {cell.lastMiss ? (
                <p
                  id={missId}
                  role="status"
                  className="flex items-start gap-1 text-sm text-foreground"
                >
                  <X
                    className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                  <span>
                    {cell.lastMiss.entered === ""
                      ? "You left this empty."
                      : `You entered “${cell.lastMiss.entered}”.`}{" "}
                    Expected{" "}
                    <span className="font-semibold">
                      “{cell.lastMiss.expected}”
                    </span>
                    . Type it again.
                  </span>
                </p>
              ) : null}
              <AnswerInput
                id={inputId}
                ref={(node) => {
                  if (node) inputs.current.set(cell.subjectCode, node);
                  else inputs.current.delete(cell.subjectCode);
                }}
                value={values[cell.subjectCode] ?? ""}
                onChange={(event) =>
                  setValues((all) => ({
                    ...all,
                    [cell.subjectCode]: event.target.value,
                  }))
                }
                onFocus={() => {
                  activeSubject.current = cell.subjectCode;
                }}
                onKeyDown={(event) => handleKeyDown(event, index)}
                readOnly={isSubmitting}
                state={cell.lastMiss ? "incorrect" : "default"}
                aria-describedby={cell.lastMiss ? missId : undefined}
                className="max-w-none text-xl"
              />
            </li>
          );
        })}
      </ul>

      <AccentHelpers characters={characterHelpers} onInsert={insertCharacter} />

      <Button
        ref={checkButton}
        type="button"
        variant="secondary"
        size="lg"
        disabled={!hasAnswer || isSubmitting}
        onClick={handleCheck}
      >
        Check answers
      </Button>
    </>
  );
}
