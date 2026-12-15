import type { SrsStage } from "@/domains/srs";

/**
 * Hand-typed unions that mirror the `conjugation_stage` and
 * `conjugation_classification` database enums (`db/schema/conjugation.ts`),
 * the same way `PRACTICE_TYPES` mirrors `practice_type`: this module is
 * client-safe and must not import the schema. The repository assigns database
 * rows to these types, so a value added to an enum but not here fails to
 * compile there.
 */
export const CONJUGATION_STAGES = [
  "stage_1",
  "stage_2",
  "stage_3",
  "mastered",
] as const;
export type ConjugationStage = (typeof CONJUGATION_STAGES)[number];

export type ConjugationClassification = "regular" | "irregular";

/** The five session modes of spec 28 §7.2, in the order the spec lists them. */
export const CONJUGATION_SESSION_MODES = [
  "new",
  "review",
  "specific",
  "mixed",
  "mastered",
] as const;
export type ConjugationSessionMode = (typeof CONJUGATION_SESSION_MODES)[number];

/** Spec 28 §7.3: regular verbs only, irregular verbs only, or all verb types. */
export const CONJUGATION_TYPE_FILTERS = [
  "all",
  "regular",
  "irregular",
] as const;
export type ConjugationTypeFilter = (typeof CONJUGATION_TYPE_FILTERS)[number];

/** The tense filter's "every configured tense" value. A real tense code can never equal it. */
export const ALL_TENSES = "all";

/**
 * Where one verb in one tense stands for a learner. Spec 28 §7.3 requires the
 * interface to distinguish "unavailable, locked, new, reviewable, and
 * mastered"; `scheduled` is the sixth, unavoidable state — in the progression
 * but not due yet — which would otherwise have to be mislabeled as one of the
 * five.
 */
export type ConjugationItemState =
  /** The verb has not reached Familiar 1 yet (spec 28 §5.2). */
  | "locked"
  /** The verb is eligible but has no published practice content for this tense. */
  | "unavailable"
  /** Eligible, has content, and has not entered the progression. */
  | "new"
  /** In the progression and due for review. */
  | "reviewable"
  /** In the progression, not due yet. */
  | "scheduled"
  /** Completed all three stages. */
  | "mastered";

/**
 * Where a learner stands with the lesson an item needs before its first
 * practice (spec 28 §8): the shared lesson for a regular pattern, or the verb's
 * own lesson for an irregular one.
 */
export type ConjugationLessonStanding =
  /** A published lesson the learner has not completed yet. */
  | "needed"
  /** The learner has completed it. It stays done even if the lesson is later withdrawn: they were taught it. */
  | "done"
  /** No published lesson teaches this item (none written, not published, or withdrawn), and the learner has not completed one. */
  | "not_ready";

/** One published verb in a learner's unlocked levels, with how far they have taken it in core vocabulary SRS. */
export type ConjugationVerbCandidate = {
  learningItemId: string;
  infinitive: string;
  meaning: string;
  levelNumber: number;
  /** The highest core SRS stage ever reached (it never moves backwards on a review), or `null` when the learner has not enrolled the word. */
  highestSrsStageReached: SrsStage | null;
};

/** One learner's conjugation progress for one verb and tense. */
export type ConjugationProgressEntry = {
  learningItemId: string;
  tenseCode: string;
  stage: ConjugationStage;
  nextReviewAt: Date | null;
};

/** One verb and tense that has complete, published content. */
export type ConjugationContentEntry = {
  learningItemId: string;
  tenseCode: string;
  classification: ConjugationClassification;
};

/** Grammar Practice's feature-wide unlock (spec 28 §5.1). */
export type ConjugationUnlockSummary = {
  /** Verbs at Familiar 1 or higher, counted exactly and scoped to the active language. */
  qualifyingVerbCount: number;
  requiredVerbCount: number;
  isUnlocked: boolean;
};

/** What the learner asked for in the URL, validated but not yet checked against their own data. */
export type ConjugationSetupParams = {
  mode: ConjugationSessionMode;
  /** A tense code, or `ALL_TENSES`. Whether the language has that tense is checked by the view builder. */
  tense: string;
  type: ConjugationTypeFilter;
  /** The verbs ticked in Specific mode: UUIDs, lower-cased, de-duplicated, in the order given. */
  verbIds: string[];
};

