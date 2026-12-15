import {
  adminConjugationLessonCommandResultSchema,
  adminConjugationLessonEditorQuerySchema,
  adminConjugationLessonEditorSchema,
  adminConjugationLessonPathSchema,
  adminConjugationLessonSaveRequestSchema,
  buildAdminConjugationLessonCommandResult,
  buildAdminConjugationLessonEditor,
  canManageCurriculum,
} from "@/domains/admin";
import {
  getConjugationLessonEditor,
  saveConjugationLesson,
} from "@/domains/admin/server";

import { handleAdminGet, handleAdminMutation } from "../../_lib/admin-route";
import { MAX_CONJUGATION_LESSON_SAVE_BODY_BYTES } from "../../_lib/request-guards";
import { parseResponse } from "../../_lib/response-contract";

/**
 * `GET /api/v1/admin/conjugation-lessons/[lessonKey]` (spec 28 Unit 4) — what
 * the editor shows for one lesson and one tense: what is stored, any
 * unpublished edit, the forms or endings the lesson teaches (context for the
 * person writing, never saved), and whether it could be published.
 *
 * Admin **and writer** (`canManageCurriculum`). The path names the lesson by one
 * segment — a regular group (`ar`) for a shared lesson, a verb's id for that
 * verb's own (irregular) lesson — and the query names the language. A segment
 * that names neither a group of that language nor one of its verbs is a 404,
 * the same answer as a lesson that does not exist.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ lessonKey: string }> },
): Promise<Response> {
  return handleAdminGet(request, {
    route: "admin.conjugation-lessons.editor",
    authorize: canManageCurriculum,
    load: async (_user, req) => {
      // Read after authentication and authorization, like the query.
      const { lessonKey } = adminConjugationLessonPathSchema.parse(
        await context.params,
      );
      const query = adminConjugationLessonEditorQuerySchema.parse(
        Object.fromEntries(new URL(req.url).searchParams),
      );
      const model = await getConjugationLessonEditor({
        languageId: query.language,
        lessonKey,
        tenseCode: query.tense,
      });
      return parseResponse(
        adminConjugationLessonEditorSchema,
        buildAdminConjugationLessonEditor(model),
      );
    },
  });
}

/**
 * `PATCH /api/v1/admin/conjugation-lessons/[lessonKey]` — saves a lesson's
 * content for a tense. **Authoring** (`canManageCurriculum`): a writer may, and
 * what they save never reaches learners until an Admin publishes it — a lesson
 * that is already live keeps its live text and the save becomes its one open
 * draft.
 *
 * The body is the whole of what the editor shows, not a partial change (a draft
 * is a snapshot), plus the version the editor last saw (`null` when it is
 * creating the lesson). Nothing in it can name another lesson or another user.
 * The service validates the content for the lesson's kind and answers a stale
 * version with a 409.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ lessonKey: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugation-lessons.save",
    authorize: canManageCurriculum,
    body: adminConjugationLessonSaveRequestSchema,
    maxBodyBytes: MAX_CONJUGATION_LESSON_SAVE_BODY_BYTES,
    execute: async (user, body) => {
      const { lessonKey } = adminConjugationLessonPathSchema.parse(
        await context.params,
      );
      const result = await saveConjugationLesson({
        languageId: body.language,
        lessonKey,
        tenseCode: body.tense,
        expectedVersion: body.expectedVersion,
        content: body.content,
        idempotencyKey: body.idempotencyKey,
        actorUserId: user.id,
      });
      return parseResponse(
        adminConjugationLessonCommandResultSchema,
        buildAdminConjugationLessonCommandResult(result),
      );
    },
  });
}
