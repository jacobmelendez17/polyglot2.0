import {
  adminConjugationLessonListQuerySchema,
  adminConjugationLessonListSchema,
  buildAdminConjugationLessonList,
  canManageCurriculum,
} from "@/domains/admin";
import { getConjugationLessonCoverage } from "@/domains/admin/server";
import {
  findConjugationTense,
  getConjugationConfig,
} from "@/domains/curriculum/conjugation";
import { AppError } from "@/lib/errors/app-error";

import { handleAdminGet } from "../_lib/admin-route";
import { requireLanguage } from "../_lib/language";
import { parseResponse } from "../_lib/response-contract";

/**
 * `GET /api/v1/admin/conjugation-lessons` (spec 28 Unit 4) — where every
 * **shared** Grammar Practice lesson stands for one language and tense: one row
 * per regular group the language configures (`-AR`, `-ER`, `-IR`), whether or
 * not anyone has started it (not started, pending, published, published with an
 * unpublished edit, archived). This is what makes a missing lesson visible
 * (spec 28 §16.5). A verb's own (irregular) lesson is found from the verb, in
 * the conjugation editor.
 *
 * Admin **and writer** (`canManageCurriculum`). **Read-only**: everything that
 * changes a lesson is a command on the lesson's own endpoint. A language
 * Grammar Practice does not support, and a tense it does not offer, are a 422;
 * the language must exist (a 404). `tense` defaults to the language's first.
 */
export async function GET(request: Request): Promise<Response> {
  return handleAdminGet(request, {
    route: "admin.conjugation-lessons.list",
    authorize: canManageCurriculum,
    load: async (_user, req) => {
      const query = adminConjugationLessonListQuerySchema.parse(
        Object.fromEntries(new URL(req.url).searchParams),
      );
      const language = await requireLanguage(query.language);
      const config = getConjugationConfig(language.code);
      if (!config) {
        throw new AppError(
          "CURRICULUM_VALIDATION_FAILED",
          "Grammar Practice doesn't support this language yet.",
        );
      }
      const tense = query.tense
        ? findConjugationTense(config, query.tense)
        : config.tenses[0];
      if (!tense) {
        throw new AppError(
          "CURRICULUM_VALIDATION_FAILED",
          "This language has no such tense in Grammar Practice.",
        );
      }

      const page = await getConjugationLessonCoverage({
        languageId: language.id,
        tenseCode: tense.code,
      });
      return parseResponse(
        adminConjugationLessonListSchema,
        buildAdminConjugationLessonList({ page, config, tense }),
      );
    },
  });
}
