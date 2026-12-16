import {
  CONJUGATION_SETUP_HREF,
  CONJUGATION_STAGE_LABELS,
} from "./conjugation-config";
import type {
  ConjugationItemState,
  ConjugationItemView,
  ConjugationVerbRowView,
} from "./conjugation-types";

/**
 * A verb's Grammar Practice progress as its item page shows it (spec 28 §18).
 * Pure: it only re-words what the setup read model already worked out for the
 * verb, plus the learner's own practice statistics. Nothing here reads a
 * database, a clock or the request.
 *
 * It deliberately shares nothing with the vocabulary Progress rows above it —
 * its own stages, its own accuracy — because "conjugation statistics must
 * remain clearly distinguishable from core vocabulary SRS statistics".
 */

/** What finished, graded exercises add up to for one tense (supplemental practice is never counted). */
export type VerbGrammarStatistics = {
  tenseCode: string;
  exercisesFinished: number;
  /** Of the first tries across those exercises. */
  firstTryAnswers: number;
  firstTryCorrect: number;
};

export type VerbGrammarTenseView = {
  tenseCode: string;
  tenseLabel: string;
  state: ConjugationItemState;
  /** "Mastered", "Stage 2 · Simple sentences", "Not started", "Locked"… always words. */
  progressLabel: string;
  /** When it can be practiced next; `null` when that is not a question for this state. */
  nextPractice: string | null;
  exercisesFinished: number;
  /** Whole percent of first-try answers that were right; `null` before the first finished exercise. */
  accuracyPercent: number | null;
};

export type VerbGrammarProgressView = {
  learningItemId: string;
  /** The verb has reached Familiar 1, so its tenses can be practiced. */
  isEligible: boolean;
  /** Why the verb is locked and what unlocks it; `null` once eligible. */
  lockedReason: string | null;
  tenses: VerbGrammarTenseView[];
  /** Where Grammar Practice is set up. */
  practiceHref: string;
};

function describeProgress(item: ConjugationItemView): string {
  switch (item.state) {
    case "locked":
      return "Locked";
    case "unavailable":
      return "No content yet";
    case "new":
      return "Not started";
    case "mastered":
      return CONJUGATION_STAGE_LABELS.mastered;
    case "reviewable":
    case "scheduled":
    case "waiting":
      // An item in the progression always has a stage; "Not started" is the
      // honest fallback if one ever did not, never a made-up stage.
      return item.stage ? CONJUGATION_STAGE_LABELS[item.stage] : "Not started";
  }
}

function describeNextPractice(item: ConjugationItemView): string | null {
  switch (item.state) {
    case "new":
      return item.lesson === "done" ? "Ready to practice" : "Lesson first";
    case "reviewable":
      return "Due now";
    case "scheduled":
      return item.nextReviewLabel;
    case "waiting":
      return "Content not available yet";
    case "mastered":
      return "Practice any time";
    case "locked":
    case "unavailable":
      return null;
  }
}

export function buildVerbGrammarProgressView(
  row: Pick<
    ConjugationVerbRowView,
    "learningItemId" | "isEligible" | "lockedReason" | "items"
  >,
  statistics: readonly VerbGrammarStatistics[],
): VerbGrammarProgressView {
  const statsByTense = new Map(
    statistics.map((entry) => [entry.tenseCode, entry]),
  );
  return {
    learningItemId: row.learningItemId,
    isEligible: row.isEligible,
    lockedReason: row.lockedReason,
    tenses: row.items.map((item): VerbGrammarTenseView => {
      const stats = statsByTense.get(item.tenseCode);
      return {
        tenseCode: item.tenseCode,
        tenseLabel: item.tenseLabel,
        state: item.state,
        progressLabel: describeProgress(item),
        nextPractice: describeNextPractice(item),
        exercisesFinished: stats?.exercisesFinished ?? 0,
        accuracyPercent:
          stats && stats.firstTryAnswers > 0
            ? Math.round((stats.firstTryCorrect / stats.firstTryAnswers) * 100)
            : null,
      };
    }),
    practiceHref: CONJUGATION_SETUP_HREF,
  };
}
