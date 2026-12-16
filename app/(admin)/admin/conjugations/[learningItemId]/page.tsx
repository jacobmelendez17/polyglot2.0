import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminConjugationEditApp } from "@/components/admin/react-admin/conjugations/conjugation-edit-app";
import {
  adminConjugationEditorQuerySchema,
  adminConjugationPathSchema,
  canManageCurriculum,
} from "@/domains/admin";
import { getConjugationEditor } from "@/domains/admin/server";
import { requireUser } from "@/domains/users/server";
import { env } from "@/lib/env";
import { AdminError } from "@/lib/errors/admin-errors";

type RouteParams = { learningItemId: string };
type SearchParams = { tense?: string };

/**
 * The verb this page is about, or `null` when there is no such verb or tense —
 * the same answer for an id that does not exist, one that is not a vocabulary
 * verb, a language Grammar Practice does not support, and a tense it does not
 * have, so a stale or hand-edited address is a 404 and never a crash.
 *
 * `cache` makes the heading and the metadata share one lookup per request.
 */
const loadEditor = cache(async (learningItemId: string, tense?: string) => {
  const path = adminConjugationPathSchema.safeParse({ learningItemId });
  const query = adminConjugationEditorQuerySchema.safeParse({ tense });
  if (!path.success || !query.success) return null;
  try {
    return await getConjugationEditor({
      learningItemId: path.data.learningItemId,
      tenseCode: query.data.tense,
    });
  } catch (error) {
    if (
      error instanceof AdminError &&
      (error.code === "CURRICULUM_ITEM_NOT_FOUND" ||
        error.code === "CURRICULUM_VALIDATION_FAILED")
    ) {
      return null;
    }
    throw error;
  }
});

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<RouteParams>;
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const [{ learningItemId }, { tense }] = await Promise.all([
    params,
    searchParams,
  ]);
  const model = await loadEditor(learningItemId, tense);
  return {
    title: model
      ? `${model.verb.term} — Conjugations — Polyglot Admin`
      : "Conjugation — Polyglot Admin",
  };
}

/**
 * Spec 28 Unit 2 — one verb's conjugation for one tense: the forms, accepted
 * answer variations and explanation, and publishing. Admin and writer
 * (`canManageCurriculum`), re-checked here; what each may do beyond authoring is
 * decided by the editor from the server's own permission answer, and enforced by
 * the endpoints.
 *
 * The page names the verb and nothing else; the editor is fetched client-side
 * from `/api/v1/admin/conjugations/[learningItemId]` because the version it
 * carries is the token every command sends back and must be the current one.
 */
export default async function AdminConjugationPage({
  params,
  searchParams,
}: {
  params: Promise<RouteParams>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  if (!canManageCurriculum(user)) forbidden();

  const [{ learningItemId }, { tense }] = await Promise.all([
    params,
    searchParams,
  ]);
  const model = await loadEditor(learningItemId, tense);
  if (!model) notFound();

  return (
    <div>
      <Link
        href={`/admin/conjugations?${new URLSearchParams({ language: model.verb.languageId, tense: model.tense.code })}`}
        className="mb-3 inline-block text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        ← All conjugations
      </Link>
      <AdminPageHeader
        title={`${model.verb.term} — ${model.tense.label}`}
        description={`${model.verb.meaning} · Level ${model.verb.levelNumber}`}
      />
      <p className="-mt-3 mb-6 text-sm">
        <Link
          href={`/admin/conjugations/${model.verb.learningItemId}/sentences?${new URLSearchParams({ tense: model.tense.code })}`}
          className="text-foreground underline underline-offset-4"
        >
          Practice sentences for Stage 2 and 3
        </Link>
      </p>
      {/* `key` remounts the editor when navigating to another verb: Next reuses
          this page component across two `[learningItemId]` routes, and the editor
          keeps the previous verb's form in its own state. */}
      <AdminConjugationEditApp
        key={`${model.verb.learningItemId}:${model.tense.code}`}
        signInPath={env.NEXT_PUBLIC_CLERK_SIGN_IN_URL}
        learningItemId={model.verb.learningItemId}
        tenseCode={model.tense.code}
      />
    </div>
  );
}
