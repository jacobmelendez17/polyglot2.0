import type { DbClient } from "@/db/client";
import type { ConjugationLanguageConfig } from "@/domains/curriculum/conjugation";
import { getPublishedConjugationForms } from "@/domains/curriculum/conjugation/lesson-content-repository";
import {
  getPublishedSentencesByIds,
  listUsableSentences,
  type PublishedSentence,
} from "@/domains/curriculum/conjugation/sentence-content-repository";
import { getCharacterHelpers } from "@/domains/lessons";
import { LessonError } from "@/lib/errors/lesson-errors";
import { logger } from "@/lib/logging/logger";
import { markOperationCommitted } from "@/lib/logging/operation-telemetry";
import { withTrace } from "@/lib/logging/operation-tracer";

import {
  deriveAttemptProgress,
  planAnswerRecording,
  type SubmittedAnswer,
} from "./conjugation-attempt";
import {
  countFinishedAttempts,
  deleteAttempt,
  finishAttempt,
  getConjugationProgress,
  getLastShownSentenceIds,
  insertAnswers,
  insertAttempt,
  insertConjugationPracticeSession,
  listAnswers,
  lockAttemptForUser,
  lockOpenAttempt,
  touchAttempt,
  upsertConjugationProgress,
  type StoredAttempt,
} from "./conjugation-attempt-repository";
import {
  CONJUGATION_ANSWER_MAX_LENGTH,
  CONJUGATION_ATTEMPT_RESUME_MS,
  CONJUGATION_STAGE_LABELS,
} from "./conjugation-config";
import { isVerbEligibleForConjugation } from "./conjugation-eligibility";
import type {
  ConjugationExerciseSessionView,
  ConjugationExerciseSubmitResult,
  ConjugationExerciseView,
  ConjugationSessionStartResult,
  ConjugationSessionStepView,
} from "./conjugation-exercise-types";
import type { ConjugationSessionStep } from "./conjugation-exercise-plan";
import { buildExerciseView } from "./conjugation-exercise-view";
import { gradeLessonQuizAnswer } from "./conjugation-lesson-grading";
import { startLessonFromSetupInput } from "./conjugation-lesson-service";
import type { StartConjugationLessonSessionInput } from "./conjugation-lesson-service";
import {
  getVerbCandidate,
  type ConjugationVerbScope,
} from "./conjugation-repository";
import {
  getConjugationFeatureState,
  loadConjugationSetupInput,
  loadVerbSetupInput,
  type LearnerScope,
} from "./conjugation-service";
import { chooseSentenceSet } from "./conjugation-sentence-selection";
import {
  exerciseKindForStage,
  resolveExerciseOutcome,
  stageForExerciseKind,
  type ConjugationGradedStage,
} from "./conjugation-schedule";
import {
  planConjugationExerciseSession,
  resolveConjugationItems,
  type ResolvedConjugationItem,
} from "./conjugation-setup-view";
import type {
  ConjugationExerciseKind,
  ConjugationVerbCandidate,
} from "./conjugation-types";
/**
 * Orchestration for a Grammar Practice exercise (spec 28 §9): beginning one,
 * answering it, and logging a finished session. Server-authoritative in the
 * manner of the lesson flow, but with no token to carry its state — an
 * exercise is its recorded answers, so what is right, what is left and whether
 * it is finished are all worked out from the database every time, and a browser
 * can only ever say "this is my answer to this cell".
 *
 * What it decides, and where each rule lives:
 * - **What may be practiced** is `resolveConjugationItems`, the same function
 *   the setup page's preview is built from, so an exercise can be started only
 *   for an item the screen could have offered.
 * - **What is right** is exact (`gradeLessonQuizAnswer`: accents count, no
 *   forgiveness) against the *published* forms or sentence, read at grading
 *   time.
 * - **When an exercise is finished and where it leaves the item** is
 *   `conjugation-attempt.ts` and `conjugation-schedule.ts`; this file only
 *   applies them, once, in the transaction that records the last right answer.
 */

function verbScopeOf(
  input: LearnerScope,
  config: ConjugationLanguageConfig,
): ConjugationVerbScope {
  return {
    userId: input.userId,
    languageId: input.languageId,
    verbPartOfSpeech: config.verbPartOfSpeech,
    includeNsfw: input.includeNsfw,
  };
}

