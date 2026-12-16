import type { DbClient } from "@/db/client";
import {
  findConjugationTense,
  getConjugationConfig,
  parseLessonKey,
  type ConjugationLanguageConfig,
} from "@/domains/curriculum/conjugation";
import {
  getPublishedConjugationForms,
  getPublishedLesson,
} from "@/domains/curriculum/conjugation/lesson-content-repository";
import { withIdempotency } from "@/domains/idempotency";
import {
  getCharacterHelpers,
  getLessonTokenTtlSeconds,
  getRetrySpacingMinimum,
} from "@/domains/lessons";
import { rescheduleAfterIncorrect } from "@/domains/lessons/retry-scheduler";
import { LessonError } from "@/lib/errors/lesson-errors";
import { logger } from "@/lib/logging/logger";
import { markOperationCommitted } from "@/lib/logging/operation-telemetry";
import { withTrace } from "@/lib/logging/operation-tracer";

import { isVerbEligibleForConjugation } from "./conjugation-eligibility";
import { gradeLessonQuizAnswer } from "./conjugation-lesson-grading";
import {
  chooseTeachingVerb,
  lessonRefFromIdentity,
  lessonRefKey,
  resolveLessonRef,
  type ConjugationLessonRef,
} from "./conjugation-lesson-plan";
import type {
  ConjugationLessonQuizState,
  ConjugationLessonState,
} from "./conjugation-lesson-state";
import {
  signConjugationLessonState,
  verifyConjugationLessonState,
} from "./conjugation-lesson-token";
import type {
  ConjugationLessonCompletionResult,
  ConjugationLessonFeedback,
  ConjugationLessonQuestionView,
  ConjugationLessonQuizResult,
  ConjugationLessonQuizStats,
  ConjugationLessonReplay,
  ConjugationLessonStartResult,
} from "./conjugation-lesson-types";
import {
  buildLessonStudyView,
  describeLessonRef,
} from "./conjugation-lesson-view";
import {
  getVerbCandidate,
  insertLessonCompletion,
  listCompletedLessonIdentities,
  type ConjugationVerbScope,
} from "./conjugation-repository";
import {
  getConjugationFeatureState,
  loadConjugationSetupInput,
  type LearnerScope,
} from "./conjugation-service";
import { buildConjugationSessionHref } from "./conjugation-setup-params";
import {
  planConjugationExerciseSession,
  planConjugationLessonSession,
  type ConjugationSetupInput,
} from "./conjugation-setup-view";
import type { ConjugationSetupParams } from "./conjugation-types";

/**
 * Orchestration for a Grammar Practice lesson (spec 28 §8): the study screen,
 * the quiz, and the completion that records it. Every function is
 * server-authoritative, in the manner of spec 07's lessons (ADR-017): it
 * verifies the signed token, re-reads what is published, and returns a new
 * signed token — the browser never decides what is eligible, what is correct,
 * or that a lesson is finished.
 *
 * One token is one lesson. A session with several lessons is the same URL
 * visited again: each visit teaches the first lesson still ahead, so a learner
 * who stops after one has lost nothing and a completed lesson cannot come back.
 */

const QUESTION_PREFIX = "q:";

function sessionExpiry(nowMs: number): number {
  return nowMs + getLessonTokenTtlSeconds() * 1000;
}

function configFor(state: ConjugationLessonState): ConjugationLanguageConfig {
  const config = getConjugationConfig(state.languageCode);
  // A token for a language that no longer has a chart is as good as expired.
  if (!config) throw new LessonError("LESSON_STATE_INVALID");
  return config;
}

/** The lesson a token is for, as an address. */
function refOf(state: ConjugationLessonState): ConjugationLessonRef {
  if (state.lesson.kind === "shared") {
    if (!state.lesson.groupCode) throw new LessonError("LESSON_STATE_INVALID");
    return {
      address: { kind: "shared", groupCode: state.lesson.groupCode },
      tenseCode: state.lesson.tenseCode,
    };
  }
  return {
    address: {
      kind: "irregular",
      learningItemId: state.lesson.teachingVerb.learningItemId,
    },
    tenseCode: state.lesson.tenseCode,
  };
}

