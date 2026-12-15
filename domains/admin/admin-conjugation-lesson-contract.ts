import { z } from "zod";

import {
  CONJUGATION_LESSON_ARCHIVE_REASON_MAX,
  CONJUGATION_LESSON_COVERAGE_STATUSES,
  CONJUGATION_LESSON_KINDS,
  CONJUGATION_LESSON_LIMITS,
  conjugationLessonContentSchema,
} from "@/domains/curriculum/conjugation";

/**
 * Wire contract for the Grammar Practice lesson endpoints under
 * `/api/v1/admin/conjugation-lessons` (spec 28 §16.3). Defined once and reused
 * by the route handlers (to build and check responses) and the React Admin
 * `dataProvider` (to validate what came back), like every contract in the Admin
 * adapter — pure and framework-free, so a `"use client"` module can value-import
 * it.
 *
 * Authority is on the server: the actor is the session, the lesson is the path
 * plus the language the screen names, and nothing in a body can name another
 * user or another lesson. A lesson is addressed by one path segment — a regular
 * group (`ar`) for a shared lesson, the verb's id for an irregular one — and the
 * tense travels beside it, so a second tense is a new value and not a new route.
 */

const uuidLike = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    "Invalid UUID",
  );

const tenseCodeSchema = z.string().trim().min(1).max(64);
const expectedVersionSchema = z.number().int().positive();

const lessonStatusSchema = z.enum(CONJUGATION_LESSON_COVERAGE_STATUSES);
const lessonKindSchema = z.enum(CONJUGATION_LESSON_KINDS);

/** The statuses a lesson that exists can have. A lesson nobody has started is `missing`, which is a coverage state and not a status. */
export const CONJUGATION_LESSON_RECORD_STATUSES = [
  "pending",
  "published",
  "archived",
] as const;

/** One path segment: a regular group or a verb id. Whether it names anything is the service's answer, so a stale address is a 404 and not a 422. */
export const adminConjugationLessonPathSchema = z.object({
  lessonKey: z.string().trim().min(1).max(64),
});

/* -------------------------------------------------------------------------- */
/* Coverage list (shared lessons)                                             */
/* -------------------------------------------------------------------------- */

/**
 * `GET /api/v1/admin/conjugation-lessons?language=&tense=` — where every shared
 * lesson stands for a language and tense. A language has only a handful of
 * regular groups, so the list is not paged. `.strict()`: any other parameter is
 * a 422, never silently ignored.
 */
export const adminConjugationLessonListQuerySchema = z
  .object({ language: uuidLike, tense: tenseCodeSchema.optional() })
  .strict();
export type AdminConjugationLessonListQuery = z.infer<
  typeof adminConjugationLessonListQuerySchema
>;

const tenseSchema = z.object({ code: z.string().min(1), label: z.string() });

export const adminConjugationLessonRowSchema = z.object({
  /** The lesson's address in a URL (the regular group). */
  key: z.string().min(1),
  title: z.string(),
  coverage: lessonStatusSchema,
});
export type AdminConjugationLessonRow = z.infer<
  typeof adminConjugationLessonRowSchema
>;

export const adminConjugationLessonListSchema = z.object({
  tense: tenseSchema,
  tenses: z.array(tenseSchema).min(1),
  items: z.array(adminConjugationLessonRowSchema),
});
export type AdminConjugationLessonList = z.infer<
  typeof adminConjugationLessonListSchema
>;

/* -------------------------------------------------------------------------- */
/* Editor                                                                     */
/* -------------------------------------------------------------------------- */

/** `GET /api/v1/admin/conjugation-lessons/[lessonKey]?language=&tense=` — the tense defaults to the language's first. */
export const adminConjugationLessonEditorQuerySchema = z
  .object({ language: uuidLike, tense: tenseCodeSchema.optional() })
  .strict();
export type AdminConjugationLessonEditorQuery = z.infer<
  typeof adminConjugationLessonEditorQuerySchema
>;

const issueSchema = z.object({
  code: z.string().min(1),
  field: z.string().min(1).optional(),
  index: z.number().int().nonnegative().optional(),
  message: z.string(),
});

const breakdownSchema = z.object({
  lead: z.string(),
  stem: z.string(),
  ending: z.string(),
  followsRegularPattern: z.boolean(),
});

const referenceSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("forms"),
      forms: z.array(
        z.object({
          subjectCode: z.string().min(1),
          subjectLabel: z.string(),
          form: z.string(),
          breakdown: breakdownSchema.nullable(),
        }),
      ),
    }),
    z.object({
      kind: z.literal("endings"),
      endings: z.array(
        z.object({
          subjectCode: z.string().min(1),
          subjectLabel: z.string(),
          ending: z.string(),
        }),
      ),
    }),
  ])
  .nullable();

export const adminConjugationLessonEditorSchema = z.object({
  key: z.string().min(1),
  kind: lessonKindSchema,
  title: z.string(),
  languageId: z.string().min(1),
  /** The language's code. The editor checks what is typed against the same rules the server does. */
  languageCode: z.string().min(1),
  tense: tenseSchema,
  /** Shared lessons: the regular group this lesson teaches. */
  group: z.object({ code: z.string().min(1), label: z.string() }).nullable(),
  /** Irregular lessons: the verb this lesson teaches. */
  verb: z
    .object({
      learningItemId: z.string().min(1),
      term: z.string(),
      meaning: z.string(),
      levelNumber: z.number().int(),
    })
    .nullable(),
  /** `null` while nothing has been saved for this lesson. */
  record: z
    .object({
      status: z.enum(CONJUGATION_LESSON_RECORD_STATUSES),
      /** Send it back with every command; a stale one is a conflict. */
      version: z.number().int().positive(),
      /** An unpublished edit to a live lesson is waiting. */
      hasDraft: z.boolean(),
    })
    .nullable(),
  /** What the editor shows and edits: the open draft when there is one, otherwise what is stored. */
  content: conjugationLessonContentSchema,
  /** What learners read — present only when an open draft makes it differ from `content`. */
  live: conjugationLessonContentSchema.nullable(),
  readiness: z.object({
    /** Whether Publish would be accepted right now (before who is asking). */
    ready: z.boolean(),
    /** What stands in the way of publishing what is shown. */
    issues: z.array(issueSchema),
  }),
  /** Context for the person writing — never saved. */
  reference: referenceSchema,
});
export type AdminConjugationLessonEditor = z.infer<
  typeof adminConjugationLessonEditorSchema
