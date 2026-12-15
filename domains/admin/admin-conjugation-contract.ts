import { z } from "zod";

import {
  CONJUGATION_CLASSIFICATIONS,
  CONJUGATION_COVERAGE_STATUSES,
  CONJUGATION_EXPLANATION_MAX_LENGTH,
  CONJUGATION_FORM_MAX_LENGTH,
  CONJUGATION_VARIATIONS_MAX,
} from "@/domains/curriculum/conjugation";

import { CURRICULUM_STATUSES } from "./admin-api-contract";

/**
 * Wire contract for the Grammar Practice conjugation content endpoints under
 * `/api/v1/admin/conjugations` (spec 28 Unit 2). Defined once and reused by
 * the route handlers (to build and check responses) and the React Admin
 * `dataProvider` (to validate what came back), like every contract in the
 * Admin adapter — pure and framework-free, so a `"use client"` module can
 * value-import it.
 *
 * Authority is on the server: the actor is the session, the verb is the path,
 * and nothing in a body can name another user, another verb, or **where a form
 * came from** — whether a form is generated or authored is derived from its
 * text (`deriveFormOrigins`), so it cannot be claimed.
 */

const uuidLike = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    "Invalid UUID",
  );

/** What the coverage list shows per page. The server caps any request at `CONJUGATION_LIST_MAX_PAGE_SIZE`. */
export const CONJUGATION_LIST_PAGE_SIZE = 25;
export const CONJUGATION_LIST_MAX_PAGE_SIZE = 100;

/** The list's one ordering — level, then curriculum position — which is the repository's. Any other sort is refused. */
export const CONJUGATION_LIST_SORT = {
  field: "level_position",
  order: "ASC",
} as const;

/** The longest search the list accepts; the screen cuts a longer one rather than send a request the server would refuse. */
export const CONJUGATION_SEARCH_MAX = 100;

/** The longest reason an Admin may give for withdrawing a conjugation. Recorded in the audit event. */
export const CONJUGATION_ARCHIVE_REASON_MAX = 200;

/** A chart never has more subjects than this; a bound on what a request may carry, not a statement about any language. */
const MAX_SUBJECTS_PER_REQUEST = 12;

const tenseCodeSchema = z.string().trim().min(1).max(64);
const subjectCodeSchema = z.string().trim().min(1).max(32);

const coverageStatusSchema = z.enum(CONJUGATION_COVERAGE_STATUSES);
const classificationSchema = z.enum(CONJUGATION_CLASSIFICATIONS);

/* -------------------------------------------------------------------------- */
/* Coverage list                                                              */
/* -------------------------------------------------------------------------- */

/**
 * `GET /api/v1/admin/conjugations` query string. `language` is required (the
 * list is read one language at a time); `tense` defaults to the language's
 * first. `.strict()`: a sort, or any parameter this endpoint does not
 * implement, is a 422 — never silently ignored. Pages by `offset` and reports
 * a real `total`.
 */
export const adminConjugationListQuerySchema = z
  .object({
    language: uuidLike,
    tense: tenseCodeSchema.optional(),
    level: uuidLike.optional(),
    coverage: coverageStatusSchema.optional(),
    search: z.string().trim().min(1).max(CONJUGATION_SEARCH_MAX).optional(),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(CONJUGATION_LIST_MAX_PAGE_SIZE)
      .default(CONJUGATION_LIST_PAGE_SIZE),
  })
  .strict();
export type AdminConjugationListQuery = z.infer<
  typeof adminConjugationListQuerySchema
>;

/**
 * One verb and where its conjugation stands. `id` is the **verb's**
 * learning-item id — the canonical identity (spec 28 §21: no duplicated
 * vocabulary) and the id the editor's URL names.
 */
export const adminConjugationRowSchema = z.object({
  id: z.string().min(1),
  term: z.string(),
  meaning: z.string(),
  levelNumber: z.number().int(),
  coverage: coverageStatusSchema,
  /** `null` while nothing has been started. */
  classification: classificationSchema.nullable(),
  /** How many subjects have a *live* form, out of the page's `subjectCount`. */
  formCount: z.number().int().nonnegative(),
});
export type AdminConjugationRow = z.infer<typeof adminConjugationRowSchema>;

const tenseSchema = z.object({ code: z.string().min(1), label: z.string() });

export const adminConjugationCountsSchema = z.object({
  missing: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  published: z.number().int().nonnegative(),
  changes_pending: z.number().int().nonnegative(),
  archived: z.number().int().nonnegative(),
});
export type AdminConjugationCounts = z.infer<
  typeof adminConjugationCountsSchema
>;

