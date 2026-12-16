import Link from "next/link";
import { PartyPopper } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ConjugationLessonCompletionResult } from "@/domains/practice/conjugation";

type ConjugationLessonCompleteProps = {
  completion: ConjugationLessonCompletionResult;
  setupHref: string;
};

/**
 * The lesson is done and recorded (spec 28 §8). Plain and short: what was
 * learned, how the quiz went, and what is next — another lesson when one is
 * waiting, the session's exercises once the lessons are done (a new item's
 * first chart comes straight after its lesson), otherwise the way back.
 */
export function ConjugationLessonComplete({
  completion,
  setupHref,
}: ConjugationLessonCompleteProps) {
  const { remainingLessonCount: remaining, nextHref, nextStep } = completion;

  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <PartyPopper className="h-10 w-10 text-primary" aria-hidden="true" />

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold text-foreground">
          Lesson complete
        </h1>
        <p className="text-base text-foreground">{completion.title}</p>
        {completion.alreadyCompleted ? (
          <p className="text-sm text-foreground">
            You had already completed this lesson, so nothing changed.
          </p>
        ) : null}
      </div>

      <dl className="w-full rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <dt className="text-sm text-foreground">Quiz accuracy</dt>
        <dd className="mt-1 text-lg font-semibold text-foreground">
          {completion.accuracy}%
        </dd>
      </dl>

      <p className="text-sm text-foreground" aria-live="polite">
        {remaining > 0
          ? `${remaining} more ${remaining === 1 ? "lesson is" : "lessons are"} waiting in this session.`
          : nextStep === "exercises"
            ? "That was the last lesson in this session. Time to practice what you learned."
            : "That was the last lesson in this session."}
      </p>

      <div className="flex w-full flex-col gap-2">
        {nextHref ? (
          <>
            <Button asChild size="lg" variant="secondary" className="w-full">
              <Link href={nextHref}>
                {nextStep === "exercises" ? "Start practice" : "Next lesson"}
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="w-full">
              <Link href={setupHref}>Back to Grammar Practice</Link>
            </Button>
          </>
        ) : (
          <>
            <Button asChild size="lg" variant="secondary" className="w-full">
              <Link href={setupHref}>Back to Grammar Practice</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="w-full">
              <Link href="/dashboard">Return to Dashboard</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
