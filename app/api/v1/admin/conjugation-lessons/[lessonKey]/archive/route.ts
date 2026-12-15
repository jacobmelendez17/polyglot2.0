import {
  adminConjugationLessonArchiveRequestSchema,
  adminConjugationLessonCommandResultSchema,
  adminConjugationLessonPathSchema,
  buildAdminConjugationLessonCommandResult,
  canPublishCurriculum,
} from "@/domains/admin";
import { archiveConjugationLesson } from "@/domains/admin/server";

import { handleAdminMutation } from "../../../_lib/admin-route";
import { parseResponse } from "../../../_lib/response-contract";

/**
 * `POST /api/v1/admin/conjugation-lessons/[lessonKey]/archive` (spec 28 Unit 4)
 * — withdraws a lesson from learners. **Admin only** (`canPublishCurriculum`),
 * re-checked from the database role on every call.
 *
 * An unpublished edit is discarded with it (the audit event says so). A learner
 * who has already completed the lesson keeps that record — it is not the
 * lesson's text — and the practice that depends on the lesson simply reports it
 * as unavailable until it is published again. A stale `expectedVersion` is a 409.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonKey: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugation-lessons.archive",
    authorize: canPublishCurriculum,
    body: adminConjugationLessonArchiveRequestSchema,
    execute: async (user, body) => {
      const { lessonKey } = adminConjugationLessonPathSchema.parse(
        await context.params,
      );
      const result = await archiveConjugationLesson({
        languageId: body.language,
        lessonKey,
        tenseCode: body.tense,
        expectedVersion: body.expectedVersion,
        reason: body.reason,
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
