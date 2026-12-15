import {
  adminConjugationLessonCommandResultSchema,
  adminConjugationLessonPathSchema,
  adminConjugationLessonPublishRequestSchema,
  buildAdminConjugationLessonCommandResult,
  canPublishCurriculum,
} from "@/domains/admin";
import { publishConjugationLesson } from "@/domains/admin/server";

import { handleAdminMutation } from "../../../_lib/admin-route";
import { parseResponse } from "../../../_lib/response-contract";

/**
 * `POST /api/v1/admin/conjugation-lessons/[lessonKey]/publish` (spec 28 Unit
 * 4) — publishes a lesson for a tense: a pending one goes live, and a live one
 * has its unpublished edit applied.
 *
 * **Admin only** (`canPublishCurriculum`), re-checked from the database role on
 * every call. Publishing is the approval that puts teaching text in front of
 * learners, so the service checks again that the lesson is complete for its kind
 * and that an irregular lesson's verb still has a published conjugation to teach
 * from — and refuses a stale `expectedVersion` with a 409. Rate-limited as a
 * publication.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonKey: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugation-lessons.publish",
    authorize: canPublishCurriculum,
    body: adminConjugationLessonPublishRequestSchema,
    execute: async (user, body) => {
      const { lessonKey } = adminConjugationLessonPathSchema.parse(
        await context.params,
      );
      const result = await publishConjugationLesson({
        languageId: body.language,
        lessonKey,
        tenseCode: body.tense,
        expectedVersion: body.expectedVersion,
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
