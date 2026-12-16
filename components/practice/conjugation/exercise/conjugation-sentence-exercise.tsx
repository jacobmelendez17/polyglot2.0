"use client";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";

import { AccentHelpers } from "@/components/shared/accent-helpers";
import { AnswerInput } from "@/components/shared/answer-input";
import { Button } from "@/components/ui/button";
import type {
  ConjugationAnswerResult,
  ConjugationExerciseCellView,
  ConjugationExerciseSubmitResult,
  ConjugationExerciseView,
} from "@/domains/practice/conjugation";

import type { SubmittedAnswerInput } from "./conjugation-exercise-controls";
import { ConjugationExerciseHeader } from "./conjugation-exercise-header";
import { ConjugationExerciseResult } from "./conjugation-exercise-result";

type ConjugationSentenceExerciseProps = {
  exercise: ConjugationExerciseView;
  stepNumber: number;
  stepCount: number;
  isLastStep: boolean;
  characterHelpers: readonly string[];
  isSubmitting: boolean;
  /** Grades one answer; resolves to the result, or `null` when it failed (the host shows the error). */
  onAnswer: (
    answer: SubmittedAnswerInput,
  ) => Promise<ConjugationExerciseSubmitResult | null>;
  /** Adopts the exercise as the server now has it — called once the learner has seen the feedback. */
  onCommit: (exercise: ConjugationExerciseView) => void;
  onContinue: () => void;
  onExit: () => void;
};

/**
 * The Stage 2 and 3 exercise (spec 28 §9): six sentences, one at a time, each
 * with one blank for the conjugated form and the verb's infinitive in brackets.
 * A simple sentence shows its translation; a complex one keeps it behind a free
 * "Show translation" button. Graded exactly on the server, like the chart.
 *
 * A wrong sentence comes back later in the same exercise until it is typed
 * right; only the first try counts towards the result. As in the lesson quiz,
 * the screen stays on the sentence just answered until the learner has seen the
 * feedback, so the next sentence never replaces it underfoot.
 */
