"use client";

import { useEffect, useReducer, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  completeConjugationLessonAction,
  startConjugationLessonQuizAction,
  submitConjugationLessonAnswerAction,
} from "@/app/(focus)/practice/conjugation/session/actions";
import { ExitLessonDialog } from "@/components/lessons/exit-lesson-dialog";
import type {
  ConjugationLessonCompletionResult,
  ConjugationLessonFeedback,
  ConjugationLessonPhase,
  ConjugationLessonQuestionView,
  ConjugationLessonQuizResult,
  ConjugationLessonQuizStats,
  ConjugationLessonStartResult,
} from "@/domains/practice/conjugation";
import { browserSpeechSynthesisProvider } from "@/providers/speech/speech-synthesis-provider";

import { ConjugationLessonComplete } from "./conjugation-lesson-complete";
import { ConjugationLessonError } from "./conjugation-lesson-error";
import { ConjugationLessonQuiz } from "./conjugation-lesson-quiz";
import { ConjugationLessonStudy } from "./conjugation-lesson-study";

type ActionError = { code: string; message: string };

type SessionState = {
  token: string;
  phase: ConjugationLessonPhase;
  characterHelpers: readonly string[];
  currentQuestion: ConjugationLessonQuestionView | null;
  /** The next question, held until the learner has seen the feedback for this one. */
  pendingQuestion: ConjugationLessonQuestionView | null;
  quizStats: ConjugationLessonQuizStats | null;
  pendingQuizStats: ConjugationLessonQuizStats | null;
  feedback: ConjugationLessonFeedback | null;
  completion: ConjugationLessonCompletionResult | null;
  error: ActionError | null;
};

type SessionAction =
  | { type: "QUIZ_STARTED"; result: ConjugationLessonQuizResult }
  | { type: "ANSWER_SUBMITTED"; result: ConjugationLessonQuizResult }
  | { type: "ADVANCE_QUESTION" }
  | { type: "LESSON_COMPLETED"; completion: ConjugationLessonCompletionResult }
  | { type: "ERROR"; error: ActionError };

function sessionReducer(
  state: SessionState,
  action: SessionAction,
): SessionState {
  switch (action.type) {
    case "QUIZ_STARTED":
      return {
        ...state,
        token: action.result.token,
        phase: action.result.phase,
        characterHelpers: action.result.characterHelpers,
        currentQuestion: action.result.currentQuestion ?? null,
        pendingQuestion: null,
        quizStats: action.result.quizStats,
        pendingQuizStats: null,
        feedback: null,
      };
    case "ANSWER_SUBMITTED": {
      // Spec 07 §28: an empty submission does nothing.
      if (action.result.feedback?.kind === "empty") return state;
      // The stats and the next question already reflect the graded answer, but
      // the screen stays on the answered question until the learner has seen
      // the feedback — so they are held and applied together on advance.
      return {
        ...state,
        token: action.result.token,
        phase: action.result.phase,
        pendingQuestion: action.result.currentQuestion ?? null,
        pendingQuizStats: action.result.quizStats,
        feedback: action.result.feedback ?? null,
      };
    }
    case "ADVANCE_QUESTION":
      return {
        ...state,
        currentQuestion: state.pendingQuestion,
        pendingQuestion: null,
        quizStats: state.pendingQuizStats ?? state.quizStats,
        pendingQuizStats: null,
        feedback: null,
      };
    case "LESSON_COMPLETED":
      return { ...state, completion: action.completion };
    case "ERROR":
      return { ...state, error: action.error };
    default:
      return state;
  }
}

type ConjugationLessonSessionProps = {
  initial: Extract<ConjugationLessonStartResult, { kind: "session" }>;
  /** The setup page for the filters this session came from. */
  setupHref: string;
  /** This session's address, to start a lesson again. */
  sessionHref: string;
};

/**
 * One Grammar Practice lesson, from reading to recorded (spec 28 §8). Holds the
 * signed lesson token only in React state for the life of the page — never
 * storage or a cookie — so a refresh discards it and the lesson starts over,
 * which is exactly what an unfinished lesson should do: it is recorded only
 * when its quiz is finished and the server confirms the completion.
 */
