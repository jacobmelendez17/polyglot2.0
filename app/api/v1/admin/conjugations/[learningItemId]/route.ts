import {
  adminConjugationCommandResultSchema,
  adminConjugationEditorQuerySchema,
  adminConjugationEditorSchema,
  adminConjugationPathSchema,
  adminConjugationSaveRequestSchema,
  buildAdminConjugationCommandResult,
  buildAdminConjugationEditor,
  canManageCurriculum,
} from "@/domains/admin";
import { getConjugationEditor, saveConjugation } from "@/domains/admin/server";

import { handleAdminGet, handleAdminMutation } from "../../_lib/admin-route";
import { MAX_CONJUGATION_SAVE_BODY_BYTES } from "../../_lib/request-guards";
import { parseResponse } from "../../_lib/response-contract";

/**
 * `GET /api/v1/admin/conjugations/[learningItemId]` (spec 28 Unit 2) — what the
 * editor shows for one verb and one tense: what is stored, any unpublished
 * edit, what the regular rules suggest, and whether it could be published.
 *
 * Admin **and writer** (`canManageCurriculum`). The path names the *verb* — the
 * canonical vocabulary item — so the editor is addressed by the same identity
 * as everything else about that word. An id that is not a vocabulary verb is a
 * 404, the same answer as one that does not exist.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ learningItemId: string }> },
): Promise<Response> {
  return handleAdminGet(request, {
    route: "admin.conjugations.editor",
    authorize: canManageCurriculum,
    load: async (_user, req) => {
      // Read after authentication and authorization, like the query.
      const { learningItemId } = adminConjugationPathSchema.parse(
        await context.params,
      );
      const query = adminConjugationEditorQuerySchema.parse(
        Object.fromEntries(new URL(req.url).searchParams),
      );
      const model = await getConjugationEditor({
        learningItemId,
        tenseCode: query.tense,
      });
      return parseResponse(
        adminConjugationEditorSchema,
        buildAdminConjugationEditor(model),
      );
    },
  });
}

/**
 * `PATCH /api/v1/admin/conjugations/[learningItemId]` — saves a verb's
 * conjugation content for a tense. **Authoring** (`canManageCurriculum`): a
 * writer may, and what they save never reaches learners until an Admin
 * publishes it — a conjugation that is already live keeps its live forms and
 * the save becomes its one open draft.
 *
 * The body is the whole of what the editor shows, not a partial change (a draft
 * is a snapshot), plus the version the editor last saw (`null` when it is
 * creating the conjugation). Nothing in it can name another verb, another user,
 * or where a form came from. The service validates the content, derives each
 * form's origin, and answers a stale version with a 409.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ learningItemId: string }> },
): Promise<Response> {
  return handleAdminMutation(request, {
    route: "admin.conjugations.save",
    authorize: canManageCurriculum,
    body: adminConjugationSaveRequestSchema,
    maxBodyBytes: MAX_CONJUGATION_SAVE_BODY_BYTES,
    execute: async (user, body) => {
      const { learningItemId } = adminConjugationPathSchema.parse(
        await context.params,
      );
      const result = await saveConjugation({
        learningItemId,
        tenseCode: body.tense,
        expectedVersion: body.expectedVersion,
        content: {
          classification: body.classification,
          explanation: body.explanation,
          forms: Object.fromEntries(
            body.forms.map((entry) => [
              entry.subjectCode,
              {
                form: entry.form,
                acceptedVariations: entry.acceptedVariations,
              },
            ]),
          ),
        },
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
