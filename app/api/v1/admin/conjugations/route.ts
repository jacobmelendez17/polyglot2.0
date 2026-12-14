import {
  adminConjugationListQuerySchema,
  adminConjugationPageSchema,
  buildAdminConjugationPage,
  canManageCurriculum,
} from "@/domains/admin";
import { getConjugationCoverage } from "@/domains/admin/server";
import {
  findConjugationTense,
  getConjugationConfig,
} from "@/domains/curriculum/conjugation";
import { AppError } from "@/lib/errors/app-error";

import { handleAdminGet } from "../_lib/admin-route";
import { requireLanguage } from "../_lib/language";
import { assertLevelInLanguage } from "../_lib/level-scope";
import { parseResponse } from "../_lib/response-contract";

/**
 * `GET /api/v1/admin/conjugations` (spec 28 Unit 2) — one page of the
 * conjugation coverage list: every verb of the language and where its
 * conjugation stands for one tense (not started, pending, published, published
 * with an unpublished edit, archived), with the counts for the language. This
 * is what makes incomplete coverage visible (spec 28 §16.5).
 *
 * Admin **and writer** (`canManageCurriculum`): a writer finds work and
 * authors forms. It is **read-only**; everything that changes a conjugation is
 * a command on the verb's own endpoint.
 *
 * The verbs listed are the non-archived vocabulary of the named language whose
 * part of speech is the language's verb — nothing is inferred and nothing is
 * generated. A language Grammar Practice does not support, and a tense it does
 * not offer, are a 422; the language must exist (a 404) and `level` must belong
 * to it (a 422). `tense` defaults to the language's first.
 */
export async function GET(request: Request): Promise<Response> {
  return handleAdminGet(request, {
    route: "admin.conjugations.list",
    authorize: canManageCurriculum,
    load: async (_user, req) => {
      const query = adminConjugationListQuerySchema.parse(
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
      if (query.level) await assertLevelInLanguage(query.level, language.id);

      const page = await getConjugationCoverage({
        languageId: language.id,
        languageCode: language.code,
        tenseCode: tense.code,
        levelId: query.level,
        coverage: query.coverage,
        search: query.search,
        limit: query.limit,
        offset: query.offset,
      });
      return parseResponse(
        adminConjugationPageSchema,
        buildAdminConjugationPage({ page, config, tense }),
      );
    },
  });
}
