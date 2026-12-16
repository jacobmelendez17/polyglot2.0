import { SRS_STAGE_LABELS } from "@/domains/srs";
import type { SrsStage } from "@/domains/srs";

import type {
  ConjugationExerciseKind,
  ConjugationMasteredExercise,
  ConjugationSessionMode,
  ConjugationSessionSize,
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
 * How a stage is worded to a learner (spec 28 §23 "Stage labels", owner
 * decision 2026-12-15): the stage number and the exercise it asks for, the same
 * for every language. Kept in one place so the words can be changed wholesale.
 */
export const CONJUGATION_STAGE_LABELS: Record<ConjugationStage, string> = {
  stage_1: "Stage 1 · Chart",
  stage_2: "Stage 2 · Simple sentences",
  stage_3: "Stage 3 · Complex sentences",
  mastered: "Mastered",
};

/** The exercises by name, for a step in a session and for the Mastered choice. */
export const CONJUGATION_EXERCISE_LABELS: Record<
  ConjugationExerciseKind,
  string
> = {
  chart: "Conjugation chart",
  simple: "Simple sentences",
  complex: "Complex sentences",
};

export const CONJUGATION_MASTERED_EXERCISE_LABELS: Record<
  ConjugationMasteredExercise,
  string
> = {
  chart: "Chart",
  simple: "Simple sentences",
  complex: "Complex sentences",
  all: "All three",
};

/** Items per session when the URL says nothing (spec 28 §23 "Session size", owner decision 2026-12-15). */
export const DEFAULT_CONJUGATION_SESSION_SIZE: ConjugationSessionSize = 10;

/** What Mastered items are practiced with when the learner has not chosen: the quickest of the three. */
export const DEFAULT_CONJUGATION_MASTERED_EXERCISE: ConjugationMasteredExercise =
  "chart";

/**
 * How long an exercise left halfway keeps its answers. Come back inside a day
 * and it carries on where it stopped; after that it starts again, so a stale
 * half-finished exercise cannot haunt an item for weeks.
 */
export const CONJUGATION_ATTEMPT_RESUME_MS = 24 * 60 * 60 * 1000;

/** The longest answer one cell takes. A conjugated form is a word or two; this only bounds a hostile payload. */
export const CONJUGATION_ANSWER_MAX_LENGTH = 200;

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
