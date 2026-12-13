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
 * 4. Otherwise it is in the progression (due or scheduled) or brand new.
 *
 * A stage-1/2/3 item with no `nextReviewAt` is treated as due: nothing has
 * told it to wait, and a review that can never be due would be unreachable.
 */
export function resolveConjugationItemState({
  isVerbEligible,
  hasContent,
  progress,
  now,
}: {
  isVerbEligible: boolean;
  hasContent: boolean;
  progress: Pick<ConjugationProgressEntry, "stage" | "nextReviewAt"> | null;
  now: Date;
}): ConjugationItemState {
  if (!isVerbEligible) return "locked";
  if (progress?.stage === "mastered") return "mastered";
  if (!hasContent) return "unavailable";
  if (!progress) return "new";
  return progress.nextReviewAt !== null &&
    progress.nextReviewAt.getTime() > now.getTime()
    ? "scheduled"
    : "reviewable";
}