export const adminConjugationPageSchema = z.object({
  items: z.array(adminConjugationRowSchema),
  /** How many verbs match the filters — the whole list, not this page. */
  total: z.number().int().nonnegative(),
  /** Every coverage state's size for the language and tense, whatever the filters (the header's numbers). */
  counts: adminConjugationCountsSchema,
  /** The tense this list is about, and the ones the language offers. */
  tense: tenseSchema,
  tenses: z.array(tenseSchema).min(1),
  /** How many subjects a complete chart needs — the denominator of `formCount`. */
  subjectCount: z.number().int().positive(),
});
export type AdminConjugationPage = z.infer<typeof adminConjugationPageSchema>;

/* -------------------------------------------------------------------------- */
/* The editor                                                                 */
/* -------------------------------------------------------------------------- */

/** The `[learningItemId]` path segment: the canonical verb. */
export const adminConjugationPathSchema = z.object({
  learningItemId: uuidLike,
});

/** `GET /api/v1/admin/conjugations/[learningItemId]?tense=` — the tense defaults to the language's first. */
export const adminConjugationEditorQuerySchema = z
  .object({ tense: tenseCodeSchema.optional() })
  .strict();
export type AdminConjugationEditorQuery = z.infer<
  typeof adminConjugationEditorQuerySchema
>;

const subjectSchema = z.object({
  code: z.string().min(1),
  label: z.string(),
});

export const CONJUGATION_FORM_ORIGINS = ["generated", "authored"] as const;

const editorFormSchema = z.object({
  subjectCode: z.string().min(1),
  form: z.string(),
  acceptedVariations: z.array(z.string()),
  /** Where the form came from: the regular rules' own output, or a person's text. Derived, never claimed. */
  origin: z.enum(CONJUGATION_FORM_ORIGINS),
});

const editorContentSchema = z.object({
  /** `null` until the first save: classifying a verb is an explicit decision, never a default. */
  classification: classificationSchema.nullable(),
  explanation: z.string().nullable(),
  forms: z.array(editorFormSchema),
});
export type AdminConjugationEditorContent = z.infer<typeof editorContentSchema>;

export const CONJUGATION_RECORD_STATUSES = [
  "pending",
  "published",
  "archived",
] as const;

const issueSchema = z.object({
  code: z.string().min(1),
  subjectCode: z.string().min(1).optional(),
  message: z.string(),
});

export const CONJUGATION_GENERATION_FAILURES = [
  "unsupported_tense",
  "unsupported_infinitive",
  "needs_authored_forms",
  "known_irregular",
] as const;

export const adminConjugationEditorSchema = z.object({
  /** The verb's learning-item id. */
  id: z.string().min(1),
  verb: z.object({
    /** The verb's language — what the verb's lesson is addressed by (the lesson's editor takes the language in its address). */
    languageId: z.string().min(1),
    /** The language's code. The editor checks what is typed against the same rules the server does, and they are the language's. */
    languageCode: z.string().min(1),
    term: z.string(),
    meaning: z.string(),
    levelNumber: z.number().int(),
    /** The vocabulary item's own status — unrelated to the conjugation's. */
    status: z.enum(CURRICULUM_STATUSES),
  }),
  tense: tenseSchema,
  /** Every subject a complete chart needs, in chart order. */
  subjects: z.array(subjectSchema).min(1),
  /** `null` while nothing has been saved for this verb and tense. */
  record: z
    .object({
      status: z.enum(CONJUGATION_RECORD_STATUSES),
      /** Send it back with every command; a stale one is a conflict. */
      version: z.number().int().positive(),
      /** An unpublished edit to a live conjugation is waiting. */
      hasDraft: z.boolean(),
    })
    .nullable(),
  /** What the editor shows and edits: the open draft when there is one, otherwise what is stored. */
  content: editorContentSchema,
  /** What learners see — present only when an open draft makes it differ from `content`. */
  live: editorContentSchema.nullable(),
  /**
   * What the regular rules suggest for this verb: a suggestion, never saved
   * until a person saves it. `unavailable` says why the rules decline, in words.
   */
  generation: z.discriminatedUnion("status", [
    z.object({
      status: z.literal("available"),
      forms: z.record(z.string(), z.string()),
    }),
    z.object({
      status: z.literal("unavailable"),
      reason: z.enum(CONJUGATION_GENERATION_FAILURES),
      message: z.string(),
    }),
  ]),
  readiness: z.object({
    /** Whether Publish would be accepted right now (before who is asking). */
    ready: z.boolean(),
    /** What stands in the way of publishing what is shown. */
    issues: z.array(issueSchema),
  }),
});
export type AdminConjugationEditor = z.infer<
  typeof adminConjugationEditorSchema
