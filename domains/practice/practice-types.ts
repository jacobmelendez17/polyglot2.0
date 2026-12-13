import type { ConjugationUnlockSummary } from "./conjugation/conjugation-types";

/**
 * Every practice activity a learner can complete. Mirrors the `practice_type`
 * database enum (`db/schema/practice.ts`); a value is added in both places.
 */
export const PRACTICE_TYPES = [
  "listening",
  "speaking",
  "stories",
  "sentences",
  "journal",
  "conjugation",
] as const;

export type PracticeType = (typeof PRACTICE_TYPES)[number];

/**
 * The four skill groves the Practice hub groups activities under. Conjugation
 * belongs to none of them — it is a Grammar drill and is presented on its own.
 */
export const PRACTICE_SKILLS = [
  "listening",
  "speaking",
  "reading",
  "writing",
] as const;

export type PracticeSkill = (typeof PRACTICE_SKILLS)[number];

export type PracticeSkillFilter = PracticeSkill | "all";

/**
 * What the hub knows about one learner's history with one practice type.
 * Aggregated by the repository so the hub never receives raw session rows.
 */
export type PracticeTypeActivity = {
  practiceType: PracticeType;
  /** Completed sessions inside the recent window (see `PRACTICE_ACTIVITY_WINDOW_DAYS`). */
  recentSessionCount: number;
  /** Completed sessions since midnight of the learner's current day, in their own timezone. */
  todaySessionCount: number;
  lastCompletedAt: Date;
};

/** A practice as the hub renders it. `href` is null until its route ships. */
export type PracticeCardView = {
  type: PracticeType;
  title: string;
  description: string;
  href: string | null;
  /** "2 days ago", or null when the learner has never completed this practice. */
  lastPracticedLabel: string | null;
};

export type PracticeGroveView = {
  skill: PracticeSkill;
  label: string;
  tagline: string;
  /** Completed sessions across this skill's practices inside the recent window. */
  recentSessionCount: number;
  practices: PracticeCardView[];
};

export type PracticeWalkStepView = {
  type: PracticeType;
  title: string;
  minutes: number;
  href: string | null;
};

export type PracticeWalkView = {
  totalMinutes: number;
  steps: PracticeWalkStepView[];
  /** Null until the walk runner exists; the hub then shows the walk as not yet startable. */
  startHref: string | null;
};

/**
 * How far a learner is from opening a feature that has an unlock rule (spec 28
 * §5.1). Every number is calculated on the server from the learner's own
 * progress; nothing here is something a browser could assert.
 */
export type PracticeFeatureUnlockView = {
  isUnlocked: boolean;
  qualifyingCount: number;
  requiredCount: number;
  /** Plain statement of what unlocks the feature, shown while it is locked. */
  requirement: string;
};

export type PracticeFeatureView = {
  id: "tests" | "conjugation";
  eyebrow: string;
  title: string;
  description: string;
  /** Null while the feature is locked or its route has not shipped. */
  href: string | null;
  lastPracticedLabel: string | null;
  /** What a drill covers, shown as plain tags. For conjugation these come from the language's own configuration. */
  tags: string[];
  /** `null` for a feature with no unlock rule. */
  unlock: PracticeFeatureUnlockView | null;
};

/**
 * What the hub needs to know about Grammar Practice for the active language.
 * `unsupported` is a language with no conjugation system configured, which
 * shows the card as not yet available rather than as locked: no number of
 * verbs would ever open it.
 */
export type PracticeConjugationFeature =
  | { status: "unsupported" }
  | {
      status: "supported";
      tenseLabels: readonly string[];
      unlock: ConjugationUnlockSummary;
    };

/** One skill's count on the station train: sessions completed today. */
export type PracticeTodaySkillView = {
  skill: PracticeSkill;
  label: string;
  sessionCount: number;
};

/** What the learner has completed so far today, in their own timezone. */
export type PracticeTodayView = {
  /** Every session completed today, including drills outside the four skills (conjugation). */
  totalSessionCount: number;
  skills: PracticeTodaySkillView[];
};

export type PracticeHubView = {
  today: PracticeTodayView;
  /** Still composed, but not rendered: the station replaced the walk card on the hub. */
  walk: PracticeWalkView;
  groves: PracticeGroveView[];
  features: PracticeFeatureView[];
};