export function ConjugationLessonSession({
  initial,
  setupHref,
  sessionHref,
}: ConjugationLessonSessionProps) {
  const router = useRouter();
  const [state, dispatch] = useReducer(sessionReducer, {
    token: initial.token,
    phase: "study",
    characterHelpers: initial.characterHelpers,
    currentQuestion: null,
    pendingQuestion: null,
    quizStats: null,
    pendingQuizStats: null,
    feedback: null,
    completion: null,
    error: null,
  });
  const [isPending, startTransition] = useTransition();
  const [isExitDialogOpen, setExitDialogOpen] = useState(false);

  // Stop any pronunciation still playing when the lesson goes away.
  useEffect(() => {
    return () => browserSpeechSynthesisProvider.cancel();
  }, []);

  /**
   * One idempotency key per logical completion, made once for the life of this
   * lesson and reused verbatim on every retry. A key made per attempt would
   * defeat the mechanism: each retry would look like a new completion.
   */
  const completionKey = useRef<string>(undefined);
  completionKey.current ??= crypto.randomUUID();

  // Once the server confirms the quiz is finished and the learner has seen the
  // last feedback, ask for the lesson to be recorded — exactly once. The server
  // revalidates and persists inside one transaction.
  useEffect(() => {
    if (
      state.phase !== "complete" ||
      state.completion ||
      state.currentQuestion
    ) {
      return;
    }
    let cancelled = false;
    startTransition(async () => {
      const result = await completeConjugationLessonAction({
        token: state.token,
        idempotencyKey: completionKey.current!,
      });
      if (cancelled) return;
      if (!result.ok) {
        dispatch({ type: "ERROR", error: result.error });
        return;
      }
      dispatch({ type: "LESSON_COMPLETED", completion: result.data });
    });
    return () => {
      cancelled = true;
    };
  }, [state.phase, state.completion, state.currentQuestion, state.token]);

  function handleStartQuiz() {
    startTransition(async () => {
      const result = await startConjugationLessonQuizAction({
        token: state.token,
      });
      if (!result.ok) {
        dispatch({ type: "ERROR", error: result.error });
        return;
      }
      dispatch({ type: "QUIZ_STARTED", result: result.data });
    });
  }

  function handleSubmitAnswer(answer: string) {
    const questionId = state.currentQuestion?.questionId;
    if (!questionId) return;
    startTransition(async () => {
      const result = await submitConjugationLessonAnswerAction({
        token: state.token,
        questionId,
        answer,
      });
      if (!result.ok) {
        dispatch({ type: "ERROR", error: result.error });
        return;
      }
      dispatch({ type: "ANSWER_SUBMITTED", result: result.data });
    });
  }

  function handleExitConfirm() {
    setExitDialogOpen(false);
    router.push(setupHref);
  }

  if (state.error) {
    return (
      <ConjugationLessonError
        error={state.error}
        setupHref={setupHref}
        sessionHref={sessionHref}
      />
    );
  }

  if (state.completion) {
    return (
      <ConjugationLessonComplete
        completion={state.completion}
        setupHref={setupHref}
      />
    );
  }

  const exitDialog = (
    <ExitLessonDialog
      open={isExitDialogOpen}
      onOpenChange={setExitDialogOpen}
      onConfirm={handleExitConfirm}
    />
  );

  if (state.currentQuestion) {
    return (
      <>
        <ConjugationLessonQuiz
          question={state.currentQuestion}
          feedback={state.feedback}
          awaitingAdvance={
            state.pendingQuestion !== null ||
            (state.feedback !== null && state.phase === "complete")
          }
          quizStats={state.quizStats}
          characterHelpers={state.characterHelpers}
          isPending={isPending}
          onSubmit={handleSubmitAnswer}
          onAdvance={() => dispatch({ type: "ADVANCE_QUESTION" })}
          onExit={() => setExitDialogOpen(true)}
        />
        {exitDialog}
      </>
    );
  }

  if (state.phase === "complete") {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-foreground" role="status">
          Saving your lesson…
        </p>
      </div>
    );
  }

  return (
    <>
      <ConjugationLessonStudy
        study={initial.study}
        languageCode={initial.languageCode}
        isPending={isPending}
        onStartQuiz={handleStartQuiz}
        onExit={() => setExitDialogOpen(true)}
      />
      {exitDialog}
    </>
  );
}
