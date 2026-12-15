"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/logging/client-error";

/**
 * Loading a lesson only reads, so a failure here never leaves progress in
 * doubt — the message says so. `retry` re-fetches the page from the server.
 */
export default function ConjugationSessionError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    reportClientError(error, { route: "/practice/conjugation/session" });
  }, [error]);

  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <h1 className="font-heading text-xl font-semibold text-foreground">
        Couldn&apos;t load this lesson
      </h1>
      <p className="text-sm text-foreground">
        Something went wrong loading it. Your progress is safe — nothing was
        recorded.
      </p>
      <div className="mt-2 flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Button asChild variant="outline">
          <Link href="/practice/conjugation">Back to Grammar Practice</Link>
        </Button>
      </div>
    </div>
  );
}
