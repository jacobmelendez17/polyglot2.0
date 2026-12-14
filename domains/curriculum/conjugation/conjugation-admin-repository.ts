import { and, asc, count, eq, ilike, ne, sql } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import {
  languages,
  learningItems,
  levels,
  verbConjugationDrafts,
  verbConjugationForms,
  verbConjugations,
  vocabularyItems,
} from "@/db/schema";
import type {
  ConjugationClassification,
  ConjugationFormOrigin,
  curriculumStatusEnum,
} from "@/db/schema";

import {
  conjugationContentSchema,
  type ConjugationContent,
  type ConjugationCoverageStatus,
  type ConjugationFormContent,
} from "./conjugation-content-rules";

/**
 * Admin-side persistence for conjugation content (spec 28 Unit 2). Every
 * function takes the `DbClient` it is given — the service passes its
 * transaction — and none of them decides anything: the rules live in
 * `conjugation-content-rules.ts`, the workflow in
 * `domains/admin/conjugation-content-service.ts`. What the learner-facing
 * reader sees (`conjugation-content-repository.ts`) is untouched by anything
 * here except through a publish: the live rows change only when the service
 * writes them, and an unpublished edit goes to `verb_conjugation_drafts`.
 */

type CurriculumStatus = (typeof curriculumStatusEnum.enumValues)[number];

/** A vocabulary verb as the conjugation editor needs to know it. */
export type ConjugationVerb = {
  learningItemId: string;
  languageId: string;
  languageCode: string;
  term: string;
  primaryMeaning: string;
  partOfSpeech: string;
  levelId: string;
  levelNumber: number;
  /** The *vocabulary item's* own publication status — unrelated to its conjugation's. */
  itemStatus: CurriculumStatus;
};

/**
 * The vocabulary verb with this learning-item id, or `null` when there is no
 * such item or it is not vocabulary (grammar items have no `vocabulary_items`
 * row). Whether its part of speech makes it a *verb* for conjugation is the
 * caller's call (`isVerbPartOfSpeech`), since that is language configuration.
 */
export async function getConjugationVerb(
  db: DbClient,
  learningItemId: string,
): Promise<ConjugationVerb | null> {
  const [row] = await db
    .select({
      learningItemId: learningItems.id,
      languageId: learningItems.languageId,
      languageCode: languages.code,
      term: vocabularyItems.term,
      primaryMeaning: vocabularyItems.primaryMeaning,
      partOfSpeech: vocabularyItems.partOfSpeech,
      levelId: levels.id,
      levelNumber: levels.levelNumber,
      itemStatus: learningItems.status,
    })
    .from(learningItems)
    .innerJoin(
      vocabularyItems,
      eq(vocabularyItems.learningItemId, learningItems.id),
    )
    .innerJoin(levels, eq(levels.id, learningItems.levelId))
    .innerJoin(languages, eq(languages.id, learningItems.languageId))
    .where(eq(learningItems.id, learningItemId));
  return row ?? null;
}

export type StoredConjugationForm = ConjugationFormContent & {
  origin: ConjugationFormOrigin;
};

/** One verb-and-tense's **live** rows — what learners see once it is published. */
export type StoredConjugation = {
  id: string;
  learningItemId: string;
  languageId: string;
  tenseCode: string;
  classification: ConjugationClassification;
  status: CurriculumStatus;
  /** The optimistic-concurrency token: moves on every content, draft or status change. */
  version: number;
  explanation: string | null;
  updatedAt: Date;
  /** By subject code. */
  forms: Record<string, StoredConjugationForm>;
};

export async function getStoredConjugation(
  db: DbClient,
  learningItemId: string,
  tenseCode: string,
): Promise<StoredConjugation | null> {
  const [record] = await db
    .select()
    .from(verbConjugations)
    .where(
      and(
        eq(verbConjugations.learningItemId, learningItemId),
        eq(verbConjugations.tenseCode, tenseCode),
      ),
    );
  if (!record) return null;

  const formRows = await db
    .select()
    .from(verbConjugationForms)
    .where(eq(verbConjugationForms.conjugationId, record.id));

  return {
    id: record.id,
    learningItemId: record.learningItemId,
    languageId: record.languageId,
    tenseCode: record.tenseCode,
    classification: record.classification,
    status: record.status,
    version: record.version,
    explanation: record.explanation,
    updatedAt: record.updatedAt,
    forms: Object.fromEntries(
      formRows.map((row) => [
        row.subjectCode,
        {
          form: row.form,
          acceptedVariations: row.acceptedVariations,
          origin: row.origin,
        },
      ]),
    ),
  };
}

/** A stored conjugation's editable content, without the bookkeeping — the shape a draft snapshots. */
export function contentOfStoredConjugation(
  stored: Pick<StoredConjugation, "classification" | "explanation" | "forms">,
): ConjugationContent {
  return {
    classification: stored.classification,
    explanation: stored.explanation,
    forms: Object.fromEntries(
      Object.entries(stored.forms).map(([code, entry]) => [
        code,
        {
          form: entry.form,
          acceptedVariations: [...entry.acceptedVariations],
        },
      ]),
    ),
  };
}

