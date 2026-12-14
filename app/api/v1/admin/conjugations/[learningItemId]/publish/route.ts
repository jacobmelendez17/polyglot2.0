import {
  adminConjugationCommandResultSchema,
  adminConjugationPathSchema,
  adminConjugationPublishRequestSchema,
  buildAdminConjugationCommandResult,
  canPublishCurriculum,
} from "@/domains/admin";
import { publishConjugation } from "@/domains/admin/server";

import { handleAdminMutation } from "../../../_lib/admin-route";
import { parseResponse } from "../../../_lib/response-contract";

/**
 * `POST /api/v1/admin/conjugations/[learningItemId]/publish` (spec 28 Unit 2) —
 * publishes a verb's conjugation for a tense: a pending one goes live, and a
 * live one has its unpublished edit applied.
 *
 * **Admin only** (`canPublishCurriculum`), re-checked from the database role on
 * every call. Publishing is the approval that puts forms in front of learners
 * ("do not publish guessed irregular conjugations", §16.2), so the service
 * checks again that every subject has a form and that a known irregular verb is
 * not called regular — and refuses a stale `expectedVersion` with a 409.
 * Rate-limited as a publication.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ learningItemId: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugations.publish",
    authorize: canPublishCurriculum,
    body: adminConjugationPublishRequestSchema,
    execute: async (user, body) => {
      const { learningItemId } = adminConjugationPathSchema.parse(
        await context.params,
      );
      const result = await publishConjugation({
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
