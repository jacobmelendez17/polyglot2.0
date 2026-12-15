import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";

import { AccentHelpers } from "@/components/shared/accent-helpers";
import { AnswerInput } from "@/components/shared/answer-input";
import { ExitFocusButton } from "@/components/shared/exit-focus-button";
import { Button } from "@/components/ui/button";
import type {
  ConjugationLessonFeedback,
  ConjugationLessonQuestionView,
  ConjugationLessonQuizStats,
} from "@/domains/practice/conjugation";

type ConjugationLessonQuizProps = {
  question: ConjugationLessonQuestionView;
  feedback: ConjugationLessonFeedback | null;
  /** The learner has seen the feedback and the next thing is theirs to ask for. */
  awaitingAdvance: boolean;
  quizStats: ConjugationLessonQuizStats | null;
  characterHelpers: readonly string[];
  isPending: boolean;
  onSubmit: (answer: string) => void;
  onAdvance: () => void;
  onExit: () => void;
};

/**
 * The quiz (spec 28 §8; owner decision 2026-12-14): one form at a time, typed,
 * graded exactly on the server. Chromeless like the vocabulary quiz — the page
 * is the only surface — and, like it, the prompt and the feedback are two
 * regions, so the prompt never moves when feedback appears.
 *
 * Right and wrong are told by an icon and words, never by colour alone (§20).
 * A wrong answer shows exactly what was expected — accents included, since
 * accents are the point — and says the question will come back.
 */
export function ConjugationLessonQuiz({
  question,
  feedback,
  awaitingAdvance,
  quizStats,
  characterHelpers,
  isPending,
  onSubmit,
  onAdvance,
  onExit,
}: ConjugationLessonQuizProps) {
  const inputState = !feedback
    ? "default"
    : feedback.kind === "incorrect"
      ? "incorrect"
      : "correct";

  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col px-4 py-6">
      <div className="flex items-center justify-between">
        <ExitFocusButton label="Exit lesson" onClick={onExit} />
        {quizStats ? (
          <p className="text-sm text-foreground">
            {quizStats.satisfiedCount} / {quizStats.requiredCount} ·{" "}
            {quizStats.attempts === 0
              ? "—"
              : `${Math.round((quizStats.correctAttempts / quizStats.attempts) * 100)}%`}
          </p>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-8 py-12">
        <div className="text-center">
          <p className="font-heading text-4xl font-semibold text-foreground sm:text-5xl">
            {question.subjectLabel}
          </p>
          <p className="mt-2 text-base text-foreground">
            {question.infinitive} · {question.meaning}
          </p>
          <p className="text-sm text-foreground">{question.tenseLabel}</p>
        </div>

        <QuestionAnswerField
          // Remounts per question so its local input state resets naturally on
          // advance, instead of resetting state imperatively inside an effect.
          key={question.questionId}
          label={`${question.infinitive}, ${question.subjectLabel}`}
          inputState={inputState}
          awaitingAdvance={awaitingAdvance}
          isPending={isPending}
          characterHelpers={characterHelpers}
          onSubmit={onSubmit}
          onAdvance={onAdvance}
        />
      </div>

      {feedback && feedback.kind !== "empty" ? (
        <div className="fixed inset-x-0 bottom-0 z-10 flex justify-center px-4 pb-6 sm:pb-10">
          <div className="animate-in fade-in slide-in-from-bottom-4 flex w-full max-w-2xl flex-col items-center gap-3 rounded-xl bg-background/95 p-3 duration-200">
            <FeedbackRegion feedback={feedback} />
            {awaitingAdvance ? (
              <Button type="button" variant="secondary" onClick={onAdvance}>
                Continue
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type QuestionAnswerFieldProps = {
  label: string;
  inputState: "default" | "correct" | "incorrect";
  awaitingAdvance: boolean;
  isPending: boolean;
  characterHelpers: readonly string[];
  onSubmit: (answer: string) => void;
  onAdvance: () => void;
};

function QuestionAnswerField({
  label,
  inputState,
  awaitingAdvance,
  isPending,
  characterHelpers,
  onSubmit,
  onAdvance,
}: QuestionAnswerFieldProps) {
  const [answer, setAnswer] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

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
    // Spec 07 §28: an empty submission does nothing and shows no error.
    if (answer.trim().length === 0) return;
    onSubmit(answer);
  }

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <AnswerInput
        ref={inputRef}
        value={answer}
        onChange={(event) => setAnswer(event.target.value)}
        onKeyDown={handleKeyDown}
        state={inputState}
        readOnly={awaitingAdvance || isPending}
        aria-label={`Conjugated form: ${label}`}
      />
      <AccentHelpers characters={characterHelpers} onInsert={insertCharacter} />
    </div>
  );
}

function FeedbackRegion({
  feedback,
}: {
  feedback: Exclude<ConjugationLessonFeedback, { kind: "empty" }>;
}) {
  if (feedback.kind === "correct") {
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
          <dd className="text-foreground">{feedback.userAnswer}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-foreground">Expected</dt>
          <dd className="font-semibold text-foreground">
            {feedback.expectedAnswer}
          </dd>
        </div>
      </dl>

      <p className="text-sm text-foreground">
        Accents count. This question will come back later.
      </p>
    </div>
  );
}
