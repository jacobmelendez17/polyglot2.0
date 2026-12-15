import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";

import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminConjugationLessonsListApp } from "@/components/admin/react-admin/conjugation-lessons/lessons-list-app";
import { canManageCurriculum } from "@/domains/admin";
import { getConjugationConfig } from "@/domains/curriculum/conjugation";
import { getLanguages } from "@/domains/curriculum/server";
import { requireUser } from "@/domains/users/server";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Conjugation lessons — Polyglot Admin",
};

type SearchParams = { language?: string; tense?: string };

/**
 * Spec 28 Unit 4 "Admin Content Management" — where every *shared* Grammar
 * Practice lesson stands for a language and tense: not started, pending,
 * published, live with changes waiting, archived (§16.5: "The administrative
 * interface should communicate incomplete conjugation coverage"). Admin and
 * writer, re-checked here independently of the layout's broader area check,
 * since a developer without the admin role is admitted to `/admin` but not to
 * curriculum surfaces (spec 11 §4).
 *
 * A React Admin list, like the conjugation coverage list. This page keeps the
 * server-side guard and the lookups the screen needs — the languages Grammar
 * Practice supports, with the tenses each offers. The list itself is fetched by
 * the screen from `/api/v1/admin/conjugation-lessons`. Read-only by design: it
 * finds work and links to each lesson's editor, where every change is made.
 */
export default async function AdminConjugationLessonsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  if (!canManageCurriculum(user)) forbidden();

  const params = await searchParams;
  // Only the languages Grammar Practice has a chart for: the rest have nothing to list.
  const languages = (await getLanguages()).flatMap((language) => {
    const config = getConjugationConfig(language.code);
    return config
      ? [
          {
            id: language.id,
            name: language.name,
            tenses: config.tenses.map((tense) => ({
              code: tense.code,
              label: tense.label,
            })),
          },
        ]
      : [];
  });

  if (languages.length === 0) {
    return (
      <div>
        <AdminPageHeader
          title="Conjugation lessons"
          description="Write and publish the lessons learners take before they practice conjugations."
        />
        <p className="text-sm text-muted-foreground">
          Grammar Practice doesn&apos;t support any configured language yet.
        </p>
      </div>
    );
  }

  const language =
    languages.find((candidate) => candidate.id === params.language) ??
    languages[0]!;
  // A tense that is not this language's is ignored, so a hand-edited address shows the first.
  const tense = language.tenses.find(
    (candidate) => candidate.code === params.tense,
  );

  return (
    <div>
      <Link
        href={`/admin/conjugations?${new URLSearchParams({ language: language.id })}`}
        className="mb-3 inline-block text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        ← All conjugations
      </Link>
      <AdminPageHeader
        title="Conjugation lessons"
        description="Write and publish the lessons learners take before they practice conjugations, and see which are still missing."
      />

      <AdminConjugationLessonsListApp
        signInPath={env.NEXT_PUBLIC_CLERK_SIGN_IN_URL}
        languageId={language.id}
        tenseCode={tense?.code}
        languages={languages}
      />
    </div>
  );
}
