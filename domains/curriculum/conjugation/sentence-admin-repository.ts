import { and, asc, eq, sql } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import { conjugationSentences } from "@/db/schema";

import type { ConjugationSentenceContent } from "./sentence-content-rules";

/**
 * Reads and writes of authored practice sentences (spec 28 §16), taken by an
 * injected `DbClient` so the Admin service can run them inside its one
 * transaction and tests can run them inside a rolled-back one. Nothing here
 * decides anything: whether a save is allowed and whether a sentence is good are
 * `sentence-content-rules.ts` and the Admin service.
 */

/** A sentence is `pending` until an Admin publishes it. `draft` is a status the column allows and nothing writes; it reads as pending. */
export type StoredSentenceStatus =
  "draft" | "pending" | "published" | "archived";

export type StoredConjugationSentence = {
  id: string;
  learningItemId: string;
  languageId: string;
  tenseCode: string;
  status: StoredSentenceStatus;
  version: number;
  content: ConjugationSentenceContent;
  updatedAt: Date;
};

type SentenceRow = typeof conjugationSentences.$inferSelect;

function toStoredSentence(row: SentenceRow): StoredConjugationSentence {
  return {
    id: row.id,
    learningItemId: row.learningItemId,
    languageId: row.languageId,
    tenseCode: row.tenseCode,
    status: row.status,
    version: row.version,
    updatedAt: row.updatedAt,
    content: {
      subjectCode: row.subjectCode,
      kind: row.kind === "complex" ? "complex" : "simple",
      text: row.text,
      translation: row.translation,
      answer: row.answer,
      acceptedVariations: row.acceptedVariations,
      availableFromLevel: row.availableFromLevel,
    },
  };
}

/** Every sentence written for one verb and tense, oldest first. A verb has a few dozen at most. */
export async function listSentencesForVerb(
  db: DbClient,
  input: { learningItemId: string; tenseCode: string },
): Promise<StoredConjugationSentence[]> {
  const rows = await db
    .select()
    .from(conjugationSentences)
    .where(
      and(
        eq(conjugationSentences.learningItemId, input.learningItemId),
        eq(conjugationSentences.tenseCode, input.tenseCode),
      ),
    )
    .orderBy(asc(conjugationSentences.createdAt), asc(conjugationSentences.id));
  return rows.map(toStoredSentence);
}

export async function getSentence(
  db: DbClient,
  sentenceId: string,
): Promise<StoredConjugationSentence | null> {
  const [row] = await db
    .select()
    .from(conjugationSentences)
    .where(eq(conjugationSentences.id, sentenceId))
    .limit(1);
  return row ? toStoredSentence(row) : null;
}

/** One sentence, read under a row lock so a second command on it waits for this one. `null` when it does not exist. */
export async function lockSentence(
  db: DbClient,
  sentenceId: string,
): Promise<StoredConjugationSentence | null> {
  const [row] = await db
    .select()
    .from(conjugationSentences)
    .where(eq(conjugationSentences.id, sentenceId))
    .limit(1)
    .for("update");
  return row ? toStoredSentence(row) : null;
}

export async function insertSentence(
  db: DbClient,
  input: {
    languageId: string;
    learningItemId: string;
    tenseCode: string;
    content: ConjugationSentenceContent;
  },
): Promise<StoredConjugationSentence> {
  const [row] = await db
    .insert(conjugationSentences)
    .values({
      languageId: input.languageId,
      learningItemId: input.learningItemId,
      tenseCode: input.tenseCode,
      ...contentColumns(input.content),
    })
    .returning();
  if (!row)
    throw new Error("Inserting a conjugation sentence returned no row.");
  return toStoredSentence(row);
}

function contentColumns(content: ConjugationSentenceContent) {
  return {
    subjectCode: content.subjectCode,
    kind: content.kind,
    text: content.text,
    translation: content.translation,
    answer: content.answer,
    acceptedVariations: content.acceptedVariations,
    availableFromLevel: content.availableFromLevel,
  };
}

/**
 * Changes one sentence and moves its version, which every change does — content
 * or status — so a command made from a stale screen is refused.
 */
export async function updateSentence(
  db: DbClient,
  sentenceId: string,
  patch: {
    content?: ConjugationSentenceContent;
    status?: StoredSentenceStatus;
  },
): Promise<{ version: number }> {
  const [row] = await db
    .update(conjugationSentences)
    .set({
      ...(patch.content ? contentColumns(patch.content) : {}),
      ...(patch.status ? { status: patch.status } : {}),
      version: sql`${conjugationSentences.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(conjugationSentences.id, sentenceId))
    .returning({ version: conjugationSentences.version });
  if (!row) throw new Error("Updating a conjugation sentence matched no row.");
  return row;
}

export async function deleteSentence(
  db: DbClient,
  sentenceId: string,
): Promise<void> {
  await db
    .delete(conjugationSentences)
    .where(eq(conjugationSentences.id, sentenceId));
}