/* -------------------------------------------------------------------------- */
/* Which item, which exercise                                                 */
/* -------------------------------------------------------------------------- */

type ResolvedTarget = {
  config: ConjugationLanguageConfig;
  verb: ConjugationVerbCandidate;
  item: ResolvedConjugationItem;
};

/**
 * One verb in one tense, as the setup page would see it, read for this learner
 * alone. Refused with `LESSON_ITEM_NOT_ELIGIBLE` for anything a learner may not
 * practice — a verb they cannot see, a locked feature, a tense without content —
 * the same answer for each, so an id reveals nothing the setup page does not.
 */
async function resolveTarget(
  db: DbClient,
  input: LearnerScope & {
    learningItemId: string;
    tenseCode: string;
    now: Date;
  },
): Promise<ResolvedTarget> {
  const loaded = await loadVerbSetupInput(db, input);
  if (
    !loaded ||
    !isVerbEligibleForConjugation(loaded.verb.highestSrsStageReached)
  ) {
    throw new LessonError("LESSON_ITEM_NOT_ELIGIBLE");
  }

  const item = resolveConjugationItems(loaded.input).find(
    (candidate) => candidate.tenseCode === input.tenseCode,
  );
  if (!item) throw new LessonError("LESSON_ITEM_NOT_ELIGIBLE");
  return { config: loaded.input.config, verb: loaded.verb, item };
}

type ExerciseChoice = {
  kind: ConjugationExerciseKind;
  isSupplemental: boolean;
  stageBefore: StoredAttempt["stageBefore"];
};

/**
 * What exercise this item is practiced with now. A graded one is dictated by
 * the item's stage — the browser does not choose it. Only a Mastered item may
 * be practiced with a chosen exercise, and then it is supplemental.
 */
function chooseExercise(
  item: ResolvedConjugationItem,
  supplementalKind: ConjugationExerciseKind | undefined,
): ExerciseChoice {
  if (supplementalKind !== undefined) {
    const available =
      supplementalKind === "chart" || item.sentenceKinds.has(supplementalKind);
    if (item.state !== "mastered" || !available) {
      throw new LessonError("LESSON_ITEM_NOT_ELIGIBLE");
    }
    return {
      kind: supplementalKind,
      isSupplemental: true,
      stageBefore: "mastered",
    };
  }
  if (item.state === "new" && item.lessonStanding === "done") {
    return { kind: "chart", isSupplemental: false, stageBefore: "stage_1" };
  }
  if (item.state === "reviewable" && item.stage) {
    const kind = exerciseKindForStage(item.stage);
    if (kind) {
      return { kind, isSupplemental: false, stageBefore: item.stage };
    }
  }
  throw new LessonError("LESSON_ITEM_NOT_ELIGIBLE");
}

/* -------------------------------------------------------------------------- */
/* Grading material                                                           */
/* -------------------------------------------------------------------------- */

type GradingMaterial = {
  /** Every answer that counts for a subject: the form first, then its variations. */
  accepted: Map<string, string[]>;
  /** The form shown after a miss. */
  expected: Map<string, string>;
  /** Sentence exercises: the sentence given for each subject. */
  sentences: Map<string, PublishedSentence>;
};

/**
 * What the exercise is graded against, read now: the published chart, or the
 * very sentences the exercise began with. If any of it has been withdrawn since,
 * the exercise cannot be graded — `CURRICULUM_VALIDATION_FAILED` — and nobody is
 * ever marked right or wrong against content that is no longer approved.
 */
