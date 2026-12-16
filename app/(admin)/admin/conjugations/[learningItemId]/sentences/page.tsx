import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { ConjugationSentenceEditor } from "@/components/admin/conjugations/conjugation-sentence-editor";
import {
  adminConjugationEditorQuerySchema,
  adminConjugationPathSchema,
  canManageCurriculum,
  canPublishCurriculum,
} from "@/domains/admin";
import { getConjugationSentenceEditor } from "@/domains/admin/server";
import { requireUser } from "@/domains/users/server";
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
    return await getConjugationSentenceEditor({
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
      ? `${model.verb.term} — Practice sentences — Polyglot Admin`
      : "Practice sentences — Polyglot Admin",
  };
}

/**
 * Spec 28 §16 — one verb's practice sentences for one tense: the text Stage 2
 * and Stage 3 exercises are built from. Admin and writer
 * (`canManageCurriculum`), re-checked here; what each may do beyond writing is
 * decided by the editor from `canPublishCurriculum` and enforced by the actions.
 *
 * The page reads the sentences on the server on every request, so after each
 * command the editor refreshes and the version it sends next is the current one.
 */
export default async function AdminConjugationSentencesPage({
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
        href={`/admin/conjugations/${model.verb.learningItemId}?${new URLSearchParams({ tense: model.tense.code })}`}
        className="mb-3 inline-block text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        ← {model.verb.term} conjugation
      </Link>
      <AdminPageHeader
        title={`${model.verb.term} — practice sentences — ${model.tense.label}`}
        description={`${model.verb.meaning} · Level ${model.verb.levelNumber}`}
      />
      {/* `key` remounts the editor when navigating to another verb or tense: Next
          reuses this page component across routes, and the editor keeps an open
          form in its own state. */}
      <ConjugationSentenceEditor
        key={`${model.verb.learningItemId}:${model.tense.code}`}
        model={model}
        canPublish={canPublishCurriculum(user)}
      />
    </div>
  );
}
