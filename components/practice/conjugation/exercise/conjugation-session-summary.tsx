import Link from "next/link";
import { PartyPopper } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  CONJUGATION_EXERCISE_LABELS,
  type ConjugationExerciseOutcomeView,
  type ConjugationSessionStepView,
} from "@/domains/practice/conjugation";

/** One exercise the learner finished in this session, with how it went. */
export type ConjugationSessionRecord = {
  step: ConjugationSessionStepView;
  attemptId: string;
  outcome: ConjugationExerciseOutcomeView;
};

type ConjugationSessionSummaryProps = {
  records: readonly ConjugationSessionRecord[];
  setupHref: string;
  /** This session's address: the same filters, read again — what is due next, or nothing. */
  sessionHref: string;
};

/**
 * The end of a Grammar Practice session (spec 28 §9, §15): what was practiced
 * and how it went, in words as well as numbers. Practice of Mastered items is
 * labelled supplemental and left out of the accuracy, because it moved nothing.
 * No experience points and no streak: neither exists for Grammar Practice.
 */
export function ConjugationSessionSummary({
  records,
  setupHref,
  sessionHref,
}: ConjugationSessionSummaryProps) {
  const graded = records.filter((record) => !record.outcome.isSupplemental);
  const supplemental = records.length - graded.length;
  const clean = graded.filter((record) => record.outcome.isClean).length;
  const asked = graded.reduce((sum, r) => sum + r.outcome.subjectCount, 0);
  const rightFirstTime = graded.reduce(
    (sum, r) => sum + r.outcome.firstTryCorrectCount,
    0,
  );
  const accuracy =
    asked === 0 ? null : Math.round((rightFirstTime / asked) * 100);

  return (
    <div className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <PartyPopper className="h-10 w-10 text-primary" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold text-foreground">
          Session complete
        </h1>
        <p className="text-base text-foreground">
          {records.length} {records.length === 1 ? "exercise" : "exercises"}{" "}
          finished.
        </p>
      </div>

      <dl className="grid w-full grid-cols-2 gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div>
          <dt className="text-sm text-foreground">Clean runs</dt>
          <dd className="mt-1 text-lg font-semibold text-foreground">
            {graded.length === 0 ? "—" : `${clean} of ${graded.length}`}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-foreground">Right first time</dt>
          <dd className="mt-1 text-lg font-semibold text-foreground">
            {accuracy === null ? "—" : `${accuracy}%`}
          </dd>
        </div>
      </dl>

      <ul
        aria-label="Exercises in this session"
        className="flex w-full flex-col gap-2 text-left"
      >
        {records.map(({ step, attemptId, outcome }) => (
          <li
            key={attemptId}
            data-supplemental={outcome.isSupplemental}
            className="rounded-xl bg-card p-3 ring-1 ring-foreground/10"
          >
            <p className="text-base font-medium text-foreground">
              {step.infinitive}{" "}
              <span className="font-normal">
                · {step.tenseLabel} · {CONJUGATION_EXERCISE_LABELS[step.kind]}
              </span>
            </p>
            <p className="text-sm text-foreground">{describe(outcome)}</p>
          </li>
        ))}
      </ul>

      {supplemental > 0 ? (
        <p className="text-sm text-foreground">
          Supplemental practice doesn&apos;t change your stages or schedule.
        </p>
      ) : null}

      <div className="flex w-full flex-col gap-2">
        <Button asChild size="lg" variant="secondary" className="w-full">
          <Link href={sessionHref}>Practice again</Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="w-full">
          <Link href={setupHref}>Back to Grammar Practice</Link>
        </Button>
      </div>
    </div>
  );
}

function describe(outcome: ConjugationExerciseOutcomeView): string {
  if (outcome.isSupplemental) {
    return `Supplemental · ${outcome.firstTryCorrectCount} of ${outcome.subjectCount} right first time`;
  }
  const move =
    outcome.stageLabel === null
      ? ""
      : outcome.stageLabel === "Mastered"
        ? " · Mastered"
        : ` · ${outcome.direction === "advanced" ? "Up to" : outcome.direction === "dropped" ? "Back to" : "Staying at"} ${outcome.stageLabel}${outcome.nextReviewLabel ? `, next review ${outcome.nextReviewLabel}` : ""}`;
  return `${outcome.isClean ? "Clean run" : `${outcome.firstTryCorrectCount} of ${outcome.subjectCount} right first time`}${move}`;
}
