import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ConjugationLessonReplayView } from "@/components/practice/conjugation/lesson/conjugation-lesson-replay";
import { CONJUGATION_SETUP_HREF } from "@/domains/practice/conjugation";
import { getConjugationLessonReplay } from "@/domains/practice/conjugation/server";
import { requireUser } from "@/domains/users/server";

export const metadata: Metadata = {
  title: "Grammar lesson — Polyglot",
};

type ConjugationLessonPageProps = {
  params: Promise<{ lessonKey: string }>;
  searchParams: Promise<{ tense?: string | string[] }>;
};

/**
 * A lesson the learner has completed, read again (spec 28 §8). Whether there is
 * anything to show is decided on the server from the learner's own record: a
 * lesson they have not completed, one that is no longer published, an address
 * that names nothing and a tense the language lacks are all the same 404, so
 * the URL reveals nothing the setup page does not already list.
 */
export default async function ConjugationLessonPage({
  params,
  searchParams,
}: ConjugationLessonPageProps) {
  const { lessonKey } = await params;
  const { tense } = await searchParams;
  const user = await requireUser();

  const replay = await getConjugationLessonReplay({
    userId: user.id,
    languageId: user.activeLanguageId,
    lessonKey,
    tenseCode: (Array.isArray(tense) ? tense[0] : tense) ?? "",
  });
  if (!replay) notFound();

  return (
    <ConjugationLessonReplayView
      replay={replay}
      setupHref={CONJUGATION_SETUP_HREF}
    />
  );
}