export type StoredConjugationDraft = {
  content: ConjugationContent;
  /** The person who last saved it. */
  createdBy: string;
  updatedAt: Date;
};

/**
 * A conjugation's open draft, or `null`. The snapshot is checked against its
 * schema as it is read: a row that no longer matches the shape is a fault to
 * surface, never something to half-apply to live content.
 */
export async function getConjugationDraft(
  db: DbClient,
  conjugationId: string,
): Promise<StoredConjugationDraft | null> {
  const [row] = await db
    .select()
    .from(verbConjugationDrafts)
    .where(eq(verbConjugationDrafts.conjugationId, conjugationId));
  if (!row) return null;
  return {
    content: conjugationContentSchema.parse(row.data),
    createdBy: row.createdBy,
    updatedAt: row.updatedAt,
  };
}

/** Adds a conjugation. It starts `pending` at version 1 — nothing is learner-visible until it is published. */
export async function insertConjugation(
  db: DbClient,
  input: {
    learningItemId: string;
    languageId: string;
    tenseCode: string;
    classification: ConjugationClassification;
    explanation: string | null;
  },
): Promise<{ id: string; version: number }> {
  const [row] = await db
    .insert(verbConjugations)
    .values({
      learningItemId: input.learningItemId,
      languageId: input.languageId,
      tenseCode: input.tenseCode,
      classification: input.classification,
      explanation: input.explanation,
    })
    .returning({ id: verbConjugations.id, version: verbConjugations.version });
  if (!row) throw new Error("Inserting a conjugation returned no row.");
  return row;
}

/**
 * Changes a conjugation's own columns and moves its version. Every change to a
 * conjugation — its content, its draft, its status — goes through this one
 * function, so the version moves exactly when something an editor could have
 * seen changed, and a stale screen is refused.
 */
export async function updateConjugationRecord(
  db: DbClient,
  conjugationId: string,
  patch: {
    classification?: ConjugationClassification;
    explanation?: string | null;
    status?: CurriculumStatus;
  },
): Promise<{ version: number }> {
  const [row] = await db
    .update(verbConjugations)
    .set({ ...patch, version: sql`${verbConjugations.version} + 1` })
    .where(eq(verbConjugations.id, conjugationId))
    .returning({ version: verbConjugations.version });
  if (!row) throw new Error("Updating a conjugation matched no row.");
  return row;
}

/**
 * Replaces all of a conjugation's forms with these. A whole replacement, never
 * a merge: the content being applied is a full snapshot, so a form it does not
 * contain is a form that has been removed.
 */
export async function replaceConjugationForms(
  db: DbClient,
  conjugationId: string,
  forms: ReadonlyArray<{
    subjectCode: string;
    form: string;
    origin: ConjugationFormOrigin;
    acceptedVariations: string[];
  }>,
): Promise<void> {
  await db
    .delete(verbConjugationForms)
    .where(eq(verbConjugationForms.conjugationId, conjugationId));
  if (forms.length === 0) return;
  await db
    .insert(verbConjugationForms)
    .values(forms.map((entry) => ({ conjugationId, ...entry })));
}

/** Creates or replaces a conjugation's one open draft with this snapshot. */
export async function saveConjugationDraft(
  db: DbClient,
  input: {
    conjugationId: string;
    content: ConjugationContent;
    createdBy: string;
  },
): Promise<void> {
  await db
    .insert(verbConjugationDrafts)
    .values({
      conjugationId: input.conjugationId,
      data: input.content,
      createdBy: input.createdBy,
    })
    .onConflictDoUpdate({
      target: verbConjugationDrafts.conjugationId,
      set: {
        data: input.content,
        createdBy: input.createdBy,
        updatedAt: new Date(),
      },
    });
}

/** Removes a conjugation's open draft. Resolves whether there was one. */
export async function deleteConjugationDraft(
  db: DbClient,
  conjugationId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(verbConjugationDrafts)
    .where(eq(verbConjugationDrafts.conjugationId, conjugationId))
    .returning({ conjugationId: verbConjugationDrafts.conjugationId });
  return deleted.length > 0;
}

/* -------------------------------------------------------------------------- */
/* Coverage list                                                              */
/* -------------------------------------------------------------------------- */

export type ConjugationCoverageScope = {
  languageId: string;
  tenseCode: string;
  /** Lower-case; compared after trimming and lower-casing the stored value, as everywhere else. */
  verbPartOfSpeech: string;
};

export type ConjugationCoverageRow = {
  learningItemId: string;
  term: string;
  primaryMeaning: string;
  levelNumber: number;
  coverage: ConjugationCoverageStatus;
  /** `null` while nothing has been started. */
  classification: ConjugationClassification | null;
  /** How many subjects have a *live* form — a draft's own forms are not counted. */
  liveFormCount: number;
};

