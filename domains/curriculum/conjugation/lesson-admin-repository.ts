import { and, eq, inArray, sql } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import { conjugationLessons } from "@/db/schema";

import {
  conjugationLessonContentSchema,
  type ConjugationLessonContent,
  type ConjugationLessonKind,
} from "./lesson-content-rules";

/**
 * Reads and writes of authored conjugation lessons (spec 28 §16.3), taken by an
 * injected `DbClient` so the Admin service can run them inside its one
 * transaction and tests can run them inside a rolled-back one.
 *
 * Nothing here decides anything: whether a save is allowed, whether a lesson is
 * ready, who may publish — those are `lesson-content-rules.ts` and the Admin
 * service. These functions only move rows, and read a lesson's content back
 * through its schema so a hand-edited row fails loudly instead of reaching a
 * learner half-formed.
 */

export type StoredLessonStatus = "draft" | "pending" | "published" | "archived";

export type StoredConjugationLesson = {
  id: string;
  languageId: string;
  tenseCode: string;
  kind: ConjugationLessonKind;
  /** Shared lessons only. */
  groupCode: string | null;
  /** Irregular lessons only. */
  conjugationId: string | null;
  status: StoredLessonStatus;
  version: number;
  /** What learners read. */
  content: ConjugationLessonContent;
  /** The one open unpublished edit to a live lesson, or `null`. */
  draft: ConjugationLessonContent | null;
};

type LessonRow = typeof conjugationLessons.$inferSelect;

function toStoredLesson(row: LessonRow): StoredConjugationLesson {
  return {
    id: row.id,
    languageId: row.languageId,
    tenseCode: row.tenseCode,
    kind: row.kind,
    groupCode: row.groupCode,
    conjugationId: row.conjugationId,
    status: row.status,
    version: row.version,
    content: conjugationLessonContentSchema.parse(row.content),
    draft:
      row.draft === null
        ? null
        : conjugationLessonContentSchema.parse(row.draft),
  };
}

/** A language's shared lesson for one tense and regular group, or `null` when it has not been started. */
export async function getSharedLesson(
  db: DbClient,
  input: { languageId: string; tenseCode: string; groupCode: string },
): Promise<StoredConjugationLesson | null> {
  const [row] = await db
    .select()
    .from(conjugationLessons)
    .where(
      and(
        eq(conjugationLessons.languageId, input.languageId),
        eq(conjugationLessons.tenseCode, input.tenseCode),
        eq(conjugationLessons.groupCode, input.groupCode),
      ),
    )
    .limit(1);
  return row ? toStoredLesson(row) : null;
}

/** The dedicated lesson for one verb's conjugation, or `null` when it has not been started. */
export async function getIrregularLesson(
  db: DbClient,
  conjugationId: string,
): Promise<StoredConjugationLesson | null> {
  const [row] = await db
    .select()
    .from(conjugationLessons)
    .where(eq(conjugationLessons.conjugationId, conjugationId))
    .limit(1);
  return row ? toStoredLesson(row) : null;
}

/**
 * Locks one lesson row for the rest of the transaction, so two commands on one
 * lesson take turns. A lesson that does not exist yet has no row to lock: its
 * creation is made race-free by the unique key instead (see
 * {@link insertConjugationLesson}).
 */
export async function lockConjugationLesson(
  db: DbClient,
  lessonId: string,
): Promise<void> {
  await db
    .select({ id: conjugationLessons.id })
    .from(conjugationLessons)
    .where(eq(conjugationLessons.id, lessonId))
    .for("update");
}

/**
 * Creates a lesson as `pending`. Returns `null` when somebody else created the
 * same lesson first — the unique key said no — which the service answers as an
 * edit conflict, never as a second lesson.
 */
export async function insertConjugationLesson(
  db: DbClient,
  input:
    | {
        kind: "shared";
        languageId: string;
        tenseCode: string;
        groupCode: string;
        content: ConjugationLessonContent;
      }
    | {
        kind: "irregular";
        languageId: string;
        tenseCode: string;
        conjugationId: string;
        content: ConjugationLessonContent;
      },
): Promise<StoredConjugationLesson | null> {
  const [row] = await db
    .insert(conjugationLessons)
    .values({
      kind: input.kind,
      languageId: input.languageId,
      tenseCode: input.tenseCode,
      groupCode: input.kind === "shared" ? input.groupCode : null,
      conjugationId: input.kind === "irregular" ? input.conjugationId : null,
      content: input.content,
    })
    .onConflictDoNothing()
    .returning();
  return row ? toStoredLesson(row) : null;
}

/**
 * Changes one lesson and moves its version, which every change does — content,
 * draft or status — so a command made from a stale screen is refused. A field
 * left out is left as it is; `draft: null` removes the open draft.
 */
export async function updateConjugationLesson(
  db: DbClient,
  lessonId: string,
  patch: {
    content?: ConjugationLessonContent;
    draft?: ConjugationLessonContent | null;
    status?: StoredLessonStatus;
  },
): Promise<{ version: number }> {
  const [row] = await db
    .update(conjugationLessons)
    .set({ ...patch, version: sql`${conjugationLessons.version} + 1` })
    .where(eq(conjugationLessons.id, lessonId))
    .returning({ version: conjugationLessons.version });
  if (!row) throw new Error("Updating a conjugation lesson matched no row.");
  return row;
}

/** Every stored shared lesson for a language and tense, for the coverage list. */
export async function listSharedLessons(
  db: DbClient,
  input: { languageId: string; tenseCode: string },
): Promise<StoredConjugationLesson[]> {
  const rows = await db
    .select()
    .from(conjugationLessons)
    .where(
      and(
        eq(conjugationLessons.languageId, input.languageId),
        eq(conjugationLessons.tenseCode, input.tenseCode),
        eq(conjugationLessons.kind, "shared"),
      ),
    );
  return rows.map(toStoredLesson);
}

/** Where a lesson stands, without its content — all the coverage list needs. */
export type LessonStanding = {
  status: StoredLessonStatus;
  hasDraft: boolean;
  version: number;
};

/** The dedicated lessons that exist for these conjugations, by conjugation id. */
export async function listIrregularLessonStandings(
  db: DbClient,
  conjugationIds: readonly string[],
): Promise<Map<string, LessonStanding>> {
  if (conjugationIds.length === 0) return new Map();
  const rows = await db
    .select({
      conjugationId: conjugationLessons.conjugationId,
      status: conjugationLessons.status,
      hasDraft: sql<boolean>`${conjugationLessons.draft} is not null`,
      version: conjugationLessons.version,
    })
    .from(conjugationLessons)
    .where(inArray(conjugationLessons.conjugationId, [...conjugationIds]));

  const standings = new Map<string, LessonStanding>();
  for (const row of rows) {
    if (row.conjugationId === null) continue;
    standings.set(row.conjugationId, {
      status: row.status,
      hasDraft: row.hasDraft,
      version: row.version,
    });
  }
  return standings;
}
