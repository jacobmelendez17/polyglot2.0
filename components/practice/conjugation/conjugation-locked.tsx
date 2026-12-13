import Link from "next/link";
import { Lock, Repeat } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  describeConjugationUnlockRequirement,
  type ConjugationUnlockSummary,
} from "@/domains/practice/conjugation";

/**
 * Grammar Practice before it is unlocked (spec 28 §5.1): that it is locked,
 * what unlocks it, how many verbs qualify, and progress toward the threshold.
 * The learner reaches this by typing the URL as well as by the hub, so it is
 * the page's whole content — nothing about their verbs is read for it.
 */
export function ConjugationLockedPanel({
  unlock,
}: {
  unlock: ConjugationUnlockSummary;
}) {
  const shown = Math.min(unlock.qualifyingVerbCount, unlock.requiredVerbCount);
  const percent = Math.round((shown / unlock.requiredVerbCount) * 100);

  return (
    <section
      aria-labelledby="conjugation-locked-heading"
      data-practice-tone="grammar"
      className="practice-sketch flex flex-col gap-4 border-t-4 border-t-(--c) bg-card p-5 sm:p-6"
    >
      <div className="flex items-center gap-3.5">
        <span
          className="practice-blob flex h-14 w-14 shrink-0 items-center justify-center border-[1.5px] border-(--c) bg-(--c)/20"
          aria-hidden="true"
        >
          <Lock className="h-6 w-6 text-foreground" />
        </span>
        <div>
          <p className="text-xs font-semibold tracking-wide text-foreground uppercase">
            Grammar
          </p>
          <h2
            id="conjugation-locked-heading"
            className="font-heading text-xl font-semibold text-foreground"
          >
            Grammar conjugations — Locked
          </h2>
        </div>
      </div>

      <p className="text-foreground">
        {describeConjugationUnlockRequirement(unlock.requiredVerbCount)}
      </p>

      <div className="flex items-center gap-3 rounded-[10px] bg-background px-3 py-2.5">
        <Progress
          value={percent}
          aria-label={`${shown} of ${unlock.requiredVerbCount} verbs`}
          className="h-2 flex-1"
        />
        <span className="text-sm font-semibold whitespace-nowrap text-foreground">
          {shown} / {unlock.requiredVerbCount} verbs
        </span>
      </div>

      <p className="text-sm text-foreground">
        Verbs count once they reach Familiar 1 in your vocabulary lessons and
        reviews. Once Grammar conjugations opens, it stays open even if a later
        review moves a verb back.
      </p>

      <div className="flex flex-wrap gap-2">
        {/* Secondary, not the default variant: the default's text is 3.7:1 on its fill in the light theme. */}
        <Button asChild size="sm" variant="secondary">
          <Link href="/lessons">Start lessons</Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link href="/reviews">Do reviews</Link>
        </Button>
        <Button asChild size="sm" variant="ghost">
          <Link href="/practice">Back to Practice</Link>
        </Button>
      </div>
    </section>
  );
}

/** The active language has no conjugation system configured: nothing the learner can do would open it. */
export function ConjugationUnsupportedPanel() {
  return (
    <section
      aria-labelledby="conjugation-unsupported-heading"
      data-practice-tone="grammar"
      className="practice-sketch flex flex-col gap-3 border-t-4 border-t-(--c) bg-card p-5 sm:p-6"
    >
      <div className="flex items-center gap-3.5">
        <span
          className="practice-blob flex h-14 w-14 shrink-0 items-center justify-center border-[1.5px] border-(--c) bg-(--c)/20"
          aria-hidden="true"
        >
          <Repeat className="h-6 w-6 text-foreground" />
        </span>
        <h2
          id="conjugation-unsupported-heading"
          className="font-heading text-xl font-semibold text-foreground"
        >
          Not available for this language yet
        </h2>
      </div>
      <p className="text-sm text-foreground">
        Grammar conjugations hasn&apos;t been set up for the language you are
        learning. Your other practice is unaffected.
      </p>
      <div>
        <Button asChild size="sm" variant="outline">
          <Link href="/practice">Back to Practice</Link>
        </Button>
      </div>
    </section>
  );
}