function quizStats(
  quiz: ConjugationLessonQuizState,
): ConjugationLessonQuizStats {
  return {
    requiredCount: quiz.questions.length,
    satisfiedCount: quiz.satisfiedQuestionIds.length,
    attempts: quiz.attempts,
    correctAttempts: quiz.correctAttempts,
  };
}

function buildQuestionView(
  state: ConjugationLessonState,
  config: ConjugationLanguageConfig,
  questionId: string,
): ConjugationLessonQuestionView {
  const question = state.quiz?.questions.find((q) => q.id === questionId);
  const subject = question
    ? config.subjects.find(
        (candidate) => candidate.code === question.subjectCode,
      )
    : undefined;
  const tense = findConjugationTense(config, state.lesson.tenseCode);
  if (!question || !subject || !tense) {
    throw new LessonError("LESSON_STATE_INVALID");
  }
  return {
    questionId,
    subjectCode: subject.code,
    subjectLabel: subject.label,
    infinitive: state.lesson.teachingVerb.infinitive,
    meaning: state.lesson.teachingVerb.meaning,
    tenseLabel: tense.label,
  };
}

/** The teaching verb's published forms, or a refusal: a quiz is never graded against anything but what is published right now. */
async function requireTeachingForms(
  db: DbClient,
  state: ConjugationLessonState,
  config: ConjugationLanguageConfig,
) {
  const forms = await getPublishedConjugationForms(db, {
    languageId: state.languageId,
    learningItemId: state.lesson.teachingVerb.learningItemId,
    tenseCode: state.lesson.tenseCode,
    requiredSubjectCodes: config.subjects.map((subject) => subject.code),
  });
  if (!forms) throw new LessonError("CURRICULUM_VALIDATION_FAILED");
  return forms;
}

/* -------------------------------------------------------------------------- */
/* Start                                                                      */
/* -------------------------------------------------------------------------- */

export type StartConjugationLessonSessionInput = LearnerScope & {
  params: ConjugationSetupParams;
  /** Epoch milliseconds the token's lifetime counts from. Defaults to the real clock; a sandbox clock never shortens or extends a session. */
  nowMs?: number;
  sessionId?: string;
};

/**
 * Begins the first lesson still ahead for these filters, or says there is
 * none. The lessons are exactly the ones the setup page's preview counted
 * (`planConjugationLessonSession`), read again here from the learner's own data
 * — a URL can only choose filters, never a lesson.
 */
export async function startConjugationLessonSession(
  db: DbClient,
  input: StartConjugationLessonSessionInput,
): Promise<ConjugationLessonStartResult> {
  const data = await loadConjugationSetupInput(db, {
    userId: input.userId,
    languageId: input.languageId,
    includeNsfw: input.includeNsfw,
    params: input.params,
  });
  if (data.status !== "ready") {
    return { kind: "unavailable", reason: data.status };
  }
  return startLessonFromSetupInput(db, data.input, input);
}

/**
 * The same, from a setup read that has already been made — so a visit that
 * goes on to plan exercises when no lesson is ahead reads the learner's data
 * once, not twice.
 */
