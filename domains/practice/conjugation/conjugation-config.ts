import { SRS_STAGE_LABELS } from "@/domains/srs";
import type { SrsStage } from "@/domains/srs";

import type {
  ConjugationSessionMode,
  ConjugationStage,
} from "./conjugation-types";

/**
 * Grammar Practice configuration (spec 28 §5). Centralized so nothing in the UI
 * restates a threshold — the same rule as `LEVEL_UNLOCK_RATIO`.
 */

/** Distinct verbs that must reach the minimum stage before Grammar Practice opens (spec 28 §5.1: "at least seven distinct verbs"). */
export const CONJUGATION_UNLOCK_REQUIRED_VERBS = 7;

/**
 * The core SRS stage a verb must have reached, for the feature unlock and for
 * the verb's own eligibility alike (spec 28 §5.1, §5.2: "Familiar 1 or higher").
 *
 * Deliberately not an alias of `LEVEL_UNLOCK_MINIMUM_STAGE`. The two happen to
 * be the same stage today, but they are separate product rules, and changing
 * how levels unlock must not silently move this one.
 */
export const CONJUGATION_MINIMUM_VERB_STAGE: SrsStage = "familiar_1";

export const CONJUGATION_SETUP_HREF = "/practice/conjugation";

/** Where a session's lessons are taken (spec 28 §8). It sits in the focus layout: one lesson, nothing else on the screen. */
export const CONJUGATION_SESSION_HREF = `${CONJUGATION_SETUP_HREF}/session`;

/** Where a lesson the learner has already completed is read again; one segment more names the lesson. */
export const CONJUGATION_LESSON_HREF = `${CONJUGATION_SETUP_HREF}/lessons`;

/** The most verbs the setup list reads. The unlock count is exact regardless; this only bounds the list. */
export const CONJUGATION_VERB_LIST_LIMIT = 200;

/** The most ticked verbs one URL may carry, so a hand-built query string cannot ask for an unbounded selection. */
export const CONJUGATION_MAX_SELECTED_VERBS = 200;

/** The mode shown first (the first one spec 28 §7.2 lists). A low-risk, reversible UI default, not a product rule. */
export const DEFAULT_CONJUGATION_MODE: ConjugationSessionMode = "new";

export const CONJUGATION_MODE_DEFINITIONS: Record<
  ConjugationSessionMode,
  { label: string; description: string }
> = {
  new: {
    label: "New items",
    description: "Verbs and tenses you haven't started yet.",
  },
  review: {
    label: "Review items",
    description: "Conjugations that are due for review.",
  },
  specific: {
    label: "Specific items",
    description: "Choose the verbs yourself.",
  },
  mixed: {
    label: "Mixed practice",
    description: "New items and reviews together.",
  },
  mastered: {
    label: "Mastered practice",
    description: "Extra practice on conjugations you've mastered.",
  },
};

/**
 * How a stage is worded to a learner. These are the words spec 28 itself uses
 * in its examples (§6, §15.2, §18), kept in one place so they can be replaced
 * wholesale: the learner-facing stage names, and any language-specific labels,
 * are still an open decision (§23, "Stage labels"). Treat them as provisional.
 */
export const CONJUGATION_STAGE_LABELS: Record<ConjugationStage, string> = {
  stage_1: "Stage 1",
  stage_2: "Stage 2",
  stage_3: "Stage 3",
  mastered: "Mastered",
};

const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
] as const;

/** Spec 28 §5.1's own wording for the unlock requirement, built from the configured numbers so it can never disagree with the rule. */
export function describeConjugationUnlockRequirement(
  requiredVerbCount: number = CONJUGATION_UNLOCK_REQUIRED_VERBS,
  minimumStage: SrsStage = CONJUGATION_MINIMUM_VERB_STAGE,
): string {
  const count = NUMBER_WORDS[requiredVerbCount] ?? String(requiredVerbCount);
  const noun = requiredVerbCount === 1 ? "verb" : "verbs";
  return `Reach ${SRS_STAGE_LABELS[minimumStage]} with ${count} ${noun} to unlock conjugation practice.`;
}
