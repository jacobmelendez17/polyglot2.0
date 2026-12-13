import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/**
 * The setup page's heading. The same calm canopy as the hub (without its
 * falling leaves — this is a task page), and a plain way back to Practice.
 */
export function ConjugationHeader() {
  return (
    <section className="practice-canopy px-4 pt-6 pb-6 sm:px-7 sm:pt-8">
      <div className="mx-auto max-w-[1240px]">
        <Link
          href="/practice"
          className="inline-flex items-center gap-1.5 rounded-md text-sm text-foreground underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Practice
        </Link>
        <h1 className="mt-3 font-heading text-3xl font-semibold text-foreground sm:text-4xl">
          Grammar conjugations
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-foreground">
          Drill verb forms by tense and person. Your progress here is tracked
          separately from each verb&apos;s vocabulary stage.
        </p>
      </div>
    </section>
  );
}
