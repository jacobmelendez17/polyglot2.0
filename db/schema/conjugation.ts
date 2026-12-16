import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { timestamps } from "./columns";
import { curriculumStatusEnum, learningItems } from "./curriculum";
import { languages } from "./languages";
import { users } from "./users";

/**
 * Spec 28 §6, §8 — Grammar Practice's conjugation model.
 *
 * Three tables, split the way spec 28 §21 asks ("separate official conjugation
 * content from learner progress"): `verb_conjugations` and
 * `verb_conjugation_forms` are official content an administrator owns;
 * `user_conjugation_progress` is one learner's state. None of them is a
 * learning item. A conjugated form is never its own vocabulary item (§6) —
 * everything here points at the existing canonical verb.
 *
 * The tense and the grammatical subject are `text` codes defined by language
 * configuration in code (`domains/curriculum/conjugation`), not Postgres enums:
 * spec 28 §5.3 says tenses are driven by language-specific configuration, and
 * which later tenses exist is explicitly undecided (§23). Adding one is a
 * configuration change, not a migration.
 */

/**
 * Whether a verb follows the language's regular pattern *for one tense*
 * (spec 28 §8.2: "irregularity must be classified per tense, not solely per
 * infinitive" — a verb may be regular in one tense and irregular in another).
 */
export const conjugationClassificationEnum = pgEnum(
  "conjugation_classification",
  ["regular", "irregular"],
);
export type ConjugationClassification =
  (typeof conjugationClassificationEnum.enumValues)[number];

/**
 * Where one conjugated form came from (spec 28 §16.1): `generated` by the
 * deterministic regular rules, or `authored` by an administrator (an override
 * of a generated form, or an irregular form). Stored so the Admin interface
 * can tell the two apart and so a regeneration never silently replaces
 * authored work.
 */
export const conjugationFormOriginEnum = pgEnum("conjugation_form_origin", [
  "generated",
  "authored",
]);
export type ConjugationFormOrigin =
  (typeof conjugationFormOriginEnum.enumValues)[number];

/**
 * The three active progression stages and Mastered (spec 28 §9). "New" is not
 * a value: like `user_item_progress`, a progress row exists only once the
 * learner has entered the progression, so no row means New. Mastered is the
 * end state of the three stages, not a fourth stage (§9). These are stable
 * identifiers, not learner-facing labels — the labels are an open decision
 * (§23, "Stage labels"), so nothing here may be shown to a learner as-is.
 */
export const conjugationStageEnum = pgEnum("conjugation_stage", [
  "stage_1",
  "stage_2",
  "stage_3",
  "mastered",
]);
export type ConjugationStage = (typeof conjugationStageEnum.enumValues)[number];

/**
 * One verb's conjugation content for one tense (spec 28 §16): "hablar,
 * present indicative, regular". At most one per verb and tense. It carries no
 * learner state.
 *
 * `(learning_item_id, language_id)` is a composite foreign key onto
 * `learning_items`, the same way `user_item_progress` does it, so a row whose
 * language disagrees with its verb's is unrepresentable.
 *
 * `status` reuses the curriculum publication enum and defaults to `pending`,
 * like a new learning item: nothing is learner-visible until it is published,
 * and no guessed irregular conjugation can be (spec 28 §16.2). The Admin
 * workflow that authors, publishes and withdraws it is
 * `domains/admin/conjugation-content-service.ts`.
 */