export function ConjugationSentenceExercise({
  exercise,
  stepNumber,
  stepCount,
  isLastStep,
  characterHelpers,
  isSubmitting,
  onAnswer,
  onCommit,
  onContinue,
  onExit,
}: ConjugationSentenceExerciseProps) {
  const [held, setHeld] = useState<ConjugationExerciseSubmitResult | null>(
    null,
  );
  const subjectCode = exercise.queue[0];
  const cell = exercise.cells.find(
    (candidate) => candidate.subjectCode === subjectCode,
  );

  if (exercise.isFinished && !held && exercise.outcome) {
    return (
      <div className="mx-auto flex min-h-svh max-w-2xl flex-col px-4 py-6">
        <ConjugationExerciseHeader
          exercise={exercise}
          stepNumber={stepNumber}
          stepCount={stepCount}
          onExit={onExit}
        />
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-8">
          <ConjugationExerciseResult outcome={exercise.outcome} />
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={onContinue}
          >
            {isLastStep ? "See summary" : "Next exercise"}
          </Button>
        </div>
      </div>
    );
  }

  if (!cell?.sentence) return null;

  const result =
    held?.results.find(
      (candidate) => candidate.subjectCode === cell.subjectCode,
    ) ?? null;

  function handleAdvance() {
    if (!held) return;
    onCommit(held.exercise);
    setHeld(null);
  }

  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col px-4 py-6">
      <ConjugationExerciseHeader
        exercise={exercise}
        stepNumber={stepNumber}
        stepCount={stepCount}
        onExit={onExit}
      />
      <p className="mt-3 text-center text-sm text-foreground">
        {(held?.exercise ?? exercise).doneCount} / {exercise.requiredCount}{" "}
        sentences
      </p>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-8">
        <SentencePrompt
          // Remounts per sentence and per try, so the typed answer and the
          // translation toggle reset without an effect.
          key={`${cell.subjectCode}:${cell.tryNumber}`}
          cell={cell}
          isComplex={exercise.kind === "complex"}
          result={result}
          isSubmitting={isSubmitting}
          characterHelpers={characterHelpers}
          onSubmit={async (answer) => {
            const outcome = await onAnswer({
              subjectCode: cell.subjectCode,
              tryNumber: cell.tryNumber,
              answer,
            });
            if (outcome) setHeld(outcome);
          }}
          onAdvance={handleAdvance}
        />
      </div>

      {result ? (
        <div className="fixed inset-x-0 bottom-0 z-10 flex justify-center px-4 pb-6 sm:pb-10">
          <div className="animate-in fade-in slide-in-from-bottom-4 flex w-full max-w-2xl flex-col items-center gap-3 rounded-xl bg-background/95 p-3 duration-200">
            <Feedback result={result} />
            <Button type="button" variant="secondary" onClick={handleAdvance}>
              Continue
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SentencePrompt({
  cell,
  isComplex,
  result,
  isSubmitting,
  characterHelpers,
  onSubmit,
  onAdvance,
}: {
  cell: ConjugationExerciseCellView;
  isComplex: boolean;
  result: ConjugationAnswerResult | null;
  isSubmitting: boolean;
  characterHelpers: readonly string[];
  onSubmit: (answer: string) => Promise<void>;
  onAdvance: () => void;
}) {
  const sentence = cell.sentence!;
  const [answer, setAnswer] = useState("");
  const [showTranslation, setShowTranslation] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const sendingRef = useRef(false);
  const awaitingAdvance = result !== null;
  // A simple sentence always shows what it means; a complex one only when asked
  // — or once the learner has answered, when seeing it can only help.
  const translationVisible = !isComplex || showTranslation || awaitingAdvance;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function insertCharacter(character: string) {
    const input = inputRef.current;
    if (!input) {
      setAnswer((current) => current + character);
      return;
    }
    const start = input.selectionStart ?? answer.length;
    const end = input.selectionEnd ?? answer.length;
    setAnswer(answer.slice(0, start) + character + answer.slice(end));
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(
        start + character.length,
        start + character.length,
      );
    });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (awaitingAdvance) {
      onAdvance();
      return;
    }
    // An empty submission does nothing and shows no error.
    if (answer.trim().length === 0 || sendingRef.current) return;
    sendingRef.current = true;
    void onSubmit(answer).finally(() => {
      sendingRef.current = false;
    });
  }

  return (
    <div className="flex w-full flex-col items-center gap-4 text-center">
      <p className="text-sm text-foreground">{cell.subjectLabel}</p>

      <p className="text-2xl leading-loose text-foreground">
        {sentence.before}
        <AnswerInput
          ref={inputRef}
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          onKeyDown={handleKeyDown}
          readOnly={awaitingAdvance || isSubmitting}
          state={
            !result ? "default" : result.isCorrect ? "correct" : "incorrect"
          }
          aria-label={`Fill the blank for ${cell.subjectLabel}: ${sentence.before.trim()} blank ${sentence.after.trim()}`}
          className="mx-1 inline-block w-44 max-w-full text-xl"
        />
        <span className="whitespace-nowrap">({sentence.hint})</span>
        {sentence.after}
      </p>

      {translationVisible ? (
        <p className="text-base text-foreground">
          <span className="font-medium">Translation:</span>{" "}
          {sentence.translation}
        </p>
      ) : (
        <Button
          type="button"
          variant="outline"
          aria-expanded={false}
          onClick={() => setShowTranslation(true)}
        >
          Show translation
        </Button>
      )}

      <AccentHelpers characters={characterHelpers} onInsert={insertCharacter} />
    </div>
  );
}

function Feedback({ result }: { result: ConjugationAnswerResult }) {
  if (result.isCorrect) {
    return (
      <div
        className="flex items-center gap-2 text-foreground"
        role="status"
        data-feedback="correct"
      >
        <Check className="h-5 w-5 text-state-success" aria-hidden="true" />
        <span className="text-base font-medium">Correct!</span>
      </div>
    );
  }
  return (
    <div
      className="flex w-full max-w-sm flex-col items-center gap-2 text-center"
      role="status"
      data-feedback="incorrect"
    >
      <div className="flex items-center gap-2 text-foreground">
        <X className="h-5 w-5 text-destructive" aria-hidden="true" />
        <span className="text-base font-medium">Not quite</span>
      </div>
      <dl className="w-full text-base">
        <div className="flex justify-between gap-2">
          <dt className="text-foreground">You entered</dt>
          <dd className="text-foreground">{result.entered}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-foreground">Expected</dt>
          <dd className="font-semibold text-foreground">{result.expected}</dd>
        </div>
      </dl>
      <p className="text-sm text-foreground">
        Accents count. This sentence will come back later.
      </p>
    </div>
  );
}
