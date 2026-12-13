import { and, eq, inArray, sql } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import { verbConjugationForms, verbConjugations } from "@/db/schema";
import type { ConjugationClassification } from "@/db/schema";

/** One verb-and-tense whose conjugation content is complete and published. */
export type PublishedConjugationSummary = {
  learningItemId: string;
  tenseCode: string;
  classification: ConjugationClassification;
};

/**
 * Which of these verbs have *practiceable* conjugation content, and for which
 * tense (spec 28 §16.5: "an eligible verb should support practice wherever the
 * necessary approved content exists").
 *
 * A conjugation counts only when it is published *and* has a form for every
 * required subject. Anything less — still pending, archived, or missing a
 * subject — is simply absent from the result, which is how the setup page
 * says "no practice content yet" without ever offering a half-built chart.
 * Nothing is inferred or generated here: this reads what an administrator
 * approved.
 *
 * Bounded by the caller's verb list, so the work is proportional to what the
 * learner can see on one page.
 */
export async function getPublishedConjugationSummaries(
  db: DbClient,
  {
    languageId,
    learningItemIds,
    requiredSubjectCodes,
  }: {
    languageId: string;
    learningItemIds: readonly string[];
    /** Every subject a chart needs; a conjugation missing any of them is not complete. */
    requiredSubjectCodes: readonly string[];
  },
): Promise<PublishedConjugationSummary[]> {
  if (learningItemIds.length === 0 || requiredSubjectCodes.length === 0) {
    return [];
  }

  // Grouped by the conjugation's own primary key, so selecting its other
  // columns is well defined. Counting *distinct required* subject codes means
  // a stray extra form can never make an incomplete conjugation look complete.
  return db
    .select({
      learningItemId: verbConjugations.learningItemId,
      tenseCode: verbConjugations.tenseCode,
      classification: verbConjugations.classification,
    })
    .from(verbConjugations)
    .innerJoin(
      verbConjugationForms,
      and(
        eq(verbConjugationForms.conjugationId, verbConjugations.id),
        inArray(verbConjugationForms.subjectCode, [...requiredSubjectCodes]),
      ),
    )
    .where(
      and(
        eq(verbConjugations.languageId, languageId),
        eq(verbConjugations.status, "published"),
        inArray(verbConjugations.learningItemId, [...learningItemIds]),
      ),
    )
    .groupBy(verbConjugations.id)
    .having(
      sql`count(distinct ${verbConjugationForms.subjectCode}) = ${requiredSubjectCodes.length}`,
    );
}