/**
 * Every verb of the language, one row each, with its conjugation status for
 * one tense. The *one* definition of "a verb an administrator can author
 * conjugations for": a non-archived vocabulary item whose part of speech is
 * the language's verb. Both the page and the counts select from it, so the
 * header's numbers and the rows cannot disagree.
 *
 * Grouped by each table's own primary key, so selecting its other columns is
 * well defined; the forms and the (at most one) draft are joined only to be
 * counted.
 *
 * A CTE names its columns after the database columns, so the two primary
 * keys (both `id`) are aliased: left bare, the outer query could not tell the
 * learning item's id from the level's, and filtering by level would compare
 * the wrong one.
 */
function coverageRows(db: DbClient, scope: ConjugationCoverageScope) {
  return db.$with("conjugation_coverage").as(
    db
      .select({
        learningItemId: sql<string>`${learningItems.id}`.as("learning_item_id"),
        term: vocabularyItems.term,
        primaryMeaning: vocabularyItems.primaryMeaning,
        levelId: sql<string>`${levels.id}`.as("level_id"),
        levelNumber: levels.levelNumber,
        position: learningItems.position,
        classification: verbConjugations.classification,
        liveFormCount: count(verbConjugationForms.subjectCode).as(
          "live_form_count",
        ),
        coverage: sql<ConjugationCoverageStatus>`case
          when ${verbConjugations.id} is null then 'missing'
          when ${verbConjugations.status} = 'archived' then 'archived'
          when ${verbConjugations.status} = 'published'
            and count(${verbConjugationDrafts.conjugationId}) > 0 then 'changes_pending'
          when ${verbConjugations.status} = 'published' then 'published'
          else 'pending'
        end`.as("coverage"),
      })
      .from(learningItems)
      .innerJoin(
        vocabularyItems,
        eq(vocabularyItems.learningItemId, learningItems.id),
      )
      .innerJoin(levels, eq(levels.id, learningItems.levelId))
      .leftJoin(
        verbConjugations,
        and(
          eq(verbConjugations.learningItemId, learningItems.id),
          eq(verbConjugations.tenseCode, scope.tenseCode),
        ),
      )
      .leftJoin(
        verbConjugationForms,
        eq(verbConjugationForms.conjugationId, verbConjugations.id),
      )
      .leftJoin(
        verbConjugationDrafts,
        eq(verbConjugationDrafts.conjugationId, verbConjugations.id),
      )
      .where(
        and(
          eq(learningItems.languageId, scope.languageId),
          eq(learningItems.type, "vocabulary"),
          ne(learningItems.status, "archived"),
          sql`lower(btrim(${vocabularyItems.partOfSpeech})) = ${scope.verbPartOfSpeech}`,
        ),
      )
      .groupBy(
        learningItems.id,
        vocabularyItems.learningItemId,
        levels.id,
        verbConjugations.id,
      ),
  );
}

/** A user's search text as a literal `ILIKE` pattern: `%`, `_` and `\` mean themselves. */
function containsPattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export type ListConjugationCoverageInput = ConjugationCoverageScope & {
  levelId?: string;
  coverage?: ConjugationCoverageStatus;
  /** Matched anywhere in the verb's term. */
  search?: string;
  limit: number;
  offset: number;
};

/**
 * One page of the coverage list, in curriculum order (level, then position),
 * and how many rows match the filters in all.
 */
export async function listConjugationCoverage(
  db: DbClient,
  input: ListConjugationCoverageInput,
): Promise<{ rows: ConjugationCoverageRow[]; total: number }> {
  const rows = coverageRows(db, input);
  const conditions = [
    input.levelId ? eq(rows.levelId, input.levelId) : undefined,
    input.coverage ? eq(rows.coverage, input.coverage) : undefined,
    input.search ? ilike(rows.term, containsPattern(input.search)) : undefined,
  ];
  const where = and(...conditions);

  const [page, [totalRow]] = await Promise.all([
    db
      .with(rows)
      .select({
        learningItemId: rows.learningItemId,
        term: rows.term,
        primaryMeaning: rows.primaryMeaning,
        levelNumber: rows.levelNumber,
        coverage: rows.coverage,
        classification: rows.classification,
        liveFormCount: rows.liveFormCount,
      })
      .from(rows)
      .where(where)
      .orderBy(
        asc(rows.levelNumber),
        asc(rows.position),
        asc(rows.learningItemId),
      )
      .limit(input.limit)
      .offset(input.offset),
    db.with(rows).select({ value: count() }).from(rows).where(where),
  ]);

  return { rows: page, total: totalRow?.value ?? 0 };
}

/** How many verbs are in each coverage state for the language and tense, whatever the list's filters — the header's numbers. */
export async function countConjugationCoverage(
  db: DbClient,
  scope: ConjugationCoverageScope,
): Promise<Record<ConjugationCoverageStatus, number>> {
  const rows = coverageRows(db, scope);
  const grouped = await db
    .with(rows)
    .select({ coverage: rows.coverage, value: count() })
    .from(rows)
    .groupBy(rows.coverage);

  const counts: Record<ConjugationCoverageStatus, number> = {
    missing: 0,
    pending: 0,
    published: 0,
    changes_pending: 0,
    archived: 0,
  };
  for (const row of grouped) counts[row.coverage] = row.value;
  return counts;
}
