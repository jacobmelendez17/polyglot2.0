import { CircleCheck, PartyPopper } from "lucide-react";

import type { ConjugationExerciseOutcomeView } from "@/domains/practice/conjugation";

/**
 * What one finished exercise did (spec 28 §9), in plain words and never by
 * colour alone: how many forms were right the first time, where the item stands
 * now and when it is next due, and which forms were missed with what was
 * expected. Supplemental practice says plainly that nothing moved.
 */
export function ConjugationExerciseResult({
  outcome,
}: {
  outcome: ConjugationExerciseOutcomeView;
}) {
  const Icon = outcome.isClean ? PartyPopper : CircleCheck;

  return (
    <section
      aria-label="Exercise result"
      className="flex w-full flex-col gap-3 rounded-xl bg-card p-4 text-center ring-1 ring-foreground/10"
    >
      <Icon className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
      <h2 className="font-heading text-xl font-semibold text-foreground">
        {outcome.isClean ? "Clean run!" : "Exercise finished"}
      </h2>
      <p className="text-base text-foreground">
        {outcome.firstTryCorrectCount} of {outcome.subjectCount} right on the
        first try.
      </p>

      <p
        className="text-base text-foreground"
        data-direction={outcome.direction}
      >
        {describeMove(outcome)}
      </p>

      {outcome.missed.length > 0 ? (
        <div className="text-left">
          <h3 className="text-sm font-semibold text-foreground">
            Worth another look
          </h3>
          <ul className="mt-1 flex flex-col gap-1 text-sm text-foreground">
            {outcome.missed.map((miss) => (
              <li key={miss.subjectLabel}>
                <span className="font-medium">{miss.subjectLabel}</span> — you
                entered {miss.entered === "" ? "nothing" : `“${miss.entered}”`};
                expected{" "}
                <span className="font-semibold">“{miss.expected}”</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function describeMove(outcome: ConjugationExerciseOutcomeView): string {
  if (outcome.isSupplemental || outcome.stageLabel === null) {
    return "Supplemental practice: your stage and schedule didn't change.";
  }
  const when = outcome.nextReviewLabel
    ? ` Next review ${outcome.nextReviewLabel}.`
    : "";
  if (outcome.stageLabel === "Mastered") {
    return "Mastered! You won't need to review this one again.";
  }
  switch (outcome.direction) {
    case "advanced":
      return `Moved up to ${outcome.stageLabel}.${when}`;
    case "dropped":
      return `Back to ${outcome.stageLabel}.${when}`;
    default:
      return `Staying at ${outcome.stageLabel}.${when}`;
  }
}