export const verbConjugations = pgTable(
  "verb_conjugations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    learningItemId: uuid("learning_item_id").notNull(),
    languageId: uuid("language_id").notNull(),
    tenseCode: text("tense_code").notNull(),
    classification: conjugationClassificationEnum("classification").notNull(),
    status: curriculumStatusEnum("status").notNull().default("pending"),
    /**
     * Optimistic-concurrency token for the Admin editor (spec 28 Unit 2): it
     * moves on every change to this conjugation — its content, its draft, its
     * status — so a save or a publish made from a stale screen is refused
     * instead of overwriting someone else's work. Learners never read it.
     */
    version: integer("version").notNull().default(1),
    /** An administrator's supporting explanation, mainly for an irregular tense (spec 28 §16.2). Null when there is none. */
    explanation: text("explanation"),
    ...timestamps(),
  },
  (t) => [
    // One conjugation per verb and tense; also serves lookups by verb through its leftmost prefix.
    unique("verb_conjugations_item_tense_key").on(
      t.learningItemId,
      t.tenseCode,
    ),
    foreignKey({
      name: "verb_conjugations_learning_item_language_fk",
      columns: [t.learningItemId, t.languageId],
      foreignColumns: [learningItems.id, learningItems.languageId],
    }).onDelete("restrict"),
    check(
      "verb_conjugations_tense_code_not_blank",
      sql`length(btrim(${t.tenseCode})) > 0`,
    ),
    check(
      "verb_conjugations_explanation_not_blank",
      sql`${t.explanation} is null or length(btrim(${t.explanation})) > 0`,
    ),
    check("verb_conjugations_version_positive", sql`${t.version} > 0`),
  ],
);

/**
 * The answer for one grammatical subject of a conjugation (spec 28 §10: six
 * subjects for Mexican Spanish, no `vosotros`). A conjugation is practiceable
 * only when every subject the language requires has a form — the reader
 * checks that, rather than this table forcing six rows to exist at once, so
 * an administrator can build a table up one form at a time while it is still
 * `pending`.
 *
 * Owned by its conjugation: deleting a conjugation deletes its forms.
 */
export const verbConjugationForms = pgTable(
  "verb_conjugation_forms",
  {
    conjugationId: uuid("conjugation_id")
      .notNull()
      .references(() => verbConjugations.id, { onDelete: "cascade" }),
    subjectCode: text("subject_code").notNull(),
    form: text("form").notNull(),
    origin: conjugationFormOriginEnum("origin").notNull(),
    /**
     * Other answers an administrator has approved for this subject (spec 28
     * §16.2, "Accepted answer variations"). Plain approved strings, in the
     * order they were entered: how strictly an answer is compared with them —
     * accents, spelling — is an open decision (§23, "Answer tolerance") and
     * belongs to grading, not to this column.
     */
    acceptedVariations: text("accepted_variations")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.conjugationId, t.subjectCode] }),
    check(
      "verb_conjugation_forms_form_not_blank",
      sql`length(btrim(${t.form})) > 0`,
    ),
  ],
);

/**
 * An unpublished edit to a conjugation that is already live (spec 28 Unit 2),
 * mirroring `curriculum_item_drafts`: the live `verb_conjugations` and
 * `verb_conjugation_forms` rows stay exactly as learners see them while a
 * draft exists, and the Admin editor reads and writes this row instead.
 * Publishing applies it to the live rows and deletes it.
 *
 * `data` is a full snapshot of the editable content (classification,
 * explanation, and each subject's form and accepted variations) — disposable
 * staging state, not a second permanent copy of the model. A conjugation that
 * has never been published has no draft: it is edited in place at `pending`,
 * because there is no live version to protect.
 *
 * At most one open draft per conjugation, by the primary key, not a convention.
 */
export const verbConjugationDrafts = pgTable(
  "verb_conjugation_drafts",
  {
    conjugationId: uuid("conjugation_id")
      .primaryKey()
      .references(() => verbConjugations.id, { onDelete: "cascade" }),
    data: jsonb("data").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    ...timestamps(),
  },
  (t) => [
    // Serves the `ON DELETE RESTRICT` lookup from `users`, as on `curriculum_item_drafts`.
    index("verb_conjugation_drafts_created_by_idx").on(t.createdBy),
    check(
      "verb_conjugation_drafts_data_is_object",
      sql`jsonb_typeof(${t.data}) = 'object'`,
    ),
  ],
);

