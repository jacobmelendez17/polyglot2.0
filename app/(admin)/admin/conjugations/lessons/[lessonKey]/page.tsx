import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminConjugationLessonEditApp } from "@/components/admin/react-admin/conjugation-lessons/lesson-edit-app";
import {
  adminConjugationLessonEditorQuerySchema,
  adminConjugationLessonPathSchema,
  canManageCurriculum,
} from "@/domains/admin";
import { getConjugationLessonEditor } from "@/domains/admin/server";
import { requireUser } from "@/domains/users/server";
import { env } from "@/lib/env";
import { AdminError } from "@/lib/errors/admin-errors";

type RouteParams = { lessonKey: string };
type SearchParams = { language?: string; tense?: string };

/**
 * The lesson this page is about, or `null` when there is no such lesson — the
 * same answer for a key that names no regular group and no verb, a language
 * Grammar Practice does not support, a language that does not exist, and a tense
 * it does not have, so a stale or hand-edited address is a 404 and never a crash.
 *
 * `cache` makes the heading and the metadata share one lookup per request.
 */
const loadEditor = cache(
  async (lessonKey: string, language?: string, tense?: string) => {
    const path = adminConjugationLessonPathSchema.safeParse({ lessonKey });
    const query = adminConjugationLessonEditorQuerySchema.safeParse({
      language,
      tense,
    });
    if (!path.success || !query.success) return null;
    try {
      return await getConjugationLessonEditor({
        languageId: query.data.language,
        lessonKey: path.data.lessonKey,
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
  },
);

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<RouteParams>;
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const [{ lessonKey }, { language, tense }] = await Promise.all([
    params,
    searchParams,
  ]);
  const model = await loadEditor(lessonKey, language, tense);
  return {
    title: model
      ? `${model.title} — Lessons — Polyglot Admin`
      : "Lesson — Polyglot Admin",
  };
}

/**
 * Spec 28 Unit 4 — one lesson for one tense: the teaching text, and publishing.
 * Admin and writer (`canManageCurriculum`), re-checked here; what each may do
 * beyond authoring is decided by the editor from the server's own permission
 * answer, and enforced by the endpoints.
 *
 * The page names the lesson and nothing else; the editor is fetched client-side
 * from `/api/v1/admin/conjugation-lessons/[lessonKey]` because the version it
 * carries is the token every command sends back and must be the current one.
 */
export default async function AdminConjugationLessonPage({
  params,
  searchParams,
}: {
  params: Promise<RouteParams>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  if (!canManageCurriculum(user)) forbidden();

  const [{ lessonKey }, { language, tense }] = await Promise.all([
    params,
    searchParams,
  ]);
  const model = await loadEditor(lessonKey, language, tense);
  if (!model) notFound();

  const back = model.verb
    ? {
        href: `/admin/conjugations/${model.verb.learningItemId}?${new URLSearchParams({ tense: model.tense.code })}`,
        label: `← ${model.verb.term}'s conjugation`,
      }
    : {
        href: `/admin/conjugations/lessons?${new URLSearchParams({ language: model.language.id, tense: model.tense.code })}`,
        label: "← All lessons",
      };

  return (
    <div>
      <Link
        href={back.href}
        className="mb-3 inline-block text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {back.label}
      </Link>
      <AdminPageHeader
        title={model.title}
        description={
          model.verb
            ? `${model.verb.meaning} · Level ${model.verb.levelNumber} · This lesson is only for this verb.`
            : `Teaches every regular ${model.group?.label ?? ""} verb.`.replace(
                "  ",
                " ",
              )
        }
      />
      {/* `key` remounts the editor when navigating to another lesson: Next reuses
          this page component across two `[lessonKey]` routes, and the editor keeps
          the previous lesson's form in its own state. */}
      <AdminConjugationLessonEditApp
        key={`${model.language.id}:${model.key}:${model.tense.code}`}
        signInPath={env.NEXT_PUBLIC_CLERK_SIGN_IN_URL}
        lessonKey={model.key}
        languageId={model.language.id}
        tenseCode={model.tense.code}
      />
    </div>
  );
}
