import { ExitFocusButton } from "@/components/shared/exit-focus-button";
import type { ConjugationExerciseView } from "@/domains/practice/conjugation";

type ConjugationExerciseHeaderProps = {
  exercise: ConjugationExerciseView;
  /** Which exercise of the session this is, counting from 1. */
  stepNumber: number;
  stepCount: number;
  onExit: () => void;
};

/**
 * The top of an exercise screen: the exit control, how far through the session
 * the learner is, and what the exercise is — the verb, its meaning, the tense and
 * the stage it is for. Chromeless like the lesson quiz: nothing else on the page.
 */
export function ConjugationExerciseHeader({
  exercise,
  stepNumber,
  stepCount,
  onExit,
}: ConjugationExerciseHeaderProps) {
  return (
    <>
      <div className="flex items-center justify-between">
        <ExitFocusButton label="Exit exercise" onClick={onExit} />
        <p className="text-sm text-foreground">
          Exercise {stepNumber} of {stepCount}
        </p>
      </div>
      <div className="mt-6 text-center">
        <h1 className="font-heading text-3xl font-semibold text-foreground sm:text-4xl">
          {exercise.infinitive}
        </h1>
        <p className="mt-1 text-base text-foreground">{exercise.meaning}</p>
        <p className="text-sm text-foreground">
          {exercise.tenseLabel} · {exercise.stageLabel}
        </p>
      </div>
    </>
  );
}