async function loadGradingMaterial(
  db: DbClient,
  config: ConjugationLanguageConfig,
  attempt: StoredAttempt,
): Promise<GradingMaterial> {
  const material: GradingMaterial = {
    accepted: new Map(),
    expected: new Map(),
    sentences: new Map(),
  };
  const subjectCodes = config.subjects.map((subject) => subject.code);

  if (attempt.kind === "chart") {
    const forms = await getPublishedConjugationForms(db, {
      languageId: attempt.languageId,
      learningItemId: attempt.learningItemId,
      tenseCode: attempt.tenseCode,
      requiredSubjectCodes: subjectCodes,
    });
    if (!forms) throw new LessonError("CURRICULUM_VALIDATION_FAILED");
    for (const subject of subjectCodes) {
      const entry = forms.forms[subject];
      if (!entry) throw new LessonError("CURRICULUM_VALIDATION_FAILED");
      material.expected.set(subject, entry.form);
      material.accepted.set(subject, [entry.form, ...entry.acceptedVariations]);
    }
    return material;
  }

  const prompts = attempt.prompts ?? [];
  const sentences = await getPublishedSentencesByIds(db, {
    languageId: attempt.languageId,
    ids: prompts.map((prompt) => prompt.sentenceId),
  });
  const byId = new Map(sentences.map((sentence) => [sentence.id, sentence]));
  for (const subject of subjectCodes) {
    const prompt = prompts.find(
      (candidate) => candidate.subjectCode === subject,
    );
    const sentence = prompt ? byId.get(prompt.sentenceId) : undefined;
    if (!sentence || sentence.kind !== attempt.kind) {
      throw new LessonError("CURRICULUM_VALIDATION_FAILED");
    }
    material.sentences.set(subject, sentence);
    material.expected.set(subject, sentence.answer);
    material.accepted.set(subject, [
      sentence.answer,
      ...sentence.acceptedVariations,
    ]);
  }
  return material;
}

async function loadView(
  db: DbClient,
  {
    config,
    verb,
    attempt,
    now,
  }: {
    config: ConjugationLanguageConfig;
    verb: ConjugationVerbCandidate;
    attempt: StoredAttempt;
    now: Date;
  },
): Promise<ConjugationExerciseView> {
  const [answers, material] = await Promise.all([
    listAnswers(db, attempt.id),
    loadGradingMaterial(db, config, attempt),
  ]);
  return buildExerciseView({
    config,
    tenseCode: attempt.tenseCode,
    verb,
    attempt,
    answers,
    expected: material.expected,
    sentences: material.sentences,
    now,
  });
}

/* -------------------------------------------------------------------------- */
/* Start                                                                      */
/* -------------------------------------------------------------------------- */

export type StartConjugationExerciseInput = LearnerScope & {
  learningItemId: string;
  tenseCode: string;
  /** Practice of a Mastered item only: which exercise the learner chose. A graded exercise is never chosen by the browser. */
  supplementalKind?: ConjugationExerciseKind;
  now: Date;
  /** For tests: the source of randomness for choosing sentences. */
  random?: () => number;
};

/**
 * An unfinished exercise is picked up again only if it is the same exercise,
 * for the same stage, left within a day — and, for sentences, only if every
 * sentence it began with is still published.
 */
function isResumable(
  attempt: StoredAttempt,
  choice: ExerciseChoice,
  now: Date,
): boolean {
  return (
    attempt.kind === choice.kind &&
    attempt.isSupplemental === choice.isSupplemental &&
    attempt.stageBefore === choice.stageBefore &&
    now.getTime() - attempt.updatedAt.getTime() <= CONJUGATION_ATTEMPT_RESUME_MS
  );
}

/**
 * Begins the exercise this item is due, or carries on where the learner left
 * it. Eligibility is re-derived here from the learner's own data (the same
 * rules as the setup page), the sentences are chosen here, and the exercise is
 * recorded before anything is sent back — so a refreshed page finds the same
 * exercise with the same sentences and whatever answers were already given.
 */
