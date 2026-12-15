import Link from "next/link";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Nothing to teach for these settings: every lesson is done, or none that these
 * settings reach has been published. The setup page says which, in numbers; this
 * only says there is no lesson to start and where to go.
 */
export function ConjugationLessonEmpty({ setupHref }: { setupHref: string }) {
  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <Sparkles className="h-8 w-8 text-foreground" aria-hidden="true" />
      <h1 className="font-heading text-xl font-semibold text-foreground">
        No lessons waiting
      </h1>
      <p className="text-base text-foreground">
        You&apos;ve taken every lesson these settings reach, or none is ready
        yet. Choose something else to practice, or check back later.
      </p>
      <Button asChild variant="secondary" className="mt-2">
        <Link href={setupHref}>Back to Grammar Practice</Link>
      </Button>
    </div>
  );
}