export async function startLessonFromSetupInput(
  db: DbClient,
  setupInput: ConjugationSetupInput,
  input: StartConjugationLessonSessionInput,
): Promise<ConjugationLessonStartResult> {
  const nowMs = input.nowMs ?? Date.now();
  const { config } = setupInput;
  const requiredSubjectCodes = config.subjects.map((subject) => subject.code);

  for (const entry of planConjugationLessonSession(setupInput)) {
    const lesson = await getPublishedLesson(db, {
      languageId: input.languageId,
      tenseCode: entry.ref.tenseCode,
      address: entry.ref.address,
    });
    if (!lesson) continue;
    const forms = await getPublishedConjugationForms(db, {
      languageId: input.languageId,
      learningItemId: entry.teachingVerb.learningItemId,
      tenseCode: entry.ref.tenseCode,
      requiredSubjectCodes,
    });
    if (!forms) continue;

    const study = buildLessonStudyView({
      config,
      ref: entry.ref,
      content: lesson.content,
      verb: {
        infinitive: entry.teachingVerb.infinitive,
        meaning: entry.teachingVerb.meaning,
        forms: forms.forms,
      },
    });
    if (!study) continue;

    const state: ConjugationLessonState = {
      purpose: "conjugation-lesson",
      sessionId: input.sessionId ?? crypto.randomUUID(),
      userId: input.userId,
      languageId: input.languageId,
      languageCode: config.languageCode,
      params: input.params,
      lesson: {
        kind: entry.ref.address.kind,
        tenseCode: entry.ref.tenseCode,
        groupCode:
          entry.ref.address.kind === "shared"
            ? entry.ref.address.groupCode
            : null,
        teachingVerb: entry.teachingVerb,
      },
      phase: "study",
      issuedAt: nowMs,
      expiresAt: sessionExpiry(nowMs),
    };
    return {
      kind: "session",
      token: await signConjugationLessonState(state),
      sessionId: state.sessionId,
      study,
      characterHelpers: [...getCharacterHelpers(config.languageCode)],
      languageCode: config.languageCode,
    };
  }
  return { kind: "empty" };
}

/* -------------------------------------------------------------------------- */
/* Quiz                                                                       */
/* -------------------------------------------------------------------------- */

type TokenInput = {
  token: string;
  userId: string;
  languageId: string;
};

/** A token request that may pin the clock the token's expiry is judged against (epoch milliseconds), for tests. */
type TimedTokenInput = TokenInput & { now?: number };

/**
 * Moves from reading to the quiz: one question per subject of the chart, in
 * chart order, asking for the form of the verb the lesson was taught with.
 */
export async function startConjugationLessonQuiz(
  db: DbClient,
  input: TimedTokenInput,
): Promise<ConjugationLessonQuizResult> {
  const state = await verifyConjugationLessonState({
    ...input,
    now: input.now ?? Date.now(),
  });
  if (state.phase !== "study") throw new LessonError("LESSON_STATE_INVALID");

  const config = configFor(state);
  const forms = await requireTeachingForms(db, state, config);
  const questions = config.subjects
    .filter((subject) => forms.forms[subject.code] !== undefined)
    .map((subject) => ({
      id: `${QUESTION_PREFIX}${subject.code}`,
      subjectCode: subject.code,
    }));
  if (questions.length === 0) {
    throw new LessonError("CURRICULUM_VALIDATION_FAILED");
  }

  const quiz: ConjugationLessonQuizState = {
    questions,
    satisfiedQuestionIds: [],
    queue: questions.map((question) => question.id),
    attempts: 0,
    correctAttempts: 0,
  };
  const nextState: ConjugationLessonState = { ...state, phase: "quiz", quiz };

  return {
    token: await signConjugationLessonState(nextState),
    phase: "quiz",
    currentQuestion: buildQuestionView(nextState, config, quiz.queue[0]!),
    quizStats: quizStats(quiz),
    characterHelpers: [...getCharacterHelpers(config.languageCode)],
  };
}

export type SubmitConjugationLessonAnswerInput = TimedTokenInput & {
  questionId: string;
  answer: string;
};

/**
 * Grades one answer — the only place a lesson quiz is graded. The learner's
 * answer is compared exactly with the published forms (see
 * `gradeLessonQuizAnswer`); a wrong one comes back later, after at least a few
 * other questions, until it is right.
 */
