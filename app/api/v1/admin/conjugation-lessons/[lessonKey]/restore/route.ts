import {
  adminConjugationLessonCommandResultSchema,
  adminConjugationLessonPathSchema,
  adminConjugationLessonRestoreRequestSchema,
  buildAdminConjugationLessonCommandResult,
  canPublishCurriculum,
} from "@/domains/admin";
import { restoreConjugationLesson } from "@/domains/admin/server";

import { handleAdminMutation } from "../../../_lib/admin-route";
import { parseResponse } from "../../../_lib/response-contract";

/**
 * `POST /api/v1/admin/conjugation-lessons/[lessonKey]/restore` (spec 28 Unit 4)
 * — brings an archived lesson back as **pending**, never straight to published:
 * it is reviewed and published again like new content. **Admin only**
 * (`canPublishCurriculum`), re-checked from the database role on every call. A
 * stale `expectedVersion` is a 409.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonKey: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugation-lessons.restore",
    authorize: canPublishCurriculum,
    body: adminConjugationLessonRestoreRequestSchema,
    execute: async (user, body) => {
      const { lessonKey } = adminConjugationLessonPathSchema.parse(
        await context.params,
      );
      const result = await restoreConjugationLesson({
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