/**
 * One learner's Grammar Practice progress for one verb in one tense (spec 28
 * §6), entirely separate from the core vocabulary SRS: nothing here is read
 * by, or written to, `user_item_progress`. A row exists only once the learner
 * has entered the progression, so "New" is the absence of a row.
 *
 * `next_review_at` is nullable and has no default: how long a learner waits
 * between stages is an unresolved product decision (spec 28 §23, "SRS
 * intervals"), so no schedule is invented here. It is the writer's job —
 * a later unit, once the intervals are approved — to set it.
 *
 * `language_id` is denormalized exactly as on `user_item_progress`, purely so
 * the due-review query can be indexed by user, language and time, and is kept
 * honest by the same composite foreign key. The reference is to the canonical
 * verb, not to a `verb_conjugations` row, so a learner's progress survives an
 * administrator re-authoring or unpublishing the content (spec 28 §21).
 */
export const userConjugationProgress = pgTable(
  "user_conjugation_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    learningItemId: uuid("learning_item_id").notNull(),
    languageId: uuid("language_id").notNull(),
    tenseCode: text("tense_code").notNull(),
    stage: conjugationStageEnum("stage").notNull(),
    nextReviewAt: timestamp("next_review_at", { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    // Named explicitly: drizzle's generated name for this three-column key is
    // 64 characters, one past Postgres's 63-byte identifier limit, which would
    // be silently truncated in the database but not in the migration file.
    primaryKey({
      name: "user_conjugation_progress_pkey",
      columns: [t.userId, t.learningItemId, t.tenseCode],
    }),
    foreignKey({
      name: "user_conjugation_progress_learning_item_language_fk",
      columns: [t.learningItemId, t.languageId],
      foreignColumns: [learningItems.id, learningItems.languageId],
    }).onDelete("restrict"),
    // The due-review path, mirroring `user_item_progress_due_review_idx`.
    index("user_conjugation_progress_due_review_idx").on(
      t.userId,
      t.languageId,
      t.nextReviewAt,
    ),
  ],
);

/**
 * Which of the two lesson shapes spec 28 §8 describes a lesson is: `shared`
 * (§8.1 — one regular lesson per ending and tense, taught once with the first
 * eligible verb of that ending as the example) or `irregular` (§8.2 — one
 * dedicated lesson per irregular verb and tense).
 */
export const conjugationLessonKindEnum = pgEnum("conjugation_lesson_kind", [
  "shared",
  "irregular",
]);
export type ConjugationLessonKind =
  (typeof conjugationLessonKindEnum.enumValues)[number];

/**
 * One authored conjugation lesson (spec 28 §8, §16.3), the official teaching
 * content a learner reads before the comprehension quiz. It carries no learner
 * state, and it is not a learning item.
 *
 * - A **shared** lesson is addressed by `(language, tense, group_code)`, where
 *   the group is a regular ending configured for the language (`ar`, `er`,
 *   `ir`). Which verb is the lesson's example is decided per learner at
 *   session time, never stored here.
 * - An **irregular** lesson belongs to one verb's conjugation
 *   (`conjugation_id`), so irregularity is classified per tense (§8.2).
 *
 * `content` is what learners read; `draft` is an unpublished edit to a lesson
 * that is already live (the owner's "old version stays live" rule, the same one
 * `verb_conjugation_drafts` applies to forms). A lesson is one document, so its
 * draft is a second document on the same row rather than a second table. A
 * lesson that has never been published has no draft: it is edited in place.
 *
 * `status` reuses the curriculum publication enum and defaults to `pending`:
 * nothing is learner-visible until an Admin publishes it. `version` moves on
 * every change (content, draft, status) and is the Admin editor's concurrency
 * token.
 *
 * `(id, language_id)` is unique only so a completion can carry the language and
 * have the database keep it honest, the way `user_conjugation_progress` does.
 */
export const conjugationLessons = pgTable(
  "conjugation_lessons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    languageId: uuid("language_id")
      .notNull()
      .references(() => languages.id, { onDelete: "restrict" }),
    tenseCode: text("tense_code").notNull(),
    kind: conjugationLessonKindEnum("kind").notNull(),
    /** Shared lessons only: the regular ending group (`ar`). */
    groupCode: text("group_code"),
    /** Irregular lessons only: the conjugation this lesson teaches. */
    conjugationId: uuid("conjugation_id").references(
      () => verbConjugations.id,
      { onDelete: "restrict" },
    ),
    status: curriculumStatusEnum("status").notNull().default("pending"),
    content: jsonb("content").notNull(),
    draft: jsonb("draft"),
    version: integer("version").notNull().default(1),
    ...timestamps(),
  },
  (t) => [
    unique("conjugation_lessons_id_language_key").on(t.id, t.languageId),
    // One shared lesson per language, tense and group. A NULL group (an
    // irregular lesson) never collides, so this constrains shared lessons only.
    unique("conjugation_lessons_shared_key").on(
      t.languageId,
      t.tenseCode,
      t.groupCode,
    ),
    // One lesson per conjugation; NULL (a shared lesson) never collides.
    unique("conjugation_lessons_conjugation_key").on(t.conjugationId),
    check(
      "conjugation_lessons_kind_target",
      sql`(${t.kind} = 'shared' and ${t.groupCode} is not null and ${t.conjugationId} is null)
        or (${t.kind} = 'irregular' and ${t.conjugationId} is not null and ${t.groupCode} is null)`,
    ),
    check(
      "conjugation_lessons_tense_code_not_blank",
      sql`length(btrim(${t.tenseCode})) > 0`,
    ),
    check(
      "conjugation_lessons_group_code_not_blank",
      sql`${t.groupCode} is null or length(btrim(${t.groupCode})) > 0`,
    ),
    check(
      "conjugation_lessons_content_is_object",
      sql`jsonb_typeof(${t.content}) = 'object'`,
    ),
    check(
      "conjugation_lessons_draft_is_object",
      sql`${t.draft} is null or jsonb_typeof(${t.draft}) = 'object'`,
    ),
    check("conjugation_lessons_version_positive", sql`${t.version} > 0`),
  ],
);

