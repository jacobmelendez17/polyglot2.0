import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

type ConjugationExerciseErrorProps = {
  error: { code: string; message: string };
  setupHref: string;
  /** The session's address, to start again. */
  sessionHref: string;
};

/** A failure that a plain retry may fix; anything else means the exercise has to be started again. */
const RECOVERABLE_CODES = new Set(["RATE_LIMITED", "UNKNOWN"]);

/**
 * An exercise failed. Plain about what it means for the learner's record: an
 * item's stage changes only when its exercise is finished, so a failure partway
 * cannot have moved anything — and the answers already given are kept.
 */
export function ConjugationExerciseError({
  error,
  setupHref,
  sessionHref,
}: ConjugationExerciseErrorProps) {
  const isRecoverable = RECOVERABLE_CODES.has(error.code);

  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <h1 className="font-heading text-xl font-semibold text-foreground">
        Something went wrong
      </h1>
      <p className="text-base text-foreground">{error.message}</p>
      <p className="text-sm text-foreground">
        Your progress only changes when an exercise is finished, so this
        didn&apos;t change it. Answers you already gave are kept for a day.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {isRecoverable ? (
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Try again
          </Button>
        ) : (
          <Button asChild variant="secondary">
            <Link href={sessionHref}>Start again</Link>
          </Button>
        )}
        <Button asChild variant="outline">
          <Link href={setupHref}>Back to Grammar Practice</Link>
        </Button>
      </div>
    </div>
  );
}
