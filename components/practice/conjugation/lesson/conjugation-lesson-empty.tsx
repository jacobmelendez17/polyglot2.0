import Link from "next/link";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Nothing to teach or practice for these settings: every lesson is done and no
 * item is new or due, or no content that these settings reach has been
 * published. The setup page says which, in numbers; this only says there is
 * nothing to start and where to go.
 */
export function ConjugationLessonEmpty({ setupHref }: { setupHref: string }) {
  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <Sparkles className="h-8 w-8 text-foreground" aria-hidden="true" />
      <h1 className="font-heading text-xl font-semibold text-foreground">
        Nothing to practice right now
      </h1>
      <p className="text-base text-foreground">
        Nothing is new or due for these settings, or no content is ready yet.
        Choose something else to practice, or check back later.
      </p>
      <Button asChild variant="secondary" className="mt-2">
        <Link href={setupHref}>Back to Grammar Practice</Link>
      </Button>
    </div>
  );
}