/**
 * That one learner finished one lesson's comprehension quiz (spec 28 §8.4).
 * Lesson completion is tracked apart from any verb's progression (§8.1: "Regular
 * lesson completion must be tracked separately from individual verb
 * progression"), so completing the shared -AR lesson does not enroll any verb
 * and a later replay never touches this row (§7.4).
 *
 * The row is the proof; there is nothing to update. It references the lesson
 * with `RESTRICT`, so a lesson somebody has completed cannot be deleted from
 * under them — an Admin archives it instead, and the learner keeps their
 * completion. `user_id` cascades with the account.
 */
export const userConjugationLessonCompletions = pgTable(
  "user_conjugation_lesson_completions",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: uuid("lesson_id").notNull(),
    languageId: uuid("language_id").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
    ...timestamps(),
  },
  (t) => [
    primaryKey({
      name: "user_conjugation_lesson_completions_pkey",
      columns: [t.userId, t.lessonId],
    }),
    foreignKey({
      name: "user_conjugation_lesson_completions_lesson_language_fk",
      columns: [t.lessonId, t.languageId],
      foreignColumns: [conjugationLessons.id, conjugationLessons.languageId],
    }).onDelete("restrict"),
    // The setup page's read: every lesson one learner has completed in one language.
    index("user_conjugation_lesson_completions_user_language_idx").on(
      t.userId,
      t.languageId,
    ),
  ],
);

/**
 * Which exercise a stage asks for (spec 28 §9): the chart for Stage 1, simple
 * sentences for Stage 2, complex sentences for Stage 3. A Mastered item is only
 * ever practiced as a supplemental exercise, and the learner picks which. The
 * two sentence kinds also say what an authored sentence is.
 */
export const conjugationExerciseKindEnum = pgEnum("conjugation_exercise_kind", [
  "chart",
  "simple",
  "complex",
]);
export type ConjugationExerciseKind =
  (typeof conjugationExerciseKindEnum.enumValues)[number];

