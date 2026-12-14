import {
  adminConjugationArchiveRequestSchema,
  adminConjugationCommandResultSchema,
  adminConjugationPathSchema,
  buildAdminConjugationCommandResult,
  canPublishCurriculum,
} from "@/domains/admin";
import { archiveConjugation } from "@/domains/admin/server";

import { handleAdminMutation } from "../../../_lib/admin-route";
import { parseResponse } from "../../../_lib/response-contract";

/**
 * `POST /api/v1/admin/conjugations/[learningItemId]/archive` (spec 28 Unit 2) —
 * withdraws a verb's conjugation from learners. **Admin only**
 * (`canPublishCurriculum`), re-checked from the database role on every call.
 *
 * An unpublished edit is discarded with it (the audit event says so), and
 * learner progress is untouched — it never pointed at this content. The verb's
 * vocabulary item is unaffected: Grammar Practice content is never a condition
 * of the ordinary curriculum (spec 28 §16.5). A stale `expectedVersion` is a 409.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ learningItemId: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugations.archive",
    authorize: canPublishCurriculum,
    body: adminConjugationArchiveRequestSchema,
    execute: async (user, body) => {
      const { learningItemId } = adminConjugationPathSchema.parse(
        await context.params,
      );
      const result = await archiveConjugation({
        learningItemId,
        tenseCode: body.tense,
        expectedVersion: body.expectedVersion,
        reason: body.reason,
        idempotencyKey: body.idempotencyKey,
        actorUserId: user.id,
      });
      return parseResponse(
        adminConjugationCommandResultSchema,
        buildAdminConjugationCommandResult(result),
      );
    },
  });
}
