import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";

import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminConjugationsListApp } from "@/components/admin/react-admin/conjugations/conjugations-list-app";
import { canManageCurriculum } from "@/domains/admin";
import { getConjugationConfig } from "@/domains/curriculum/conjugation";
import { getLanguages, getLevelsByLanguage } from "@/domains/curriculum/server";
import { requireUser } from "@/domains/users/server";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Conjugations — Polyglot Admin",
};

type SearchParams = { language?: string };

/**
 * Spec 28 Unit 2 "Admin Content Management" — where every verb's conjugation
 * stands: not started, pending, published, live with changes waiting, archived
 * (§16.5: "The administrative interface should communicate incomplete
 * conjugation coverage"). Admin and writer, re-checked here independently of the
 * layout's broader area check, since a developer without the admin role is
 * admitted to `/admin` but not to curriculum surfaces (spec 11 §4).
 *
 * A React Admin list, like the dictionary queue. This page keeps the server-side
 * guard and the lookups the filters need — the languages Grammar Practice
 * supports, with the tenses each offers, and the selected language's levels. The
 * list itself, its counts and its paging are fetched by the screen from
 * `/api/v1/admin/conjugations`, which reads every filter and the offset from the
 * real URL. A language switch is a navigation, so the levels below follow it.
 *
 * Read-only by design: the list finds work and links to each verb's editor,
 * where every change is made.
 */
export default async function AdminConjugationsPage({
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
          title="Conjugations"
          description="Author and publish verb conjugations for Grammar Practice."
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
  const levels = await getLevelsByLanguage(language.id);

  return (
    <div>
      <AdminPageHeader
        title="Conjugations"
        description="Author and publish verb conjugations for Grammar Practice, and see where coverage is incomplete."
      />
      {/* Spec 28 Unit 4: a learner takes a lesson before a verb's first practice, and the
          lessons are written apart from the forms. */}
      <p className="-mt-3 mb-6 text-sm text-muted-foreground">
        Learners take a lesson before they practice a verb. Write the lessons
        under{" "}
        <Link
          href={`/admin/conjugations/lessons?${new URLSearchParams({ language: language.id })}`}
          className="text-foreground underline underline-offset-4"
        >
          Conjugation lessons
        </Link>
        .
      </p>

      <AdminConjugationsListApp
        signInPath={env.NEXT_PUBLIC_CLERK_SIGN_IN_URL}
        languages={languages}
        levels={levels.map((level) => ({
          id: level.id,
          levelNumber: level.levelNumber,
        }))}
      />
    </div>
  );
}