/** Whether an exercise is still being answered. A finished one has changed the learner's stage once, and never changes it again. */
export const conjugationAttemptStatusEnum = pgEnum(
  "conjugation_attempt_status",
  ["in_progress", "finished"],
);
export type ConjugationAttemptStatus =
  (typeof conjugationAttemptStatusEnum.enumValues)[number];

/**
 * One authored practice sentence (spec 28 §9, §16): one subject's sentence for
 * one verb and tense, with a single blank (`___`) the learner fills with the
 * conjugated form. It is official content, owned by an administrator, and it
 * carries no learner state.
 *
 * `kind` says which stage uses it — `simple` for Stage 2, `complex` for Stage
 * 3. A stage is practiceable once every subject the language requires has a
 * published sentence of that kind (the reader checks; the table does not force
 * six rows to exist at once, so a set can be built up while it is `pending`).
 *
 * `available_from_level` is the level number from which a learner may be given
 * the sentence — by default the verb's own level — so a sentence can lean on
 * vocabulary the learner has not met yet without being shown too early.
 *
 * `status` reuses the curriculum publication enum and defaults to `pending`:
 * nothing is learner-visible until an Admin publishes it. `version` moves on
 * every change and is the Admin editor's concurrency token.
 */
export const conjugationSentences = pgTable(
  "conjugation_sentences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    learningItemId: uuid("learning_item_id").notNull(),
    languageId: uuid("language_id").notNull(),
    tenseCode: text("tense_code").notNull(),
    subjectCode: text("subject_code").notNull(),
    kind: conjugationExerciseKindEnum("kind").notNull(),
    status: curriculumStatusEnum("status").notNull().default("pending"),
    /** The sentence with its one blank written `___`. */
    text: text("text").notNull(),
    /** What the sentence means, in the learner's own language. */
    translation: text("translation").notNull(),
    /** The conjugated form that fills the blank. */
    answer: text("answer").notNull(),
    /** Other forms an administrator accepts for the blank, in the order entered. */
    acceptedVariations: text("accepted_variations")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    availableFromLevel: integer("available_from_level").notNull(),
    version: integer("version").notNull().default(1),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      name: "conjugation_sentences_learning_item_language_fk",
      columns: [t.learningItemId, t.languageId],
      foreignColumns: [learningItems.id, learningItems.languageId],
    }).onDelete("restrict"),
    // The learner read: one verb's sentences for a tense and kind. Also serves the Admin list for a verb.
    index("conjugation_sentences_lookup_idx").on(
      t.languageId,
      t.learningItemId,
      t.tenseCode,
      t.kind,
    ),
    check(
      "conjugation_sentences_kind_is_sentence",
      sql`${t.kind} in ('simple', 'complex')`,
    ),
    check(
      "conjugation_sentences_tense_code_not_blank",
      sql`length(btrim(${t.tenseCode})) > 0`,
    ),
    check(
      "conjugation_sentences_subject_code_not_blank",
      sql`length(btrim(${t.subjectCode})) > 0`,
    ),
    check(
      "conjugation_sentences_text_not_blank",
      sql`length(btrim(${t.text})) > 0`,
    ),
    check(
      "conjugation_sentences_translation_not_blank",
      sql`length(btrim(${t.translation})) > 0`,
    ),
    check(
      "conjugation_sentences_answer_not_blank",
      sql`length(btrim(${t.answer})) > 0`,
    ),
    check(
      "conjugation_sentences_available_from_level_positive",
      sql`${t.availableFromLevel} > 0`,
    ),
    check("conjugation_sentences_version_positive", sql`${t.version} > 0`),
  ],
);

