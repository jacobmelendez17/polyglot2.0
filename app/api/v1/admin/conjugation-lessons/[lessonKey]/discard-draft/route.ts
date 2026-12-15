import {
  adminConjugationLessonCommandResultSchema,
  adminConjugationLessonDiscardDraftRequestSchema,
  adminConjugationLessonPathSchema,
  buildAdminConjugationLessonCommandResult,
  canManageCurriculum,
} from "@/domains/admin";
import { discardConjugationLessonDraft } from "@/domains/admin/server";

import { handleAdminMutation } from "../../../_lib/admin-route";
import { parseResponse } from "../../../_lib/response-contract";

/**
 * `POST /api/v1/admin/conjugation-lessons/[lessonKey]/discard-draft` (spec 28
 * Unit 4) — throws away a live lesson's unpublished edit, returning the editor
 * to what learners see. **Authoring** (`canManageCurriculum`): a writer may,
 * since nothing live changes. The audit event keeps the discarded content,
 * which is its only copy. A stale `expectedVersion` is a 409.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonKey: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugation-lessons.discard-draft",
    authorize: canManageCurriculum,
    body: adminConjugationLessonDiscardDraftRequestSchema,
    execute: async (user, body) => {
      const { lessonKey } = adminConjugationLessonPathSchema.parse(
        await context.params,
      );
      const result = await discardConjugationLessonDraft({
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
