import { and, asc, eq, inArray, sql } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import { conjugationSentences } from "@/db/schema";

import type { ConjugationSentenceKind } from "./sentence-content-rules";

/**
 * What a learner may be given, read from published sentences only (spec 28
 * §9). A sentence is usable by a learner when it is `published` and the level
 * it is held back to is one they have unlocked — the highest level number in
 * their level progress for the language. Nothing here reads a draft or a
 * withdrawn sentence, and nothing returns an answer to a caller that has not
 * been through a learner's own session.
 */

export type PublishedSentence = {
  id: string;
  subjectCode: string;
  kind: ConjugationSentenceKind;
  text: string;
  translation: string;
  /** The form that fills the blank, with the forms also accepted. Server-side only: never sent to a browser before a miss. */
  answer: string;
  acceptedVariations: string[];
};

type SentenceScope = { userId: string; languageId: string };

/** The learner's highest unlocked level number in the language, or 0 when none. A scalar subquery, so it is one round trip with the read it limits. */
function unlockedLevel({ userId, languageId }: SentenceScope) {
  return sql`coalesce((
    select max(l.level_number)
    from user_level_progress ulp
    join levels l on l.id = ulp.level_id
    where ulp.user_id = ${userId}
      and l.language_id = ${languageId}
      and l.status = 'published'
  ), 0)`;
}

function toPublishedSentence(
  row: typeof conjugationSentences.$inferSelect,
): PublishedSentence {
  return {
    id: row.id,
    subjectCode: row.subjectCode,
    kind: row.kind === "complex" ? "complex" : "simple",
    text: row.text,
    translation: row.translation,
    answer: row.answer,
    acceptedVariations: row.acceptedVariations,
  };
}

/**
 * Which verbs have a complete set of sentences, per tense and kind: one
 * published, usable sentence for every subject the language requires. Returns
 * only the complete combinations. Bounded by the verb list passed in.
 */
export async function listCompleteSentenceSets(
  db: DbClient,
  {
    userId,
    languageId,
    learningItemIds,
    requiredSubjectCodes,
  }: SentenceScope & {
    learningItemIds: readonly string[];
    requiredSubjectCodes: readonly string[];
  },
): Promise<
  { learningItemId: string; tenseCode: string; kind: ConjugationSentenceKind }[]
> {
  if (learningItemIds.length === 0 || requiredSubjectCodes.length === 0) {
    return [];
  }
  const rows = await db
    .select({
      learningItemId: conjugationSentences.learningItemId,
      tenseCode: conjugationSentences.tenseCode,
      kind: conjugationSentences.kind,
    })
    .from(conjugationSentences)
    .where(
      and(
        eq(conjugationSentences.languageId, languageId),
        eq(conjugationSentences.status, "published"),
        inArray(conjugationSentences.learningItemId, [...learningItemIds]),
        inArray(conjugationSentences.subjectCode, [...requiredSubjectCodes]),
        sql`${conjugationSentences.availableFromLevel} <= ${unlockedLevel({ userId, languageId })}`,
      ),
    )
    .groupBy(
      conjugationSentences.learningItemId,
      conjugationSentences.tenseCode,
      conjugationSentences.kind,
    )
    .having(
      sql`count(distinct ${conjugationSentences.subjectCode}) = ${requiredSubjectCodes.length}`,
    );
  return rows.map((row) => ({
    learningItemId: row.learningItemId,
    tenseCode: row.tenseCode,
    kind: row.kind === "complex" ? "complex" : "simple",
  }));
}

/** Every sentence this learner may be given for one verb, tense and kind, to choose among. */
export async function listUsableSentences(
  db: DbClient,
  {
    userId,
    languageId,
    learningItemId,
    tenseCode,
    kind,
  }: SentenceScope & {
    learningItemId: string;
    tenseCode: string;
    kind: ConjugationSentenceKind;
  },
): Promise<PublishedSentence[]> {
  const rows = await db
    .select()
    .from(conjugationSentences)
    .where(
      and(
        eq(conjugationSentences.languageId, languageId),
        eq(conjugationSentences.learningItemId, learningItemId),
        eq(conjugationSentences.tenseCode, tenseCode),
        eq(conjugationSentences.kind, kind),
        eq(conjugationSentences.status, "published"),
        sql`${conjugationSentences.availableFromLevel} <= ${unlockedLevel({ userId, languageId })}`,
      ),
    )
    .orderBy(asc(conjugationSentences.createdAt), asc(conjugationSentences.id));
  return rows.map(toPublishedSentence);
}

/**
 * The published sentences with these ids — to resume an exercise with the
 * sentences it began with. A sentence that has been withdrawn since is simply
 * not returned, and the caller starts the exercise again rather than grade a
 * learner against content nobody approves any more.
 */
export async function getPublishedSentencesByIds(
  db: DbClient,
  { languageId, ids }: { languageId: string; ids: readonly string[] },
): Promise<PublishedSentence[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select()
    .from(conjugationSentences)
    .where(
      and(
        eq(conjugationSentences.languageId, languageId),
        eq(conjugationSentences.status, "published"),
        inArray(conjugationSentences.id, [...ids]),
      ),
    );
  return rows.map(toPublishedSentence);
}
