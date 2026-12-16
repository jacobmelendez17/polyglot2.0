"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  recordConjugationSessionAction,
  startConjugationExerciseAction,
  submitConjugationExerciseAnswersAction,
} from "@/app/(focus)/practice/conjugation/session/actions";
import type {
  ConjugationExerciseSessionView,
  ConjugationExerciseSubmitResult,
  ConjugationExerciseView,
} from "@/domains/practice/conjugation";
import { browserSpeechSynthesisProvider } from "@/providers/speech/speech-synthesis-provider";

import { ConjugationChartExercise } from "./conjugation-chart-exercise";
import type { SubmittedAnswerInput } from "./conjugation-exercise-controls";
import { ConjugationExerciseError } from "./conjugation-exercise-error";
import { ConjugationExerciseExitDialog } from "./conjugation-exercise-exit-dialog";
import { ConjugationSentenceExercise } from "./conjugation-sentence-exercise";
import {
  ConjugationSessionSummary,
  type ConjugationSessionRecord,
} from "./conjugation-session-summary";

type ActionError = { code: string; message: string };

type SessionState = {
  /** Which exercise of the session the learner is on, counting from 0. */
  stepIndex: number;
  phase: "loading" | "exercise" | "summary";
  exercise: ConjugationExerciseView | null;
  records: ConjugationSessionRecord[];
  error: ActionError | null;
};

type SessionAction =
  | { type: "EXERCISE_STARTED"; exercise: ConjugationExerciseView }
  | { type: "EXERCISE_UPDATED"; exercise: ConjugationExerciseView }
  | { type: "STEP_FINISHED"; record: ConjugationSessionRecord; isLast: boolean }
  | { type: "ERROR"; error: ActionError };

function sessionReducer(
  state: SessionState,
  action: SessionAction,
): SessionState {
  switch (action.type) {
    case "EXERCISE_STARTED":
      return { ...state, phase: "exercise", exercise: action.exercise };
    case "EXERCISE_UPDATED":
      return { ...state, exercise: action.exercise };
    case "STEP_FINISHED":
      return {
        ...state,
        records: [...state.records, action.record],
        stepIndex: state.stepIndex + 1,
        exercise: null,
        phase: action.isLast ? "summary" : "loading",
      };
    case "ERROR":
      return { ...state, error: action.error };
    default:
      return state;
  }
}

type ConjugationExerciseSessionProps = {
  initial: ConjugationExerciseSessionView;
  /** The setup page for the filters this session came from. */
  setupHref: string;
  /** This session's address, to practice again. */
  sessionHref: string;
};

/**
 * One Grammar Practice session's exercises, from the first to the summary (spec
 * 28 §9). The page chose the exercises on the server; this steps through them,
 * asking the server to begin each one when it is reached. It holds no answers
 * and decides nothing: every answer is graded and recorded by the server, and
 * what the screen shows is whatever the server says the exercise now looks like
 * — so a refresh, a second tab or a retried request all land on the truth.
 *
 * Leaving halfway is safe by construction: answers are kept for a day, and the
 * item's stage is changed only by the server, once, when an exercise finishes.
 */
export function ConjugationExerciseSession({
  initial,
  setupHref,
  sessionHref,
}: ConjugationExerciseSessionProps) {
  const router = useRouter();
  const [state, dispatch] = useReducer(sessionReducer, {
    stepIndex: 0,
    phase: "loading",
    exercise: null,
    records: [],
    error: null,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExitDialogOpen, setExitDialogOpen] = useState(false);
  const submittingRef = useRef(false);
  const loggedRef = useRef(false);

  const { steps } = initial;
  const step = steps[state.stepIndex];

  // Stop any pronunciation still playing when the session goes away.
  useEffect(() => {
    return () => browserSpeechSynthesisProvider.cancel();
  }, []);

  // Begin (or pick up) the exercise for the step the learner has reached.
  useEffect(() => {
    if (state.phase !== "loading" || !step) return;
    let cancelled = false;
    void (async () => {
      const result = await startConjugationExerciseAction({
        learningItemId: step.learningItemId,
        tenseCode: step.tenseCode,
        ...(step.isSupplemental ? { supplementalKind: step.kind } : {}),
      });
      if (cancelled) return;
      if (!result.ok) {
        dispatch({ type: "ERROR", error: result.error });
        return;
      }
      dispatch({ type: "EXERCISE_STARTED", exercise: result.data });
    })();
    return () => {
      cancelled = true;
    };
  }, [state.phase, step]);

  // Log the session once, when its summary is reached. The server keeps one row
  // per session id, so a repeat is harmless; a failure here costs only the log.
  useEffect(() => {
    if (state.phase !== "summary" || loggedRef.current) return;
    loggedRef.current = true;
    void recordConjugationSessionAction({
      sessionId: initial.sessionId,
      attemptIds: state.records.map((record) => record.attemptId),
    });
  }, [state.phase, state.records, initial.sessionId]);

  const submit = useCallback(
    async (
      answers: SubmittedAnswerInput[],
    ): Promise<ConjugationExerciseSubmitResult | null> => {
      const exercise = state.exercise;
      // Held in a ref in the same breath as the call: a fast double click must
      // not send the same answers twice before the screen has caught up.
      if (!exercise || submittingRef.current) return null;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const result = await submitConjugationExerciseAnswersAction({
          attemptId: exercise.attemptId,
          answers,
        });
        if (!result.ok) {
          dispatch({ type: "ERROR", error: result.error });
          return null;
        }
        return result.data;
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [state.exercise],
  );

  function handleContinue() {
    const exercise = state.exercise;
    if (!exercise?.outcome || !step) return;
    dispatch({
      type: "STEP_FINISHED",
      record: {
        step,
        attemptId: exercise.attemptId,
        outcome: exercise.outcome,
      },
      isLast: state.stepIndex >= steps.length - 1,
    });
  }

  function handleExitConfirm() {
    setExitDialogOpen(false);
    router.push(setupHref);
  }

  if (state.error) {
    return (
      <ConjugationExerciseError
        error={state.error}
        setupHref={setupHref}
        sessionHref={sessionHref}
      />
    );
  }

  if (state.phase === "summary") {
    return (
      <ConjugationSessionSummary
        records={state.records}
        setupHref={setupHref}
        sessionHref={sessionHref}
      />
    );
  }

  if (state.phase === "loading" || !state.exercise) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-foreground" role="status">
          Getting your exercise ready…
        </p>
      </div>
    );
  }

  const exercise = state.exercise;
  const common = {
    exercise,
    stepNumber: state.stepIndex + 1,
    stepCount: steps.length,
    isLastStep: state.stepIndex >= steps.length - 1,
    characterHelpers: initial.characterHelpers,
    isSubmitting,
    onContinue: handleContinue,
    onExit: () => setExitDialogOpen(true),
  };

  return (
    <>
      {exercise.kind === "chart" ? (
        <ConjugationChartExercise
          {...common}
          onCheck={(answers) => {
            void submit(answers).then((result) => {
              if (result) {
                dispatch({
                  type: "EXERCISE_UPDATED",
                  exercise: result.exercise,
                });
              }
            });
          }}
        />
      ) : (
        <ConjugationSentenceExercise
          {...common}
          onAnswer={(answer) => submit([answer])}
          onCommit={(next) =>
            dispatch({ type: "EXERCISE_UPDATED", exercise: next })
          }
        />
      )}
      <ConjugationExerciseExitDialog
        open={isExitDialogOpen}
        onOpenChange={setExitDialogOpen}
        onConfirm={handleExitConfirm}
      />
    </>
  );
}