export async function startConjugationExercise(
  db: DbClient,
  input: StartConjugationExerciseInput,
): Promise<ConjugationExerciseView> {
  const { config, verb, item } = await resolveTarget(db, input);
  const choice = chooseExercise(item, input.supplementalKind);
  const subjectCodes = config.subjects.map((subject) => subject.code);

  return db.transaction(async (tx) => {
    const scope = {
      userId: input.userId,
      learningItemId: verb.learningItemId,
      tenseCode: input.tenseCode,
    };
    let attempt = await lockOpenAttempt(tx, scope);

    if (attempt && !isResumable(attempt, choice, input.now)) {
      await deleteAttempt(tx, attempt.id);
      attempt = null;
    }
    if (attempt) {
      try {
        await loadGradingMaterial(tx, config, attempt);
      } catch (error) {
        // Content it began with has been withdrawn: start it afresh.
        if (!(error instanceof LessonError)) throw error;
        await deleteAttempt(tx, attempt.id);
        attempt = null;
      }
    }

    if (!attempt) {
      let prompts = null;
      if (choice.kind !== "chart") {
        const [candidates, lastShown] = await Promise.all([
          listUsableSentences(tx, {
            userId: input.userId,
            languageId: input.languageId,
            learningItemId: verb.learningItemId,
            tenseCode: input.tenseCode,
            kind: choice.kind,
          }),
          getLastShownSentenceIds(tx, { ...scope, kind: choice.kind }),
        ]);
        prompts = chooseSentenceSet({
          subjects: subjectCodes,
          candidates,
          lastShown,
          random: input.random,
        });
        if (!prompts) throw new LessonError("CURRICULUM_VALIDATION_FAILED");
      }
      attempt = await insertAttempt(tx, {
        userId: input.userId,
        languageId: input.languageId,
        learningItemId: verb.learningItemId,
        tenseCode: input.tenseCode,
        kind: choice.kind,
        isSupplemental: choice.isSupplemental,
        stageBefore: choice.stageBefore,
        prompts,
        now: input.now,
      });
      // Another tab began it first: carry on with that one.
      attempt ??= await lockOpenAttempt(tx, scope);
      if (!attempt) throw new LessonError("LESSON_STATE_INVALID");
    }

    return loadView(tx, { config, verb, attempt, now: input.now });
  });
}

/* -------------------------------------------------------------------------- */
/* Answer                                                                     */
/* -------------------------------------------------------------------------- */

export type SubmitConjugationExerciseAnswersInput = LearnerScope & {
  attemptId: string;
  answers: SubmittedAnswer[];
  now: Date;
};

/**
 * Grades and records answers, and finishes the exercise in the same
 * transaction as the answer that completes it.
 *
 * **Idempotent without a key.** The browser names the try it is making; a try
 * already on record is reported again and never recorded twice, so a retry or a
 * double click cannot count as a second mistake. The exercise row is locked for
 * the whole transaction, so two submissions take turns, and the one that
 * records the last right answer is the only one that can finish it.
 *
 * **One stage change.** Finishing writes the item's new stage and due date once
 * (`resolveExerciseOutcome`); supplemental practice finishes without writing
 * any progress, so a mistake there can never take mastery away.
 */