>;

/* -------------------------------------------------------------------------- */
/* Commands                                                                   */
/* -------------------------------------------------------------------------- */

/** A request may carry up to twice what a lesson may hold; the service's own check says exactly what is too long. This only bounds the body. */
const transportLimit = (limit: number) => limit * 2;

const paragraphInput = (limit: number) =>
  z.string().max(transportLimit(limit)).nullable();
const lineInput = (limit: number) => z.string().max(transportLimit(limit));

const lessonContentInputSchema = z
  .object({
    tenseUsage: paragraphInput(CONJUGATION_LESSON_LIMITS.tenseUsage),
    explanation: paragraphInput(CONJUGATION_LESSON_LIMITS.explanation),
    examples: z
      .array(
        z
          .object({
            sentence: lineInput(CONJUGATION_LESSON_LIMITS.sentence),
            translation: lineInput(CONJUGATION_LESSON_LIMITS.translation),
          })
          .strict(),
      )
      .max(transportLimit(CONJUGATION_LESSON_LIMITS.exampleCount)),
    commonMistakes: z
      .array(lineInput(CONJUGATION_LESSON_LIMITS.listItem))
      .max(transportLimit(CONJUGATION_LESSON_LIMITS.listCount)),
    usageNotes: z
      .array(lineInput(CONJUGATION_LESSON_LIMITS.listItem))
      .max(transportLimit(CONJUGATION_LESSON_LIMITS.listCount)),
    stemChanges: paragraphInput(CONJUGATION_LESSON_LIMITS.detail),
    spellingChanges: paragraphInput(CONJUGATION_LESSON_LIMITS.detail),
    irregularEndings: paragraphInput(CONJUGATION_LESSON_LIMITS.detail),
    similarPatterns: paragraphInput(CONJUGATION_LESSON_LIMITS.detail),
  })
  .strict();

/**
 * `PATCH /api/v1/admin/conjugation-lessons/[lessonKey]` — saves a lesson (a
 * writer or an Admin). The body is the whole of what the editor shows — a
 * snapshot, not a partial change — because a draft is a snapshot and applying
 * one is a replacement.
 *
 * `expectedVersion` is `null` when the editor is creating the lesson, and
 * otherwise the version it last saw; a stale one is a 409. The lesson being
 * changed is the one in the URL; nothing in the body can name another.
 */
export const adminConjugationLessonSaveRequestSchema = z
  .object({
    language: uuidLike,
    tense: tenseCodeSchema,
    expectedVersion: expectedVersionSchema.nullable(),
    content: lessonContentInputSchema,
    idempotencyKey: uuidLike,
  })
  .strict();
export type AdminConjugationLessonSaveRequest = z.infer<
  typeof adminConjugationLessonSaveRequestSchema
>;

const commandBase = {
  language: uuidLike,
  tense: tenseCodeSchema,
  expectedVersion: expectedVersionSchema,
  idempotencyKey: uuidLike,
};

/** `POST …/publish` — Admin only. Publishes a pending lesson, or applies the open draft of a live one. */
export const adminConjugationLessonPublishRequestSchema = z
  .object(commandBase)
  .strict();
export type AdminConjugationLessonPublishRequest = z.infer<
  typeof adminConjugationLessonPublishRequestSchema
>;

/** `POST …/archive` — Admin only. Withdraws a lesson from learners, discarding any open draft. */
export const adminConjugationLessonArchiveRequestSchema = z
  .object({
    ...commandBase,
    reason: z
      .string()
      .trim()
      .min(1)
      .max(CONJUGATION_LESSON_ARCHIVE_REASON_MAX)
      .optional(),
  })
  .strict();
export type AdminConjugationLessonArchiveRequest = z.infer<
  typeof adminConjugationLessonArchiveRequestSchema
>;

/** `POST …/restore` — Admin only. An archived lesson comes back as pending, never straight to published. */
export const adminConjugationLessonRestoreRequestSchema = z
  .object(commandBase)
  .strict();
export type AdminConjugationLessonRestoreRequest = z.infer<
  typeof adminConjugationLessonRestoreRequestSchema
>;

/** `POST …/discard-draft` — a writer or an Admin. Throws away a live lesson's unpublished edit. */
export const adminConjugationLessonDiscardDraftRequestSchema = z
  .object(commandBase)
  .strict();
export type AdminConjugationLessonDiscardDraftRequest = z.infer<
  typeof adminConjugationLessonDiscardDraftRequestSchema
>;

/** What every command answers: where the lesson stands now. */
export const adminConjugationLessonCommandResultSchema = z.object({
  key: z.string().min(1),
  tense: z.string().min(1),
  status: z.enum(CONJUGATION_LESSON_RECORD_STATUSES),
  /** The new concurrency token. */
  version: z.number().int().positive(),
  hasDraft: z.boolean(),
  /** `false` only for a save that changed nothing. */
  changed: z.boolean(),
});
export type AdminConjugationLessonCommandResult = z.infer<
  typeof adminConjugationLessonCommandResultSchema
>;
