import type {
  ConjugationExerciseKind,
  ConjugationStage,
} from "./conjugation-types";

/**
 * The Grammar Practice schedule (spec 28 §9, §23 "SRS intervals", owner
 * decision 2026-12-15): one table, so nothing else restates a number.
 *
 * A stage is the exercise a learner does next. A **clean** exercise — every
 * subject right on its first try — moves the item up one stage and waits;
 * anything less moves it down one (Stage 1 stays Stage 1) and brings it back
 * soon. One clean exercise is enough to advance.
 *
 * | Result            | From Stage 1   | From Stage 2   | From Stage 3        |
 * | ----------------- | -------------- | -------------- | ------------------- |
 * | Clean             | Stage 2, 1 day | Stage 3, 3 days | Mastered, no review |
 * | Missed on a try   | Stage 1, 4 h   | Stage 1, 4 h   | Stage 2, 8 h        |
 *
 * A **new** item is at Stage 1 before its first chart, so its first chart is
 * graded as Stage 1 and the item enters the progression with the result.
 * Mastered is permanent: it has no review and a later mistake in supplemental
 * practice never moves it.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** A stage an exercise can be graded at: every stage but Mastered. */
export type ConjugationGradedStage = Exclude<ConjugationStage, "mastered">;

type ScheduleMove = {
  stage: ConjugationStage;
  /** How long until the item is due again; `null` when nothing is scheduled (Mastered). */
  delayMs: number | null;
};

export const CONJUGATION_SCHEDULE: {
  clean: Record<ConjugationGradedStage, ScheduleMove>;
  missed: Record<ConjugationGradedStage, ScheduleMove>;
} = {
  clean: {
    stage_1: { stage: "stage_2", delayMs: DAY_MS },
    stage_2: { stage: "stage_3", delayMs: 3 * DAY_MS },
    stage_3: { stage: "mastered", delayMs: null },
  },
  missed: {
    stage_1: { stage: "stage_1", delayMs: 4 * HOUR_MS },
    stage_2: { stage: "stage_1", delayMs: 4 * HOUR_MS },
    stage_3: { stage: "stage_2", delayMs: 8 * HOUR_MS },
  },
};

/** Which exercise each stage asks for (spec 28 §9). Mastered asks for none: it is practiced only as a supplement. */
const STAGE_EXERCISE: Record<ConjugationGradedStage, ConjugationExerciseKind> =
  {
    stage_1: "chart",
    stage_2: "simple",
    stage_3: "complex",
  };

export function exerciseKindForStage(
  stage: ConjugationStage,
): ConjugationExerciseKind | null {
  return stage === "mastered" ? null : STAGE_EXERCISE[stage];
}

/** The stage a graded exercise of this kind is for — the inverse of {@link exerciseKindForStage}. */
export function stageForExerciseKind(
  kind: ConjugationExerciseKind,
): ConjugationGradedStage {
  return kind === "chart"
    ? "stage_1"
    : kind === "simple"
      ? "stage_2"
      : "stage_3";
}

export type ExerciseOutcome = {
  stageAfter: ConjugationStage;
  /** When the item is next due; `null` for Mastered. */
  nextReviewAt: Date | null;
  direction: "advanced" | "held" | "dropped";
};

const STAGE_RANK: Record<ConjugationStage, number> = {
  stage_1: 1,
  stage_2: 2,
  stage_3: 3,
  mastered: 4,
};

/** How an exercise moved an item: up, down, or not at all. */
export function describeStageMove(
  before: ConjugationStage,
  after: ConjugationStage,
): ExerciseOutcome["direction"] {
  const difference = STAGE_RANK[after] - STAGE_RANK[before];
  return difference > 0 ? "advanced" : difference < 0 ? "dropped" : "held";
}

/**
 * Where a finished exercise leaves the item. `now` is the moment it was
 * finished — the learner's own clock, so a sandbox persona schedules on its
 * simulated time like every other review.
 */
export function resolveExerciseOutcome({
  stageBefore,
  isClean,
  now,
}: {
  stageBefore: ConjugationGradedStage;
  isClean: boolean;
  now: Date;
}): ExerciseOutcome {
  const move = (
    isClean ? CONJUGATION_SCHEDULE.clean : CONJUGATION_SCHEDULE.missed
  )[stageBefore];
  return {
    stageAfter: move.stage,
    nextReviewAt:
      move.delayMs === null ? null : new Date(now.getTime() + move.delayMs),
    direction: describeStageMove(stageBefore, move.stage),
  };
}