export async function submitConjugationExerciseAnswers(
  db: DbClient,
  input: SubmitConjugationExerciseAnswersInput,
): Promise<ConjugationExerciseSubmitResult> {
  return withTrace(
    "conjugation_exercise.transaction",
    () =>
      db.transaction(async (tx) => {
        const feature = await getConjugationFeatureState(tx, input);
        if (!feature?.unlock.isUnlocked) {
          throw new LessonError("LESSON_ITEM_NOT_ELIGIBLE");
        }
        const { config } = feature;
        const subjectCodes = config.subjects.map((subject) => subject.code);

        const attempt = await lockAttemptForUser(tx, {
          attemptId: input.attemptId,
          userId: input.userId,
        });
        if (!attempt || attempt.languageId !== input.languageId) {
          throw new LessonError("LESSON_STATE_INVALID");
        }
        if (
          attempt.status === "in_progress" &&
          input.now.getTime() - attempt.updatedAt.getTime() >
            CONJUGATION_ATTEMPT_RESUME_MS
        ) {
          throw new LessonError("LESSON_STATE_EXPIRED");
        }

        const verb = await getVerbCandidate(
          tx,
          verbScopeOf(input, config),
          attempt.learningItemId,
        );
        if (!verb) throw new LessonError("LESSON_ITEM_NOT_ELIGIBLE");

        const stored = await listAnswers(tx, attempt.id);
        const before = deriveAttemptProgress(subjectCodes, stored);
        const plan = planAnswerRecording(subjectCodes, before, input.answers);
        if (!plan.ok) throw new LessonError("LESSON_STATE_INVALID");
        // A finished exercise takes no more answers; it can only be asked about again.
        if (attempt.status === "finished" && plan.fresh.length > 0) {
          throw new LessonError("LESSON_STATE_INVALID");
        }

        const material = await loadGradingMaterial(tx, config, attempt);
        const toRecord = [];
        let sequence = stored.length;
        for (const submitted of plan.fresh) {
          // A sentence cell left empty does nothing; a chart cell left empty
          // is a miss, so the learner can see the form they did not know.
          if (attempt.kind !== "chart" && submitted.answer.trim() === "") {
            continue;
          }
          sequence += 1;
          toRecord.push({
            sequence,
            subjectCode: submitted.subjectCode,
            tryNumber: submitted.tryNumber,
            answer: submitted.answer.slice(0, CONJUGATION_ANSWER_MAX_LENGTH),
            isCorrect: gradeLessonQuizAnswer({
              answer: submitted.answer,
              acceptedForms: material.accepted.get(submitted.subjectCode) ?? [],
            }).isCorrect,
            answeredAt: input.now,
          });
        }
        const written = await insertAnswers(tx, attempt.id, toRecord);
        const answers = [...stored, ...written];
        const after = deriveAttemptProgress(subjectCodes, answers);

        let current = attempt;
        if (attempt.status === "in_progress") {
          if (after.isComplete) {
            await finishExercise(tx, {
              attempt,
              isClean: after.isClean,
              now: input.now,
            });
            const finished = await lockAttemptForUser(tx, {
              attemptId: attempt.id,
              userId: input.userId,
            });
            if (!finished) throw new LessonError("LESSON_STATE_INVALID");
            current = finished;

            // Safe identifiers and counts only — never an answer.
            logger.info({
              event: "conjugation_exercise.finished",
              userId: input.userId,
              languageId: input.languageId,
              tenseCode: attempt.tenseCode,
              kind: attempt.kind,
              isSupplemental: attempt.isSupplemental,
              isClean: after.isClean,
              stageBefore: attempt.stageBefore,
              stageAfter: finished.stageAfter,
            });
            markOperationCommitted();
          } else if (written.length > 0) {
            await touchAttempt(tx, attempt.id, input.now);
          }
        }

        // What happened to each answer the browser sent, in the order it sent them.
        const results = input.answers.flatMap((submitted) => {
          const row = answers.find(
            (answer) =>
              answer.subjectCode === submitted.subjectCode &&
              answer.tryNumber === submitted.tryNumber,
          );
          return row
            ? [
                {
                  subjectCode: row.subjectCode,
                  tryNumber: row.tryNumber,
                  isCorrect: row.isCorrect,
                  entered: row.answer,
                  expected: row.isCorrect
                    ? null
                    : (material.expected.get(row.subjectCode) ?? null),
                },
              ]
            : [];
        });

        return {
          exercise: buildExerciseView({
            config,
            tenseCode: current.tenseCode,
            verb,
            attempt: current,
            answers,
            expected: material.expected,
            sentences: material.sentences,
            now: input.now,
          }),
          results,
        };
      }),
    {
      level: "info",
      fields: { userId: input.userId, languageId: input.languageId },
    },
  );
}

async function finishExercise(
  tx: DbClient,
  {
    attempt,
    isClean,
    now,
  }: { attempt: StoredAttempt; isClean: boolean; now: Date },
): Promise<void> {
  if (attempt.isSupplemental) {
    await finishAttempt(tx, attempt.id, {
      isClean,
      stageAfter: null,
      nextReviewAt: null,
      now,
    });
    return;
  }

  // A graded exercise is for a stage an item can be at; Mastered is only ever supplemental.
  if (attempt.stageBefore === "mastered") {
    throw new LessonError("LESSON_STATE_INVALID");
  }
  const stageBefore: ConjugationGradedStage = attempt.stageBefore;
  const outcome = resolveExerciseOutcome({ stageBefore, isClean, now });

  // Mastered is permanent: whatever else happened, never move an item off it.
  const current = await getConjugationProgress(tx, {
    userId: attempt.userId,
    learningItemId: attempt.learningItemId,
    tenseCode: attempt.tenseCode,
  });
  if (current?.stage === "mastered") {
    await finishAttempt(tx, attempt.id, {
      isClean,
      stageAfter: null,
      nextReviewAt: null,
      now,
    });
    return;
  }

  await upsertConjugationProgress(tx, {
    userId: attempt.userId,
    languageId: attempt.languageId,
    learningItemId: attempt.learningItemId,
    tenseCode: attempt.tenseCode,
    stage: outcome.stageAfter,
    nextReviewAt: outcome.nextReviewAt,
    now,
  });
  await finishAttempt(tx, attempt.id, {
    isClean,
    stageAfter: outcome.stageAfter,
    nextReviewAt: outcome.nextReviewAt,
    now,
  });
}

