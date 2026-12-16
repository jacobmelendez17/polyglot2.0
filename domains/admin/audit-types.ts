/**
 * Structured Admin audit action identifiers (spec 11 §48). This list grows
 * as later Admin units ship real mutations; add the new action here and
 * nowhere else. Bulk CSV/TSV import's own row mutations reuse
 * `CURRICULUM_ITEM_CREATED`/`_UPDATED`/`_MOVED` above rather than a separate
 * "import" action (spec 13, spec 17) — the `CURRICULUM_IMPORT_*` actions
 * below are spec 19's own import-*record* lifecycle (confirm/archive/delete),
 * distinct from the curriculum mutations an import causes.
 */
export const ADMIN_AUDIT_ACTIONS = [
  "CURRICULUM_ITEM_CREATED",
  "CURRICULUM_ITEM_UPDATED",
  "CURRICULUM_ITEM_PUBLISHED",
  "CURRICULUM_ITEM_ARCHIVED",
  "CURRICULUM_ITEM_DELETED",
  "CURRICULUM_ITEM_MOVED",
  "CURRICULUM_ITEM_REORDERED",
  "LEVEL_CREATED",
  "LEVEL_UPDATED",
  "GROUP_CREATED",
  "GROUP_UPDATED",
  "GROUP_ARCHIVED",
  "GROUP_REORDERED",
  "DUPLICATE_APPROVED",
  "SANDBOX_RESET",
  // Distinct from `SANDBOX_RESET`: this clears a real account's own
  // progress, not an isolated sandbox persona's. Architecture.md requires
  // any progress reset to be explicit and never silent — this action is
  // the audit trail for that requirement.
  "ACCOUNT_PROGRESS_RESET",
  "SANDBOX_LEVEL_SIMULATED",
  "SANDBOX_STAGE_CHANGED",
  "SANDBOX_REVIEWS_FORCED_DUE",
  // Time simulation is deliberately not built yet (2026-09-06 scope
  // decision — needs a clock abstraction reaching across domains/srs's
  // scheduling logic, not a contained admin-panel change). This action
  // stays declared, matching spec 11 §48's action list, but nothing
  // currently records it — see progress-tracker.md's Sandbox entry.
  "SANDBOX_TIME_CHANGED",
  // Spec 16 — setting the sandbox persona's curriculum mode. Audited like
  // every other sandbox control: it changes a persona, never the admin's
  // own learner preference, and the audit trail is what makes that
  // verifiable rather than merely intended.
  "SANDBOX_CURRICULUM_MODE_CHANGED",
  // Spec 12 (dictionary/lexicon). Mapping actions are recorded in the same
  // transaction as the mutation they describe; the two import actions are
  // recorded only when an operator id is configured for the import CLI (see
  // `domains/lexicon/lexicon-source-config.ts` — `lexical_imports` is the
  // durable operational record either way, and inventing a synthetic actor
  // to satisfy this table's foreign key would put a fictional user in the
  // permanent audit trail).
  "DICTIONARY_MAPPING_CHANGED",
  "DICTIONARY_MAPPING_CONFIRMED",
  "DICTIONARY_SENSE_SELECTED",
  "DICTIONARY_PRONUNCIATION_SELECTED",
  "DICTIONARY_IMPORT_COMPLETED",
  "DICTIONARY_IMPORT_ROLLED_BACK",
  // Spec 14 (decks). Admin-authored Polyglot decks are official content, so
  // every administrative change to one is audited exactly like a curriculum
  // change. Learner-owned personal decks are deliberately absent: they are
  // the learner's own private content, not an administrative mutation, and
  // recording them here would put ordinary learner activity in the admin
  // audit trail.
  "DECK_CREATED",
  "DECK_UPDATED",
  "DECK_DELETED",
  "DECK_ITEMS_CHANGED",
  "DECK_ITEMS_REORDERED",
  // Spec 17 — usage contexts (the tabs a word's examples are grouped under)
  // and the examples themselves. Authored content, so every change is
  // attributable like any other curriculum edit; a writer can make these,
  // and an Admin sees who did.
  "USAGE_CONTEXT_CHANGED",
  "ITEM_EXAMPLES_CHANGED",
  // Spec 18 — a grammar item's About content blocks, and an item's external
  // resource links. Both are official, learner-facing curriculum content
  // authored from either the Admin item page or the item page itself, so
  // both are attributable like any other curriculum edit.
  "GRAMMAR_CONTENT_BLOCKS_CHANGED",
  "ITEM_RESOURCES_CHANGED",
  // Spec 19 — the asynchronous import record's own lifecycle (never the
  // curriculum mutations it causes, which stay CURRICULUM_ITEM_*/above).
  "CURRICULUM_IMPORT_CONFIRMED",
  "CURRICULUM_IMPORT_ARCHIVED",
  "CURRICULUM_IMPORT_RESTORED",
  "CURRICULUM_IMPORT_DELETED",
  // Spec 26 Unit 6 — an Admin changed another real account's role. Recorded
  // in the same transaction as the role update itself (actor, target, before
  // and after role, reason, correlation id), so a role can never change
  // without a trace nor leave a trace of a change that did not happen. The
  // target is the Polyglot `users.id`, never a Clerk id or an email.
  "USER_ROLE_CHANGED",
  // Spec 28 Unit 2 — Grammar Practice conjugation content (a verb's forms for
  // one tense). Official, learner-facing content, so every change is
  // attributable: saving a chart (or an unpublished edit to a live one),
  // publishing it, withdrawing it, restoring it, and discarding an unpublished
  // edit. Recorded in the same transaction as the change they describe.
  "CONJUGATION_SAVED",
  "CONJUGATION_PUBLISHED",
  "CONJUGATION_ARCHIVED",
  "CONJUGATION_RESTORED",
  "CONJUGATION_DRAFT_DISCARDED",
  // Spec 28 — Grammar Practice conjugation lessons (§16.3): the same five
  // events for the teaching content a learner reads before the quiz, recorded
  // in the same transaction as the change they describe.
  "CONJUGATION_LESSON_SAVED",
  "CONJUGATION_LESSON_PUBLISHED",
  "CONJUGATION_LESSON_ARCHIVED",
  "CONJUGATION_LESSON_RESTORED",
  "CONJUGATION_LESSON_DRAFT_DISCARDED",
  // Spec 28 — Grammar Practice practice sentences (§16.4): the learner-facing
  // sentences a Stage 2 or 3 exercise is built from. A sentence is edited in
  // place (there is no draft layer), so each event records what it was before.
  "CONJUGATION_SENTENCE_SAVED",
  "CONJUGATION_SENTENCE_PUBLISHED",
  "CONJUGATION_SENTENCE_ARCHIVED",
  "CONJUGATION_SENTENCE_RESTORED",
  "CONJUGATION_SENTENCE_DELETED",
] as const;

