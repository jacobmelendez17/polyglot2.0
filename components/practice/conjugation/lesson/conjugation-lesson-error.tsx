import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

type ConjugationLessonErrorProps = {
  error: { code: string; message: string };
  setupHref: string;
  /** The session's address, to start the lesson again. */
  sessionHref: string;
};

/** A failure that a plain retry may fix; anything else is a lesson that has to be started again. */
const RECOVERABLE_CODES = new Set([
  "RATE_LIMITED",
  "UNKNOWN",
  "IDEMPOTENCY_OPERATION_IN_PROGRESS",
]);

/**
 * A lesson failed. Always plain about what it means for the learner's record:
 * a lesson is recorded only when its quiz is finished and the completion goes
 * through, so before that nothing has been saved — and the message says so,
 * rather than leaving the learner to wonder (spec 07 §66).
 */
export function ConjugationLessonError({
  error,
  setupHref,
  sessionHref,
}: ConjugationLessonErrorProps) {
  const isRecoverable = RECOVERABLE_CODES.has(error.code);

  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <h1 className="font-heading text-xl font-semibold text-foreground">
        Something went wrong
      </h1>
      <p className="text-base text-foreground">{error.message}</p>
      <p className="text-sm text-foreground">
        The lesson is only recorded once its quiz is finished, so nothing was
        saved by this.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {isRecoverable ? (
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Try again
          </Button>
        ) : (
          <Button asChild variant="secondary">
            <Link href={sessionHref}>Start the lesson again</Link>
          </Button>
        )}
        <Button asChild variant="outline">
          <Link href={setupHref}>Back to Grammar Practice</Link>
        </Button>
      </div>
    </div>
  );
}