/**
 * One learner's go at one exercise — the chart for a verb and tense, or one
 * set of six sentences (spec 28 §9). It is the record the session works from,
 * so nothing about the exercise's progress lives in the browser: the answers
 * are rows (see `user_conjugation_answers`) and the state of the exercise is
 * worked out from them.
 *
 * An attempt changes the learner's stage **once**, when its last answer is
 * right: `is_clean`, `stage_after` and `next_review_at` are written then, in
 * the same transaction as the progress row, and the attempt is `finished`.
 * Leaving halfway leaves it `in_progress` with its answers kept, to be picked
 * up within a day; after that the exercise starts again.
 *
 * A **supplemental** attempt is practice of a Mastered item: it never writes a
 * progress row, so a mistake can never take mastery away.
 *
 * `prompts` is set for a sentence exercise only: which sentence was given for
 * each subject, fixed when the attempt began so a resumed exercise asks the
 * same six, and read next time to avoid giving the same one again.
 *
 * At most one attempt per learner, verb and tense is open at a time, by the
 * partial unique index, not by a convention.
 */
export const userConjugationAttempts = pgTable(
  "user_conjugation_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    learningItemId: uuid("learning_item_id").notNull(),
    languageId: uuid("language_id").notNull(),
    tenseCode: text("tense_code").notNull(),
    kind: conjugationExerciseKindEnum("kind").notNull(),
    isSupplemental: boolean("is_supplemental").notNull().default(false),
    /** The stage this exercise was for: `stage_1` for a new item's first chart, `mastered` for a supplemental one. */
    stageBefore: conjugationStageEnum("stage_before").notNull(),
    status: conjugationAttemptStatusEnum("status")
      .notNull()
      .default("in_progress"),
    prompts: jsonb("prompts"),
    /** Finished only: every subject was right on the first try. */
    isClean: boolean("is_clean"),
    /** Finished and graded only: where the item went. Null for a supplemental attempt, which moves nothing. */
    stageAfter: conjugationStageEnum("stage_after"),
    nextReviewAt: timestamp("next_review_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      name: "user_conjugation_attempts_learning_item_language_fk",
      columns: [t.learningItemId, t.languageId],
      foreignColumns: [learningItems.id, learningItems.languageId],
    }).onDelete("restrict"),
    uniqueIndex("user_conjugation_attempts_open_key")
      .on(t.userId, t.learningItemId, t.tenseCode)
      .where(sql`${t.status} = 'in_progress'`),
    // The item page's statistics and the "not the one shown last time" read.
    index("user_conjugation_attempts_user_item_idx").on(
      t.userId,
      t.learningItemId,
      t.tenseCode,
      t.createdAt,
    ),
    check(
      "user_conjugation_attempts_prompts_is_array",
      sql`${t.prompts} is null or jsonb_typeof(${t.prompts}) = 'array'`,
    ),
    check(
      "user_conjugation_attempts_finished_consistent",
      sql`(${t.status} = 'finished') = (${t.finishedAt} is not null and ${t.isClean} is not null)`,
    ),
  ],
);

/**
 * One typed answer in an attempt. The first answer for a subject is its first
 * try, and the first try alone decides whether the exercise was clean — so a
 * later correction is a new row and never rewrites what happened first.
 *
 * `sequence` orders the answers within the attempt and is assigned under the
 * attempt's row lock; `(attempt, subject, try)` is unique, which is what makes
 * a double-submitted answer record once. The answer a learner typed is stored
 * so the item page can show where they slip; it is never logged.
 */
export const userConjugationAnswers = pgTable(
  "user_conjugation_answers",
  {
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => userConjugationAttempts.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    subjectCode: text("subject_code").notNull(),
    tryNumber: integer("try_number").notNull(),
    answer: text("answer").notNull(),
    isCorrect: boolean("is_correct").notNull(),
    answeredAt: timestamp("answered_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({
      name: "user_conjugation_answers_pkey",
      columns: [t.attemptId, t.sequence],
    }),
    unique("user_conjugation_answers_try_key").on(
      t.attemptId,
      t.subjectCode,
      t.tryNumber,
    ),
    check("user_conjugation_answers_sequence_positive", sql`${t.sequence} > 0`),
    check("user_conjugation_answers_try_positive", sql`${t.tryNumber} > 0`),
    check(
      "user_conjugation_answers_answer_length",
      sql`length(${t.answer}) <= 200`,
    ),
  ],
);