export async function submitConjugationLessonAnswer(
  db: DbClient,
  input: SubmitConjugationLessonAnswerInput,
): Promise<ConjugationLessonQuizResult> {
  const state = await verifyConjugationLessonState({
    ...input,
    now: input.now ?? Date.now(),
  });
  if (state.phase !== "quiz" || !state.quiz) {
    throw new LessonError("LESSON_STATE_INVALID");
  }

  const currentQuestionId = state.quiz.queue[0];
  if (!currentQuestionId || currentQuestionId !== input.questionId) {
    throw new LessonError("LESSON_STATE_INVALID");
  }
  const question = state.quiz.questions.find((q) => q.id === currentQuestionId);
  if (!question) throw new LessonError("LESSON_STATE_INVALID");

  const config = configFor(state);
  const characterHelpers = [...getCharacterHelpers(config.languageCode)];
  const answer = input.answer.trim();

  if (answer.length === 0) {
    // An empty submission is not an attempt and changes nothing (spec 07 §28).
    return {
      token: input.token,
      phase: "quiz",
      currentQuestion: buildQuestionView(state, config, currentQuestionId),
      quizStats: quizStats(state.quiz),
      feedback: { kind: "empty" },
      characterHelpers,
    };
  }

  const forms = await requireTeachingForms(db, state, config);
  const expected = forms.forms[question.subjectCode];
  if (!expected) throw new LessonError("CURRICULUM_VALIDATION_FAILED");

  const { isCorrect } = gradeLessonQuizAnswer({
    answer,
    acceptedForms: [expected.form, ...expected.acceptedVariations],
  });

  const restOfQueue = state.quiz.queue.slice(1);
  const attempts = state.quiz.attempts + 1;
  let nextQuiz: ConjugationLessonQuizState;
  let feedback: ConjugationLessonFeedback;
  if (isCorrect) {
    nextQuiz = {
      ...state.quiz,
      queue: restOfQueue,
      satisfiedQuestionIds: [
        ...state.quiz.satisfiedQuestionIds,
        currentQuestionId,
      ],
      attempts,
      correctAttempts: state.quiz.correctAttempts + 1,
    };
    feedback = { kind: "correct" };
  } else {
    nextQuiz = {
      ...state.quiz,
      queue: rescheduleAfterIncorrect(
        restOfQueue,
        currentQuestionId,
        getRetrySpacingMinimum(),
      ),
      attempts,
    };
    feedback = {
      kind: "incorrect",
      userAnswer: answer,
      expectedAnswer: expected.form,
    };
  }

  const phase = nextQuiz.queue.length === 0 ? "complete" : "quiz";
  const nextState: ConjugationLessonState = { ...state, phase, quiz: nextQuiz };
  return {
    token: await signConjugationLessonState(nextState),
    phase,
    currentQuestion:
      phase === "quiz"
        ? buildQuestionView(nextState, config, nextQuiz.queue[0]!)
        : undefined,
    quizStats: quizStats(nextQuiz),
    feedback,
    characterHelpers,
  };
}

/* -------------------------------------------------------------------------- */
/* Completion                                                                 */
/* -------------------------------------------------------------------------- */

export type CompleteConjugationLessonInput = TokenInput & {
  /** The learner's own NSFW preference, resolved by the caller (spec 20). */
  includeNsfw: boolean;
  /** Client-generated UUID for this logical completion, reused verbatim on retry (spec 07 §49). */
  idempotencyKey: string;
  now?: Date;
};

/**
 * The token proves the quiz genuinely finished — every question answered
 * right, nothing waiting to come back. It proves nothing about whether
 * recording the lesson is *currently* valid, so the database is asked again.
 */
function assertQuizCompleted(state: ConjugationLessonState): void {
  if (
    state.phase !== "complete" ||
    !state.quiz ||
    state.quiz.queue.length > 0
  ) {
    throw new LessonError("LESSON_QUIZ_NOT_READY");
  }
}

function accuracyOf(state: ConjugationLessonState): number {
  const attempts = state.quiz?.attempts ?? 0;
  const correct = state.quiz?.correctAttempts ?? 0;
  return attempts === 0 ? 100 : Math.round((correct / attempts) * 100);
}

