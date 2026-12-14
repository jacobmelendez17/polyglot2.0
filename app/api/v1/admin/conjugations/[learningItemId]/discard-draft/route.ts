import {
  adminConjugationCommandResultSchema,
  adminConjugationDiscardDraftRequestSchema,
  adminConjugationPathSchema,
  buildAdminConjugationCommandResult,
  canManageCurriculum,
} from "@/domains/admin";
import { discardConjugationDraft } from "@/domains/admin/server";

import { handleAdminMutation } from "../../../_lib/admin-route";
import { parseResponse } from "../../../_lib/response-contract";

/**
 * `POST /api/v1/admin/conjugations/[learningItemId]/discard-draft` (spec 28
 * Unit 2) — throws away a live conjugation's unpublished edit, returning the
 * editor to what learners see. **Authoring** (`canManageCurriculum`): a writer
 * may, since nothing live changes. The audit event keeps the discarded content,
 * which is its only copy. A stale `expectedVersion` is a 409.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ learningItemId: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugations.discard-draft",
    authorize: canManageCurriculum,
    body: adminConjugationDiscardDraftRequestSchema,
    execute: async (user, body) => {
      const { learningItemId } = adminConjugationPathSchema.parse(
        await context.params,
      );
      const result = await discardConjugationDraft({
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
