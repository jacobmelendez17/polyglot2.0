"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/logging/client-error";

/**
 * The setup page is a pure read, so a failure here never leaves progress in
 * doubt — the message says so. Uses `retry` rather than `reset`: this page's
 * content comes from the server, so trying again has to re-fetch it, which is
 * what Next's documentation says to use in nearly every case.
 */
export default function ConjugationSetupError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    reportClientError(error, { route: "/practice/conjugation" });
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60svh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <h1 className="font-heading text-xl font-semibold text-foreground">
        Couldn&apos;t load Grammar conjugations
      </h1>
      <p className="text-sm text-foreground">
        Something went wrong loading this page. Your progress is safe — nothing
        here changes it.
      </p>
      <div className="mt-2 flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Button asChild variant="outline">
          <Link href="/practice">Back to Practice</Link>
        </Button>
      </div>
    </div>
  );
}
