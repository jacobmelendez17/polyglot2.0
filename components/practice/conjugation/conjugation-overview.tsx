import { Progress } from "@/components/ui/progress";
import {
  CONJUGATION_MINIMUM_VERB_STAGE,
  type ConjugationOverviewView,
} from "@/domains/practice/conjugation";
import { SRS_STAGE_LABELS } from "@/domains/srs";

import { ConjugationStateBadge } from "./conjugation-state-badge";

type ConjugationOverviewProps = {
  overview: ConjugationOverviewView;
  isVerbListTruncated: boolean;
};

const STAT_STATES = [
  { state: "new", key: "newCount" },
  { state: "reviewable", key: "reviewCount" },
  { state: "scheduled", key: "scheduledCount" },
  { state: "waiting", key: "waitingCount" },
  { state: "mastered", key: "masteredCount" },
  { state: "locked", key: "lockedCount" },
] as const;

/**
 * Spec 28 §7.1: the learner's standing, with core vocabulary eligibility kept
 * visibly apart from conjugation progress — two different things measured by
 * two different systems. The counts always cover every listed verb and every
 * tense, so looking at one tense below never changes where the learner stands.
 */
export function ConjugationOverview({
  overview,
  isVerbListTruncated,
}: ConjugationOverviewProps) {
  const target = SRS_STAGE_LABELS[CONJUGATION_MINIMUM_VERB_STAGE];

  return (
    <section
      aria-labelledby="conjugation-overview-heading"
      className="flex flex-col gap-3"
    >
      <h2
        id="conjugation-overview-heading"
        className="font-heading text-lg font-semibold text-foreground"
      >
        Where you stand
      </h2>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div
          data-practice-tone="grammar"
          className="practice-sketch flex flex-col gap-1.5 border-t-4 border-t-(--c) bg-card p-4"
        >
          <h3 className="text-xs font-semibold tracking-wide text-foreground uppercase">
            Vocabulary eligibility
          </h3>
          <p className="font-heading text-2xl font-semibold text-foreground">
            {overview.eligibleVerbCount} of {overview.listedVerbCount}{" "}
            {overview.listedVerbCount === 1 ? "verb" : "verbs"}
          </p>
          <p className="text-sm text-foreground">
            have reached {target} in your vocabulary reviews. That is what makes
            a verb ready for conjugation practice, and it stays ready even if a
            later review moves the verb back.
          </p>
        </div>

        <div
          data-practice-tone="grammar"
          className="practice-sketch flex flex-col gap-3 border-t-4 border-t-(--c) bg-card p-4"
        >
          <h3 className="text-xs font-semibold tracking-wide text-foreground uppercase">
            Conjugation progress
          </h3>

          <dl
            className={`grid grid-cols-2 gap-3 ${overview.waitingCount > 0 ? "sm:grid-cols-3" : "sm:grid-cols-5"}`}
          >
            {STAT_STATES.filter(
              // Waiting is an edge, not a standing: shown only while something is.
              ({ key }) => key !== "waitingCount" || overview.waitingCount > 0,
            ).map(({ state, key }) => (
              <div key={state} className="flex flex-col items-start gap-1">
                <dt>
                  <ConjugationStateBadge state={state} />
                </dt>
                <dd className="font-heading text-2xl font-semibold text-foreground">
                  {overview[key]}
                </dd>
              </div>
            ))}
          </dl>

          {overview.overallProgressPercent === null ? (
            <p className="text-sm text-foreground">
              No conjugation practice is available yet. It appears here as
              content is published for your verbs.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-3">
                <Progress
                  value={overview.overallProgressPercent}
                  aria-label={`${overview.masteredCount} of ${overview.trackedCount} conjugations mastered`}
                  className="h-2 flex-1"
                />
                <span className="text-sm font-semibold whitespace-nowrap text-foreground">
                  {overview.overallProgressPercent}%
                </span>
              </div>
              <p className="text-sm text-foreground">
                {overview.masteredCount} of {overview.trackedCount}{" "}
                {overview.trackedCount === 1 ? "conjugation" : "conjugations"}{" "}
                mastered.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-foreground">Available tenses:</span>
            <ul
              aria-label="Available tenses"
              className="flex flex-wrap gap-1.5"
            >
              {overview.tenseLabels.map((label) => (
                <li
                  key={label}
                  className="practice-sketch rounded-full bg-background px-3 py-0.5"
                >
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {isVerbListTruncated ? (
        <p className="text-sm text-foreground">
          You have more verbs than are listed here. These counts cover the first
          verbs in your unlocked levels.
        </p>
      ) : null}
    </section>
  );
}
