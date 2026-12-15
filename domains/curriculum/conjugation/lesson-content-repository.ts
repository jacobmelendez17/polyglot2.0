import { and, eq, inArray } from "drizzle-orm";

import type { DbClient } from "@/db/client";
import {
  conjugationLessons,
  verbConjugationForms,
  verbConjugations,
} from "@/db/schema";
import type { ConjugationClassification } from "@/db/schema";

import {
  conjugationLessonContentSchema,
  type ConjugationLessonAddress,
  type ConjugationLessonContent,
  type ConjugationLessonKind,
} from "./lesson-content-rules";

/**
 * What a learner-facing read of conjugation lessons needs (spec 28 §8): which
 * lessons exist for learners, one lesson's published content, and the
 * published forms of the verb that teaches it. Taken by an injected `DbClient`,
 * like the rest of this domain, so nothing here pulls the database into a
 * browser bundle and every function runs inside a rolled-back test transaction.
 *
 * A learner only ever sees what an Admin has published. A pending lesson, an
 * archived one, and the open draft of a live one are none of this module's
 * business — they are not selected, so they cannot leak.
 */

/** Which lesson a row is — enough to match it to a verb, with none of its content. */
export type ConjugationLessonIdentity = {
  lessonId: string;
  kind: ConjugationLessonKind;
  tenseCode: string;
  /** Shared lessons: the regular group (`ar`). */
  groupCode: string | null;
  /** Irregular lessons: the verb the lesson teaches. */
  learningItemId: string | null;
};

/** The columns every identity read selects, so the published and the completed lists cannot drift apart. */
export const lessonIdentityColumns = {
  lessonId: conjugationLessons.id,
  kind: conjugationLessons.kind,
  tenseCode: conjugationLessons.tenseCode,
  groupCode: conjugationLessons.groupCode,
  learningItemId: verbConjugations.learningItemId,
};

/**
 * Every lesson learners can read in a language, without its content. A shared
 * lesson counts once it is published; an irregular lesson counts when it is
 * published (whether its conjugation's forms are is a separate question the
 * caller asks of the forms).
 */
export async function listPublishedLessonIdentities(
  db: DbClient,
  languageId: string,
): Promise<ConjugationLessonIdentity[]> {
  return db
    .select(lessonIdentityColumns)
    .from(conjugationLessons)
    .leftJoin(
      verbConjugations,
      eq(verbConjugations.id, conjugationLessons.conjugationId),
    )
    .where(
      and(
        eq(conjugationLessons.languageId, languageId),
        eq(conjugationLessons.status, "published"),
      ),
    );
}

export type PublishedConjugationLesson = ConjugationLessonIdentity & {
  content: ConjugationLessonContent;
};

/**
 * The one published lesson at an address, with its content, or `null` — which
 * is also the answer for a lesson that exists but is not published. The content
 * is read back through its schema, so a damaged row fails loudly here rather
 * than showing a learner half a lesson.
 */
export async function getPublishedLesson(
  db: DbClient,
  input: {
    languageId: string;
    tenseCode: string;
    address: ConjugationLessonAddress;
  },
): Promise<PublishedConjugationLesson | null> {
  const target =
    input.address.kind === "shared"
      ? and(
          eq(conjugationLessons.kind, "shared"),
          eq(conjugationLessons.groupCode, input.address.groupCode),
        )
      : and(
          eq(conjugationLessons.kind, "irregular"),
          eq(verbConjugations.learningItemId, input.address.learningItemId),
        );

  const [row] = await db
    .select({
      ...lessonIdentityColumns,
      content: conjugationLessons.content,
    })
    .from(conjugationLessons)
    .leftJoin(
      verbConjugations,
      eq(verbConjugations.id, conjugationLessons.conjugationId),
    )
    .where(
      and(
        eq(conjugationLessons.languageId, input.languageId),
        eq(conjugationLessons.tenseCode, input.tenseCode),
        eq(conjugationLessons.status, "published"),
        target,
      ),
    )
    .limit(1);
  if (!row) return null;
  return { ...row, content: conjugationLessonContentSchema.parse(row.content) };
}

export type PublishedConjugationForms = {
  learningItemId: string;
  tenseCode: string;
  classification: ConjugationClassification;
  /** By subject code — every subject the caller required, and only those. */
  forms: Record<string, { form: string; acceptedVariations: string[] }>;
};

/**
 * One verb's published conjugation for one tense, with its forms — or `null`
 * unless it is published and has a form for every required subject, the same
 * bar `getPublishedConjugationSummaries` applies to say a verb is practiceable.
 * It is the only source of a lesson's chart and of its quiz's answers: nothing
 * is generated on a learner's behalf.
 */
export async function getPublishedConjugationForms(
  db: DbClient,
  input: {
    languageId: string;
    learningItemId: string;
    tenseCode: string;
    requiredSubjectCodes: readonly string[];
  },
): Promise<PublishedConjugationForms | null> {
  if (input.requiredSubjectCodes.length === 0) return null;

  const rows = await db
    .select({
      classification: verbConjugations.classification,
      subjectCode: verbConjugationForms.subjectCode,
      form: verbConjugationForms.form,
      acceptedVariations: verbConjugationForms.acceptedVariations,
    })
    .from(verbConjugations)
    .innerJoin(
      verbConjugationForms,
      and(
        eq(verbConjugationForms.conjugationId, verbConjugations.id),
        inArray(verbConjugationForms.subjectCode, [
          ...input.requiredSubjectCodes,
        ]),
      ),
    )
    .where(
      and(
        eq(verbConjugations.languageId, input.languageId),
        eq(verbConjugations.learningItemId, input.learningItemId),
        eq(verbConjugations.tenseCode, input.tenseCode),
        eq(verbConjugations.status, "published"),
      ),
    );

  const first = rows[0];
  if (!first) return null;
  const forms: PublishedConjugationForms["forms"] = {};
  for (const row of rows) {
    forms[row.subjectCode] = {
      form: row.form,
      acceptedVariations: row.acceptedVariations,
    };
  }
  if (Object.keys(forms).length !== input.requiredSubjectCodes.length) {
    return null;
  }
  return {
    learningItemId: input.learningItemId,
    tenseCode: input.tenseCode,
    classification: first.classification,
    forms,
  };
}