/**
 * Records that the learner completed the lesson, once.
 *
 * Idempotent (spec 08): the same key and lesson replays the original answer;
 * the same key for a different lesson is refused. Revalidated (spec 07 §44)
 * inside the transaction: the lesson must still be published, and the verb it
 * was taught with must still be one this learner may practice, still have a
 * complete published conjugation, and still *need* this lesson — an
 * administrator who reclassified the verb between the study screen and here has
 * changed what was taught. Completing a lesson that is already on record is not
 * an error: nothing is written and the first date stands.
 *
 * It changes no SRS value and starts no progression: completing a lesson only
 * lets the items it teaches be practiced (spec 28 §8).
 */
export async function completeConjugationLesson(
  db: DbClient,
  input: CompleteConjugationLessonInput,
): Promise<ConjugationLessonCompletionResult> {
  const now = input.now ?? new Date();
  const state = await verifyConjugationLessonState({
    token: input.token,
    userId: input.userId,
    languageId: input.languageId,
    now: now.getTime(),
  });
  assertQuizCompleted(state);
  const config = configFor(state);
  const ref = refOf(state);
  const title = describeLessonRef({
    config,
    ref,
    infinitive: state.lesson.teachingVerb.infinitive,
  });
  if (!title) throw new LessonError("LESSON_STATE_INVALID");

  return withTrace(
    "conjugation_lesson.transaction",
    () =>
      withIdempotency(
        db,
        {
          userId: input.userId,
          operation: "conjugation_lesson.complete",
          key: input.idempotencyKey,
          // The lesson is the payload: a replay with the same key and lesson
          // returns the original answer; a reused key for another lesson is
          // refused rather than recording anything.
          payload: {
            languageId: input.languageId,
            lesson: lessonRefKey(ref),
          },
        },
        async (tx) => {
          const lesson = await getPublishedLesson(tx, {
            languageId: input.languageId,
            tenseCode: ref.tenseCode,
            address: ref.address,
          });
          if (!lesson) throw new LessonError("CURRICULUM_VALIDATION_FAILED");

          const verbScope: ConjugationVerbScope = {
            userId: input.userId,
            languageId: input.languageId,
            verbPartOfSpeech: config.verbPartOfSpeech,
            includeNsfw: input.includeNsfw,
          };
          const verb = await getVerbCandidate(
            tx,
            verbScope,
            state.lesson.teachingVerb.learningItemId,
          );
          if (!verb) throw new LessonError("LESSON_ITEM_NOT_ELIGIBLE");
          if (!isVerbEligibleForConjugation(verb.highestSrsStageReached)) {
            throw new LessonError("LESSON_ITEM_NOT_ELIGIBLE");
          }

          const forms = await getPublishedConjugationForms(tx, {
            languageId: input.languageId,
            learningItemId: verb.learningItemId,
            tenseCode: ref.tenseCode,
            requiredSubjectCodes: config.subjects.map(
              (subject) => subject.code,
            ),
          });
          if (!forms) throw new LessonError("CURRICULUM_VALIDATION_FAILED");

          const needed = resolveLessonRef({
            config,
            verb,
            tenseCode: ref.tenseCode,
            classification: forms.classification,
          });
          if (!needed || lessonRefKey(needed) !== lessonRefKey(ref)) {
            throw new LessonError("CURRICULUM_VALIDATION_FAILED");
          }

          const recorded = await insertLessonCompletion(tx, {
            userId: input.userId,
            languageId: input.languageId,
            lessonId: lesson.lessonId,
            completedAt: now,
          });

          // What is left, from the same data the setup page counts, read inside
          // the transaction so it includes this completion.
          const next = await loadConjugationSetupInput(tx, {
            userId: input.userId,
            languageId: input.languageId,
            includeNsfw: input.includeNsfw,
            params: state.params,
            now,
          });
          const remainingLessonCount =
            next.status === "ready"
              ? planConjugationLessonSession(next.input).length
              : 0;
          // With no lesson left, the session goes on to its exercises.
          const exerciseCount =
            next.status === "ready"
              ? planConjugationExerciseSession(next.input).length
              : 0;

          // Safe identifiers and counts only — never the lesson's text or an answer.
          logger.info({
            event: "conjugation_lesson.completed",
            userId: input.userId,
            languageId: input.languageId,
            lessonKind: ref.address.kind,
            tenseCode: ref.tenseCode,
            accuracy: accuracyOf(state),
            alreadyCompleted: !recorded,
          });
          // A first execution only; a replay does not run this callback again.
          if (recorded) markOperationCommitted();

          return {
            title,
            accuracy: accuracyOf(state),
            alreadyCompleted: !recorded,
            remainingLessonCount,
            nextStep:
              remainingLessonCount > 0
                ? "lesson"
                : exerciseCount > 0
                  ? "exercises"
                  : null,
            nextHref:
              remainingLessonCount > 0 || exerciseCount > 0
                ? buildConjugationSessionHref(state.params)
                : null,
          } satisfies ConjugationLessonCompletionResult;
        },
      ),
    {
      level: "info",
      fields: { userId: input.userId, languageId: input.languageId },
    },
  );
}