export type AdminAuditAction = (typeof ADMIN_AUDIT_ACTIONS)[number];

/** One persisted administrative mutation record (spec 11 §47). */
export interface AdminAuditEvent {
  id: string;
  actorUserId: string;
  action: AdminAuditAction;
  resourceType: string;
  resourceId: string | null;
  beforeData: unknown;
  afterData: unknown;
  reason: string | null;
  correlationId: string | null;
  createdAt: Date;
}

/**
 * Input to `recordAuditEvent`. The caller is responsible for having already
 * authorized the action being recorded — this domain only writes down what
 * happened, it does not re-check `canAccessAdminArea`/`canManageCurriculum`
 * itself, matching how `domains/srs`'s `insertReviewEvent` trusts its caller.
 */
export type RecordAuditEventInput = {
  actorUserId: string;
  action: AdminAuditAction;
  resourceType: string;
  resourceId?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  /**
   * Overrides the row's `createdAt` instead of the database's `now()`
   * default. Omit for normal use — every real audit event is its own
   * request/transaction in production, so `now()` differs naturally between
   * them. This exists for callers that need to pin the exact moment (a
   * backfill, or aligning with a mutation decided slightly earlier in the
   * same transaction) and for deterministic tests — Postgres's unqualified
   * `now()` returns the *transaction-start* time for every statement in a
   * transaction, so several events inserted in one transaction would
   * otherwise all land on the identical timestamp.
   */
  createdAt?: Date;
  reason?: string | null;
  correlationId?: string | null;
};

export type AuditEventFilters = {
  actorUserId?: string;
  action?: AdminAuditAction;
  resourceType?: string;
  resourceId?: string;
  /** Inclusive lower bound on `createdAt`. */
  from?: Date;
  /** Inclusive upper bound on `createdAt`. */
  to?: Date;
};

export type GetAuditEventsInput = AuditEventFilters & {
  limit: number;
  /** Opaque cursor from a previous page's `nextCursor`; omit for the first page. */
  cursor?: string | null;
};

export type AuditEventsPage = {
  items: AdminAuditEvent[];
  /** Opaque cursor for the next page, or `null` when this page is the last. */
  nextCursor: string | null;
  /** Whether a page of newer events precedes this one — `true` whenever a cursor was given. */
  hasPreviousPage: boolean;
  /**
   * Opaque cursor for the previous page. `null` with `hasPreviousPage` means the
   * previous page is the *first* page, which needs no cursor.
   */
  previousCursor: string | null;
};
