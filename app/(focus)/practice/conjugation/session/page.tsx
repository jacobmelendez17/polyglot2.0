import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ConjugationExerciseSession } from "@/components/practice/conjugation/exercise/conjugation-exercise-session";
import { ConjugationLessonEmpty } from "@/components/practice/conjugation/lesson/conjugation-lesson-empty";
import { ConjugationLessonSession } from "@/components/practice/conjugation/lesson/conjugation-lesson-session";
import {
  buildConjugationSessionHref,
  buildConjugationSetupHref,
  CONJUGATION_SETUP_HREF,
  parseConjugationSetupParams,
  type RawConjugationSearchParams,
} from "@/domains/practice/conjugation";
import { startConjugationSession } from "@/domains/practice/conjugation/server";
import { requireUser } from "@/domains/users/server";

export const metadata: Metadata = {
  title: "Grammar Practice session — Polyglot",
};

type ConjugationSessionPageProps = {
  searchParams: Promise<RawConjugationSearchParams>;
};

/**
 * A Grammar Practice session (spec 28 §8, §9): the first lesson still ahead for
 * the mode, tense, verb type, session size and ticked verbs in the address — the
 * same choice the setup page's preview counted — and, once no lesson is ahead,
 * the exercises for the same choice. Visiting it only *reads*: nothing is
 * recorded until a learner finishes a lesson's quiz or an exercise.
 *
 * Each visit teaches one lesson or runs the session's exercises, and a finished
 * one never comes back, so "next lesson" and "practice again" are simply this
 * address again. What can be taught or practiced is decided on the server from
 * the learner's own data; the address can only choose filters. A learner who has
 * not unlocked Grammar Practice, or whose language has no conjugation system, is
 * sent to the setup page, which says why.
 */
export default async function ConjugationSessionPage({
  searchParams,
}: ConjugationSessionPageProps) {
  const params = parseConjugationSetupParams(await searchParams);
  const user = await requireUser();

  const result = await startConjugationSession({
    userId: user.id,
    languageId: user.activeLanguageId,
    params,
  });

  if (result.kind === "unavailable") redirect(CONJUGATION_SETUP_HREF);

  const setupHref = buildConjugationSetupHref(params);
  if (result.kind === "empty") {
    return <ConjugationLessonEmpty setupHref={setupHref} />;
  }

  if (result.kind === "exercises") {
    return (
      <ConjugationExerciseSession
        // A new session is a new set of exercises: without a key, React would
        // keep the finished session's state when the same address is visited again.
        key={result.sessionId}
        initial={result}
        setupHref={setupHref}
        sessionHref={buildConjugationSessionHref(params)}
      />
    );
  }

  return (
    <ConjugationLessonSession
      // A new lesson is a new session: without a key, React would keep the
      // finished lesson's state when the same address is visited again.
      key={result.sessionId}
      initial={result}
      setupHref={setupHref}
      sessionHref={buildConjugationSessionHref(params)}
    />
  );
}