/* -------------------------------------------------------------------------- */
/* Replay                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * A lesson the learner has completed, to read again (spec 28 §8: lessons "can
 * be revisited"; owner decision 2026-12-14: lesson only, no quiz). `null` for
 * anything that is not exactly that — a lesson never completed, one no longer
 * published, an address that names nothing, a tense the language lacks, a
 * learner who has not unlocked Grammar Practice — so the page answers every one
 * the same way and a URL reveals nothing the setup page does not.
 */
export async function getConjugationLessonReplay(
  db: DbClient,
  input: LearnerScope & { lessonKey: string; tenseCode: string },
): Promise<ConjugationLessonReplay | null> {
  const feature = await getConjugationFeatureState(db, input);
  if (!feature?.unlock.isUnlocked) return null;
  const { config } = feature;

  const address = parseLessonKey(config.languageCode, input.lessonKey);
  if (!address || !findConjugationTense(config, input.tenseCode)) return null;
  const ref: ConjugationLessonRef = { address, tenseCode: input.tenseCode };

  const completed = await listCompletedLessonIdentities(db, input);
  const done = completed.some((identity) => {
    const completedRef = lessonRefFromIdentity(identity);
    return completedRef && lessonRefKey(completedRef) === lessonRefKey(ref);
  });
  if (!done) return null;

  const lesson = await getPublishedLesson(db, {
    languageId: input.languageId,
    tenseCode: ref.tenseCode,
    address: ref.address,
  });
  if (!lesson) return null;

  // The worked example is the verb the lesson would be taught with today. When
  // there is none (its forms were withdrawn) the lesson still reads — its
  // teaching text is its own — but a verb's own lesson needs its verb to be
  // titled at all.
  const data = await loadConjugationSetupInput(db, {
    userId: input.userId,
    languageId: input.languageId,
    includeNsfw: input.includeNsfw,
    params: { mode: "new", tense: ref.tenseCode, type: "all", verbIds: [] },
  });
  const verb =
    data.status === "ready"
      ? chooseTeachingVerb({
          config,
          ref,
          verbs: data.input.verbs,
          content: data.input.content,
        })
      : null;
  const forms = verb
    ? await getPublishedConjugationForms(db, {
        languageId: input.languageId,
        learningItemId: verb.learningItemId,
        tenseCode: ref.tenseCode,
        requiredSubjectCodes: config.subjects.map((subject) => subject.code),
      })
    : null;

  const study = buildLessonStudyView({
    config,
    ref,
    content: lesson.content,
    verb:
      verb && forms
        ? {
            infinitive: verb.infinitive,
            meaning: verb.meaning,
            forms: forms.forms,
          }
        : null,
  });
  return study ? { study, languageCode: config.languageCode } : null;
}
