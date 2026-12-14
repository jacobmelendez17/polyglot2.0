import {
  adminConjugationCommandResultSchema,
  adminConjugationPathSchema,
  adminConjugationRestoreRequestSchema,
  buildAdminConjugationCommandResult,
  canPublishCurriculum,
} from "@/domains/admin";
import { restoreConjugation } from "@/domains/admin/server";

import { handleAdminMutation } from "../../../_lib/admin-route";
import { parseResponse } from "../../../_lib/response-contract";

/**
 * `POST /api/v1/admin/conjugations/[learningItemId]/restore` (spec 28 Unit 2) —
 * brings an archived conjugation back **as pending**, never straight to
 * published: putting withdrawn forms in front of learners again is a publish,
 * with its own completeness check. **Admin only** (`canPublishCurriculum`),
 * re-checked from the database role on every call. A stale `expectedVersion`
 * is a 409.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ learningItemId: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugations.restore",
    authorize: canPublishCurriculum,
    body: adminConjugationRestoreRequestSchema,
    execute: async (user, body) => {
      const { learningItemId } = adminConjugationPathSchema.parse(
        await context.params,
      );
      const result = await restoreConjugation({
        learningItemId,
        tenseCode: body.tense,
        expectedVersion: body.expectedVersion,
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