/* -------------------------------------------------------------------------- */
/* Session                                                                    */
/* -------------------------------------------------------------------------- */

function toStepView(
  step: ConjugationSessionStep,
  setup: {
    config: ConjugationLanguageConfig;
    verbs: readonly ConjugationVerbCandidate[];
  },
): ConjugationSessionStepView | null {
  const verb = setup.verbs.find(
    (candidate) => candidate.learningItemId === step.learningItemId,
  );
  const tense = setup.config.tenses.find(
    (candidate) => candidate.code === step.tenseCode,
  );
  if (!verb || !tense) return null;
  return {
    stepId: step.stepId,
    learningItemId: step.learningItemId,
    tenseCode: step.tenseCode,
    kind: step.kind,
    isSupplemental: step.isSupplemental,
    infinitive: verb.infinitive,
    meaning: verb.meaning,
    tenseLabel: tense.label,
    stageLabel: step.isSupplemental
      ? "Mastered · supplemental practice"
      : CONJUGATION_STAGE_LABELS[stageForExerciseKind(step.kind)],
  };
}

/**
 * What a visit to the session address finds: the first lesson still ahead, or —
 * once none is — the session's exercises, or nothing to do. One read of the
 * learner's data serves both; the exercises are exactly the ones the setup
 * page's preview counted (`planConjugationExerciseSession`), chosen again here
 * from the learner's own data: a URL can only choose filters, never an exercise.
 */
export async function startConjugationSession(
  db: DbClient,
  input: StartConjugationLessonSessionInput,
): Promise<ConjugationSessionStartResult> {
  const data = await loadConjugationSetupInput(db, {
    userId: input.userId,
    languageId: input.languageId,
    includeNsfw: input.includeNsfw,
    params: input.params,
  });
  if (data.status !== "ready") {
    return { kind: "unavailable", reason: data.status };
  }

  const lesson = await startLessonFromSetupInput(db, data.input, input);
  if (lesson.kind !== "empty") return lesson;

  const steps = planConjugationExerciseSession(data.input).flatMap((step) => {
    const view = toStepView(step, data.input);
    return view ? [view] : [];
  });
  if (steps.length === 0) return { kind: "empty" };

  const session: ConjugationExerciseSessionView = {
    sessionId: input.sessionId ?? crypto.randomUUID(),
    languageCode: data.input.config.languageCode,
    characterHelpers: [...getCharacterHelpers(data.input.config.languageCode)],
    steps,
  };
  return { kind: "exercises", ...session };
}

/**
 * Logs that a session reached its summary (the Practice hub's "this week"
 * activity). Only exercises the learner has genuinely finished can be claimed,
 * and one session id is one row however many times the summary is submitted.
 */
export async function recordConjugationSession(
  db: DbClient,
  input: LearnerScope & {
    sessionId: string;
    attemptIds: string[];
    now: Date;
  },
): Promise<{ recorded: boolean }> {
  const attemptIds = [...new Set(input.attemptIds)];
  const finished = await countFinishedAttempts(db, {
    userId: input.userId,
    languageId: input.languageId,
    attemptIds,
  });
  if (attemptIds.length === 0 || finished !== attemptIds.length) {
    throw new LessonError("LESSON_STATE_INVALID");
  }
  const recorded = await insertConjugationPracticeSession(db, {
    userId: input.userId,
    languageId: input.languageId,
    sourceSessionId: input.sessionId,
    completedAt: input.now,
  });
  return { recorded };
}
