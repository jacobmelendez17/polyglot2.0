import {
  getStageIndex,
  isStageAtLeast,
  SRS_STAGE_ORDER,
  type SrsStage,
} from "@/domains/srs";

import {
  CONJUGATION_MINIMUM_VERB_STAGE,
  CONJUGATION_UNLOCK_REQUIRED_VERBS,
} from "./conjugation-config";
import type {
  ConjugationItemState,
  ConjugationLessonStanding,
  ConjugationProgressEntry,
  ConjugationUnlockSummary,
} from "./conjugation-types";

/**
 * Every core SRS stage at or above the minimum, for the SQL `IN` list. Built
 * from `SRS_STAGE_ORDER` and never from enum ordinal position
 * (architecture.md's invariant).
 */
export function getConjugationQualifyingStages(): SrsStage[] {
  return SRS_STAGE_ORDER.slice(getStageIndex(CONJUGATION_MINIMUM_VERB_STAGE));
}

/**
 * Whether a verb is eligible for conjugation practice (spec 28 §5.2).
 *
 * The input is the *highest* stage the learner ever reached, not the current
 * one. That is what makes "ordinary SRS demotion must not remove its
 * conjugation eligibility" true by construction: a review can only ever raise
 * `highest_srs_stage_reached`, so a verb that has qualified stays qualified
 * without anything having to remember that it did.
 */
export function isVerbEligibleForConjugation(
  highestSrsStageReached: SrsStage | null,
): boolean {
  return (
    highestSrsStageReached !== null &&
    isStageAtLeast(highestSrsStageReached, CONJUGATION_MINIMUM_VERB_STAGE)
  );
}

export function summarizeConjugationUnlock(
  qualifyingVerbCount: number,
  requiredVerbCount: number = CONJUGATION_UNLOCK_REQUIRED_VERBS,
): ConjugationUnlockSummary {
  return {
    qualifyingVerbCount,
    requiredVerbCount,
    isUnlocked: qualifyingVerbCount >= requiredVerbCount,
  };
}

/**
 * The state of one verb in one tense. The order of the checks is the
 * semantics:
 *
 * 1. A verb below Familiar 1 is locked, whatever else exists for it.
 * 2. Mastery is a fact about the learner and survives content being withdrawn
 *    later, so it is reported even when nothing can be practiced.
 * 3. With no published content the item is unavailable — never offered, and
 *    never advanced, with whatever progress the learner has (spec 28 §16.5).
 * 4. An item the learner has not started is new only once the lesson that
 *    teaches it can be taken or has been (spec 28 §8: a lesson comes before
 *    first practice). With no published lesson and none completed it is
 *    unavailable, for the same reason as a missing form: nothing approved to
 *    show. The lesson never gates an item already in the progression — that
 *    learner has been past the gate.
 * 5. Otherwise it is in the progression (due or scheduled) or brand new.
 * 6. An item that is due but whose stage asks for an exercise with no
 *    published content (sentences for Stage 2 or 3) is `waiting`: it stays at
 *    its stage, is never skipped or mastered for want of content, and is
 *    practiced as soon as the content exists. An item still scheduled is simply
 *    scheduled — it is not due, so nothing is waiting yet.
 *
 * A stage-1/2/3 item with no `nextReviewAt` is treated as due: nothing has
 * told it to wait, and a review that can never be due would be unreachable.
 */
export function resolveConjugationItemState({
  isVerbEligible,
  hasContent,
  lesson,
  progress,
  now,
  nextExerciseAvailable = true,
}: {
  isVerbEligible: boolean;
  hasContent: boolean;
  lesson: ConjugationLessonStanding;
  progress: Pick<ConjugationProgressEntry, "stage" | "nextReviewAt"> | null;
  now: Date;
  /** Whether the exercise this item's stage asks for has published content. The chart always does once `hasContent` is true. */
  nextExerciseAvailable?: boolean;
}): ConjugationItemState {
  if (!isVerbEligible) return "locked";
  if (progress?.stage === "mastered") return "mastered";
  if (!hasContent) return "unavailable";
  if (!progress) return lesson === "not_ready" ? "unavailable" : "new";
  if (
    progress.nextReviewAt !== null &&
    progress.nextReviewAt.getTime() > now.getTime()
  ) {
    return "scheduled";
  }
  return nextExerciseAvailable ? "reviewable" : "waiting";
}