>;

/* -------------------------------------------------------------------------- */
/* Commands                                                                   */
/* -------------------------------------------------------------------------- */

const expectedVersionSchema = z.number().int().positive();

/**
 * One subject's form as the editor sends it. Forms that are blank are simply
 * not sent — a subject with no entry has no form — and **nothing here says
 * where a form came from**: the server derives that from the text.
 */
const formInputSchema = z
  .object({
    subjectCode: subjectCodeSchema,
    form: z.string().trim().min(1).max(CONJUGATION_FORM_MAX_LENGTH),
    acceptedVariations: z
      .array(z.string().trim().min(1).max(CONJUGATION_FORM_MAX_LENGTH))
      .max(CONJUGATION_VARIATIONS_MAX),
  })
  .strict();

/**
 * `PATCH /api/v1/admin/conjugations/[learningItemId]` — saves a verb's
 * conjugation content for a tense (a writer or an Admin). The body is the
 * whole of what the editor shows — a snapshot, not a partial change — because
 * a draft is a snapshot and applying one is a replacement.
 *
 * `expectedVersion` is `null` when the editor is creating the conjugation, and
 * otherwise the version it last saw; a stale one is a 409. The verb being
 * changed is the one in the URL; nothing in the body can name another.
 */
export const adminConjugationSaveRequestSchema = z
  .object({
    tense: tenseCodeSchema,
    expectedVersion: expectedVersionSchema.nullable(),
    classification: classificationSchema,
    explanation: z
      .string()
      .trim()
      .max(CONJUGATION_EXPLANATION_MAX_LENGTH)
      .nullable(),
    forms: z.array(formInputSchema).max(MAX_SUBJECTS_PER_REQUEST),
    idempotencyKey: uuidLike,
  })
  .strict()
  .refine(
    (body) =>
      new Set(body.forms.map((entry) => entry.subjectCode)).size ===
      body.forms.length,
    { message: "A subject can have only one form." },
  );
export type AdminConjugationSaveRequest = z.infer<
  typeof adminConjugationSaveRequestSchema
>;

/** `POST …/publish` — Admin only. Publishes a pending conjugation, or applies the open draft of a live one. */
export const adminConjugationPublishRequestSchema = z
  .object({
    tense: tenseCodeSchema,
    expectedVersion: expectedVersionSchema,
    idempotencyKey: uuidLike,
  })
  .strict();
export type AdminConjugationPublishRequest = z.infer<
  typeof adminConjugationPublishRequestSchema
>;

/** `POST …/archive` — Admin only. Withdraws a conjugation from learners, discarding any open draft. */
export const adminConjugationArchiveRequestSchema = z
  .object({
    tense: tenseCodeSchema,
    expectedVersion: expectedVersionSchema,
    reason: z
      .string()
      .trim()
      .min(1)
      .max(CONJUGATION_ARCHIVE_REASON_MAX)
      .optional(),
    idempotencyKey: uuidLike,
  })
  .strict();
export type AdminConjugationArchiveRequest = z.infer<
  typeof adminConjugationArchiveRequestSchema
>;

/** `POST …/restore` — Admin only. An archived conjugation comes back as pending, never straight to published. */
export const adminConjugationRestoreRequestSchema = z
  .object({
    tense: tenseCodeSchema,
    expectedVersion: expectedVersionSchema,
    idempotencyKey: uuidLike,
  })
  .strict();
export type AdminConjugationRestoreRequest = z.infer<
  typeof adminConjugationRestoreRequestSchema
>;

/** `POST …/discard-draft` — a writer or an Admin. Throws away a live conjugation's unpublished edit. */
export const adminConjugationDiscardDraftRequestSchema = z
  .object({
    tense: tenseCodeSchema,
    expectedVersion: expectedVersionSchema,
    idempotencyKey: uuidLike,
  })
  .strict();
export type AdminConjugationDiscardDraftRequest = z.infer<
  typeof adminConjugationDiscardDraftRequestSchema
>;

/** What every command answers: where the conjugation stands now. */
export const adminConjugationCommandResultSchema = z.object({
  id: z.string().min(1),
  tense: z.string().min(1),
  status: z.enum(CONJUGATION_RECORD_STATUSES),
  /** The new concurrency token. */
  version: z.number().int().positive(),
  hasDraft: z.boolean(),
  /** `false` only for a save that changed nothing. */
  changed: z.boolean(),
});
export type AdminConjugationCommandResult = z.infer<
  typeof adminConjugationCommandResultSchema
>;
