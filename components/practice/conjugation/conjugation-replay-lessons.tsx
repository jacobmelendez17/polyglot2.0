import Link from "next/link";
import { BookOpen } from "lucide-react";

import type { ConjugationReplayLessonView } from "@/domains/practice/conjugation";

/**
 * The lessons the learner has completed, each a link to read it again (spec 28
 * §8: lessons "can be revisited"). Reading one again is lesson only — no quiz —
 * and records nothing. Nothing is shown until there is a lesson to link to, so a
 * learner who has not taken one is not shown an empty box.
 */
export function ConjugationReplayLessons({
  lessons,
}: {
  lessons: readonly ConjugationReplayLessonView[];
}) {
  if (lessons.length === 0) return null;

  return (
    <section
      aria-labelledby="conjugation-lessons-heading"
      className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <h2
        id="conjugation-lessons-heading"
        className="font-heading text-lg font-semibold text-foreground"
      >
        Your lessons
      </h2>
      <p className="text-sm text-foreground">
        Read a lesson again whenever you like.
      </p>
      <ul className="flex flex-col gap-1">
        {lessons.map((lesson) => (
          <li key={`${lesson.key}:${lesson.tenseCode}`}>
            <Link
              href={lesson.href}
              className="flex items-start gap-2 rounded-md py-1.5 text-sm font-medium text-foreground underline underline-offset-4 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <BookOpen
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              {lesson.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