export type ConjugationItemView = {
  tenseCode: string;
  tenseLabel: string;
  state: ConjugationItemState;
  /** The learner's stage, for an item in the progression. Spec 28's own wording; the learner-facing labels are an open decision (§23). */
  stage: ConjugationStage | null;
  /** From the published content. `null` when there is none, so a verb without content is never labeled regular or irregular. */
  classification: ConjugationClassification | null;
  /** "in 3 days" — only for a scheduled item. */
  nextReviewLabel: string | null;
  /**
   * For a new item only: whether its lesson is still ahead (`needed`) or done.
   * `null` for every other state — an item already in the progression, or one
   * that cannot be started, has no lesson standing worth showing.
   */
  lesson: "needed" | "done" | null;
};

export type ConjugationVerbRowView = {
  learningItemId: string;
  infinitive: string;
  meaning: string;
  levelNumber: number;
  isEligible: boolean;
  /** Why a locked verb is locked and what unlocks it. `null` once eligible. */
  lockedReason: string | null;
  /** One entry per tense the current filters show. */
  items: ConjugationItemView[];
  /** Specific mode only: whether the verb can be ticked — it has something to practice now. */
  isSelectable: boolean;
  isSelected: boolean;
};

/** The overview's counts, always over every listed verb and every tense — filters never change them. */
export type ConjugationOverviewView = {
  /** Listed verbs that have reached Familiar 1. */
  eligibleVerbCount: number;
  listedVerbCount: number;
  newCount: number;
  reviewCount: number;
  scheduledCount: number;
  lockedCount: number;
  masteredCount: number;
  tenseLabels: string[];
  /** Mastered over everything in or ready for the progression, as a whole percent. `null` when there is nothing to measure yet. */
  overallProgressPercent: number | null;
  trackedCount: number;
};

export type ConjugationModeOptionView = {
  mode: ConjugationSessionMode;
  label: string;
  description: string;
  /** What the mode would practice under the current tense and type filters. `null` for Specific, which depends on a selection. */
  count: number | null;
  href: string;
  isActive: boolean;
};

export type ConjugationFilterOptionView = {
  value: string;
  label: string;
  href: string;
  isActive: boolean;
};

export type ConjugationSessionPreviewView = {
  newCount: number;
  reviewCount: number;
  masteredCount: number;
  totalCount: number;
  verbCount: number;
  /** One plain sentence: what the session would contain, or why there is nothing to practice. */
  summary: string;
  /** How many lessons the session would begin with: one per pattern or irregular verb among its new items that the learner has not taken yet. */
  lessonCount: number;
  /**
   * Where Start goes, or `null` when there is nothing to start. Today a
   * session is its lessons: practice exercises are a later unit of spec 28, so
   * only a session with a lesson ahead can start. Exactly one of this and
   * `startUnavailableReason` is set.
   */
  startHref: string | null;
  /** Why Start is disabled; `null` when `startHref` is set. */
  startUnavailableReason: string | null;
};

/** A lesson the learner has completed and may read again (spec 28 §8: lessons "can be revisited"). */
export type ConjugationReplayLessonView = {
  /** The lesson's address in a URL: the regular group, or the verb's id. */
  key: string;
  tenseCode: string;
  /** "Regular -AR verbs · Present indicative". */
  title: string;
  href: string;
};

export type ConjugationReadyView = {
  status: "ready";
  unlock: ConjugationUnlockSummary;
  /** The filters as applied, after unknown values were dropped. */
  params: ConjugationSetupParams;
  overview: ConjugationOverviewView;
  modes: ConjugationModeOptionView[];
  tenseOptions: ConjugationFilterOptionView[];
  typeOptions: ConjugationFilterOptionView[];
  verbs: ConjugationVerbRowView[];
  /** The verb list was cut at its limit, so the overview counts cover the listed verbs only. */
  isVerbListTruncated: boolean;
  /** How many verbs the learner can see before filters. Distinguishes "no verbs" from "no verbs match". */
  unfilteredVerbCount: number;
  preview: ConjugationSessionPreviewView;
  /** Lessons the learner has completed and that are still published, to read again. Never filtered. */
  replayLessons: ConjugationReplayLessonView[];
};

export type ConjugationSetupView =
  /** The active language has no conjugation system configured. */
  | { status: "unsupported_language" }
  /** Fewer than the required number of verbs have reached Familiar 1. No verb, content or progress is read. */
  | { status: "locked"; unlock: ConjugationUnlockSummary }
  | ConjugationReadyView;
