import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ConjugationLessonEmpty } from "@/components/practice/conjugation/lesson/conjugation-lesson-empty";
import { ConjugationLessonSession } from "@/components/practice/conjugation/lesson/conjugation-lesson-session";
import {
  buildConjugationSessionHref,
  buildConjugationSetupHref,
  CONJUGATION_SETUP_HREF,
  parseConjugationSetupParams,
  type RawConjugationSearchParams,
} from "@/domains/practice/conjugation";
import { startConjugationLessonSession } from "@/domains/practice/conjugation/server";
import { requireUser } from "@/domains/users/server";

export const metadata: Metadata = {
  title: "Grammar lesson — Polyglot",
};

type ConjugationSessionPageProps = {
  searchParams: Promise<RawConjugationSearchParams>;
};

/**
 * A Grammar Practice session (spec 28 §8): the first lesson still ahead for the
 * mode, tense, verb type and ticked verbs in the address — the same choice the
 * setup page's preview counted. Visiting it only *reads*: nothing is recorded
 * until a learner finishes a lesson's quiz and the completion is requested.
 *
 * Each visit teaches one lesson and a finished lesson never comes back, so
 * "next lesson" is simply this address again. What can be taught is decided on
 * the server from the learner's own data; the address can only choose filters.
 * A learner who has not unlocked Grammar Practice, or whose language has no
 * conjugation system, is sent to the setup page, which says why.
 */
export default async function ConjugationSessionPage({
  searchParams,
}: ConjugationSessionPageProps) {
  const params = parseConjugationSetupParams(await searchParams);
  const user = await requireUser();

  const result = await startConjugationLessonSession({
    userId: user.id,
    languageId: user.activeLanguageId,
    params,
  });

  if (result.kind === "unavailable") redirect(CONJUGATION_SETUP_HREF);

  const setupHref = buildConjugationSetupHref(params);
  if (result.kind === "empty") {
    return <ConjugationLessonEmpty setupHref={setupHref} />;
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
