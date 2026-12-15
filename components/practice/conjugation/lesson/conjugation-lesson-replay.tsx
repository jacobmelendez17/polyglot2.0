import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ConjugationLessonReplay } from "@/domains/practice/conjugation";

import { ConjugationLessonBody } from "./conjugation-lesson-body";

/**
 * A completed lesson, read again (spec 28 §8: lessons "can be revisited"; owner
 * decision 2026-12-14: the lesson only, no quiz). The same body as the lesson
 * being taken, inside the ordinary app shell: reading it again records nothing,
 * asks nothing, and changes no progress.
 */
export function ConjugationLessonReplayView({
  replay,
  setupHref,
}: {
  replay: ConjugationLessonReplay;
  setupHref: string;
}) {
  const { study, languageCode } = replay;
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href={setupHref}>
            <ArrowLeft aria-hidden="true" />
            Grammar Practice
          </Link>
        </Button>
      </div>

      <header className="flex flex-col gap-1">
        <p className="text-sm text-foreground">
          Lesson you&apos;ve completed · {study.tenseLabel}
        </p>
        <h1 className="font-heading text-3xl font-semibold text-foreground">
          {study.title}
        </h1>
      </header>

      <ConjugationLessonBody study={study} languageCode={languageCode} />
    </article>
  );
}
