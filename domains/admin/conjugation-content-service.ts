import type { DbClient } from "@/db/client";
import {
  conjugationContentsEqual,
  deriveFormOrigins,
  type ConjugationCoverageStatus,
  findConjugationTense,
  getConjugationConfig,
  isVerbPartOfSpeech,
  normalizeConjugationContent,
  validateConjugationContent,
  type ConjugationLanguageConfig,
  type ConjugationContent,
  type ConjugationContentIssue,
  type ConjugationVerbContext,
} from "@/domains/curriculum/conjugation";
import {
  contentOfStoredConjugation,
  countConjugationCoverage,
  deleteConjugationDraft,
  getConjugationDraft,
  getConjugationVerb,
  getStoredConjugation,
  insertConjugation,
  listConjugationCoverage,
  replaceConjugationForms,
  saveConjugationDraft,
  updateConjugationRecord,
  type ConjugationCoverageRow,
  type ConjugationVerb,
  type StoredConjugation,
} from "@/domains/curriculum/conjugation/conjugation-admin-repository";
import {
  buildConjugationEditorModel,
  type ConjugationEditorModel,
  type ConjugationRecordStatus,
} from "@/domains/curriculum/conjugation/conjugation-editor-model";
import { lockLearningItemForEdit } from "@/domains/curriculum/curriculum-mutation-repository";
import { withIdempotency } from "@/domains/idempotency";
import { AdminError } from "@/lib/errors/admin-errors";

import { recordAuditEvent } from "./audit-repository";
import { invalidateCurriculumCache } from "./cache-invalidation";

/**
 * The Admin workflow for Grammar Practice conjugation content (spec 28 Unit 2):
 * authoring a verb's forms for a tense, publishing them, withdrawing them, and
 * discarding an unpublished edit. Authentication, authorization (writers
 * author; only an Admin publishes, withdraws and restores) and rate limiting
 * happen in the caller, as for every Admin command; idempotency, the version
 * check, validation and the audit event all happen here, in one transaction.
 *
 * **Two layers of content, so learners never see half an edit.**
 * `verb_conjugations` / `verb_conjugation_forms` are what learners read. A
 * conjugation that has never been published (`pending`) is edited in place —
 * there is no live version to protect. Once it is published, an edit goes to
 * `verb_conjugation_drafts` and the live rows are left exactly as they are
 * until an Admin publishes (the owner's decision, 2026-12-13: "old version
 * stays live"). The learner reader never looks at drafts, so this needs no
 * change on the learner side.
 *
 * **One concurrency token.** `verb_conjugations.version` moves on every change
 * to a conjugation — its content, its draft, its status. Every command after
 * the first save names the version the editor last saw; a stale one is
 * `ADMIN_EDIT_CONFLICT`, never a silent overwrite.
 *
 * **One lock.** Every command locks the *verb's* `learning_items` row first
 * (`FOR UPDATE`), the same lock every other edit of that verb takes, so two
 * commands for one verb take turns — which also makes "create the first
 * conjugation" race-free before there is a conjugation row to lock.
 */

type ConjugationStatus = ConjugationRecordStatus;

/** What every command answers: where the conjugation stands now. */
export type ConjugationCommandResult = {
  learningItemId: string;
  tenseCode: string;
  conjugationId: string;
  status: ConjugationStatus;
  version: number;
  hasDraft: boolean;
  /** `false` only for a save that changed nothing (no write, no version move, no audit event). */
  changed: boolean;
};

type CommandBase = {
  learningItemId: string;
  tenseCode: string;
  actorUserId: string;
  idempotencyKey: string;
};

export type SaveConjugationServiceInput = CommandBase & {
  /** The version the editor last saw; `null` when it was creating the conjugation. */
  expectedVersion: number | null;
  content: ConjugationContent;
};

export type PublishConjugationServiceInput = CommandBase & {
  expectedVersion: number;
};

export type ArchiveConjugationServiceInput = CommandBase & {
  expectedVersion: number;
  reason?: string;
};

export type RestoreConjugationServiceInput = CommandBase & {
  expectedVersion: number;
};

export type DiscardConjugationDraftServiceInput = CommandBase & {
  expectedVersion: number;
};

type Target = {
  verb: ConjugationVerb;
  config: ConjugationLanguageConfig;
  context: ConjugationVerbContext;
};

/** The one answer for "no such verb" and "not a vocabulary item", so a caller learns nothing about ids it did not name correctly. */
function verbNotFound(): AdminError {
  return new AdminError(
    "CURRICULUM_ITEM_NOT_FOUND",
    "That verb could not be found.",
  );
}

function refused(message: string): AdminError {
  return new AdminError("CURRICULUM_VALIDATION_FAILED", message);
}

/**
 * The verb and what is known about conjugating it, or the reason it cannot
 * have conjugation content: not a vocabulary item, not a verb, a language or
 * tense Grammar Practice does not offer, or an archived item.
 */
async function resolveTarget(
  db: DbClient,
  learningItemId: string,
  requestedTenseCode: string | undefined,
): Promise<Target> {
  const verb = await getConjugationVerb(db, learningItemId);
  if (!verb) throw verbNotFound();

  const config = getConjugationConfig(verb.languageCode);
  if (!config) {
    throw refused("Grammar Practice doesn't support this language yet.");
  }
  // A read may leave the tense out and get the language's first.
  const tenseCode = requestedTenseCode ?? config.tenses[0]?.code;
  if (!tenseCode || !findConjugationTense(config, tenseCode)) {
    throw refused("This language has no such tense in Grammar Practice.");
  }
  if (!isVerbPartOfSpeech(config, verb.partOfSpeech)) {
    throw refused(`“${verb.term}” isn't a verb, so it has no conjugation.`);
  }
  if (verb.itemStatus === "archived") {
    throw refused("Archived items cannot be edited.");
  }
  return {
    verb,
    config,
    context: {
      languageCode: verb.languageCode,
      tenseCode,
      infinitive: verb.term,
    },
  };
}

/** Locks the verb's row, then resolves it — the first thing every command does. */
async function lockTarget(
  tx: DbClient,
  learningItemId: string,
  tenseCode: string,
): Promise<Target> {
  const locked = await lockLearningItemForEdit(tx, learningItemId);
  if (!locked) throw verbNotFound();
  return resolveTarget(tx, learningItemId, tenseCode);
}

function statusOf(stored: StoredConjugation): ConjugationStatus {
  // `draft` is a status the column allows and nothing writes; it reads as pending.
  return stored.status === "draft" ? "pending" : stored.status;
}

/** Refuses a command made from a screen that is out of date. */
function assertVersion(stored: StoredConjugation, expectedVersion: number) {
  if (stored.version !== expectedVersion) {
    throw new AdminError(
      "ADMIN_EDIT_CONFLICT",
      "This conjugation changed after you opened it. Reload the latest version before continuing.",
    );
  }
}

async function requireStored(
  tx: DbClient,
  learningItemId: string,
  tenseCode: string,
): Promise<StoredConjugation> {
  const stored = await getStoredConjugation(tx, learningItemId, tenseCode);
  if (!stored) {
    throw refused("There is no conjugation content for this verb yet.");
  }
  return stored;
}

/** One sentence for a refusal that may have several causes: the first, and how many more. */
function describeIssues(
  issues: readonly ConjugationContentIssue[],
  purpose: "save" | "publish",
): string {
  if (
    purpose === "publish" &&
    issues.length > 1 &&
    issues.every((issue) => issue.code === "missing_form")
  ) {
    return `Not ready to publish: ${issues.length} forms are still missing.`;
  }
  const [first, ...rest] = issues;
  if (!first) return "That conjugation couldn't be validated.";
  return rest.length === 0
    ? first.message
    : `${first.message} (${rest.length} more ${rest.length === 1 ? "problem" : "problems"}.)`;
}

function assertNoIssues(
  issues: readonly ConjugationContentIssue[],
  purpose: "save" | "publish",
): void {
  if (issues.length > 0) throw refused(describeIssues(issues, purpose));
}

/** The rows a content snapshot becomes, each with where its form came from. */
function formRows(
  content: ConjugationContent,
  context: ConjugationVerbContext,
) {
  const origins = deriveFormOrigins(content, context);
  return Object.entries(content.forms).map(([subjectCode, entry]) => ({
    subjectCode,
    form: entry.form,
    acceptedVariations: entry.acceptedVariations,
    origin: origins[subjectCode] ?? ("authored" as const),
  }));
}

function resultOf(
  input: CommandBase,
  stored: { id: string },
  state: { status: ConjugationStatus; version: number; hasDraft: boolean },
  changed: boolean,
): ConjugationCommandResult {
  return {
    learningItemId: input.learningItemId,
    tenseCode: input.tenseCode,
    conjugationId: stored.id,
    ...state,
    changed,
  };
}

const RESOURCE_TYPE = "verb_conjugation";

/**
 * Saves a verb's conjugation content for a tense (authoring: writer or Admin).
 *
 * - **First save** creates the conjugation as `pending`; `expectedVersion` is
 *   `null`.
 * - **A `pending` conjugation** is edited in place.
 * - **A published conjugation** keeps its live rows; the content is saved as
 *   the one open draft, or — if it has come back to exactly what is live — the
 *   draft is removed.
 * - **An archived conjugation** is not edited: restore it first.
 * - **A save that changes nothing** writes nothing, moves nothing and records
 *   nothing: re-saving an unchanged form must not accumulate audit events.
 */
export async function saveConjugation(
  db: DbClient,
  input: SaveConjugationServiceInput,
): Promise<ConjugationCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation.save",
      key: input.idempotencyKey,
      payload: {
        learningItemId: input.learningItemId,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
        content: input.content,
      },
    },
    async (tx) => {
      const { verb, config, context } = await lockTarget(
        tx,
        input.learningItemId,
        input.tenseCode,
      );

      const content = normalizeConjugationContent(input.content, config);
      assertNoIssues(
        validateConjugationContent(content, context, "save"),
        "save",
      );

      const stored = await getStoredConjugation(
        tx,
        input.learningItemId,
        input.tenseCode,
      );

      if (!stored) {
        // Creating. A client that believes one exists is out of date.
        if (input.expectedVersion !== null) {
          throw new AdminError("ADMIN_EDIT_CONFLICT");
        }
        const created = await insertConjugation(tx, {
          learningItemId: input.learningItemId,
          languageId: verb.languageId,
          tenseCode: input.tenseCode,
          classification: content.classification,
          explanation: content.explanation,
        });
        await replaceConjugationForms(
          tx,
          created.id,
          formRows(content, context),
        );
        await recordAuditEvent(tx, {
          actorUserId: input.actorUserId,
          action: "CONJUGATION_SAVED",
          resourceType: RESOURCE_TYPE,
          resourceId: created.id,
          afterData: {
            learningItemId: input.learningItemId,
            tenseCode: input.tenseCode,
            created: true,
            savedAsDraft: false,
            content,
          },
        });
        invalidateCurriculumCache(verb.languageId);
        return resultOf(
          input,
          created,
          { status: "pending", version: created.version, hasDraft: false },
          true,
        );
      }

      if (input.expectedVersion === null) {
        throw new AdminError("ADMIN_EDIT_CONFLICT");
      }
      assertVersion(stored, input.expectedVersion);
      const status = statusOf(stored);
      if (status === "archived") {
        throw refused(
          "This conjugation is archived. Restore it before editing.",
        );
      }

      const live = contentOfStoredConjugation(stored);
      const openDraft =
        status === "published"
          ? await getConjugationDraft(tx, stored.id)
          : null;
      const before = openDraft?.content ?? live;

      if (conjugationContentsEqual(before, content, config)) {
        return resultOf(
          input,
          stored,
          { status, version: stored.version, hasDraft: openDraft !== null },
          false,
        );
      }

      let savedAsDraft = false;
      let version: number;
      if (status === "pending") {
        await replaceConjugationForms(
          tx,
          stored.id,
          formRows(content, context),
        );
        ({ version } = await updateConjugationRecord(tx, stored.id, {
          classification: content.classification,
          explanation: content.explanation,
        }));
      } else if (conjugationContentsEqual(live, content, config)) {
        // The edit has come back to exactly what is live: there is nothing left to publish.
        await deleteConjugationDraft(tx, stored.id);
        ({ version } = await updateConjugationRecord(tx, stored.id, {}));
      } else {
        savedAsDraft = true;
        await saveConjugationDraft(tx, {
          conjugationId: stored.id,
          content,
          createdBy: input.actorUserId,
        });
        ({ version } = await updateConjugationRecord(tx, stored.id, {}));
      }

      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_SAVED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, status, content: before },
        afterData: {
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
          savedAsDraft,
          content,
        },
      });
      invalidateCurriculumCache(verb.languageId);
      return resultOf(
        input,
        stored,
        { status, version, hasDraft: savedAsDraft },
        true,
      );
    },
  );
}

/**
 * Publishes a conjugation (Admin only — the caller checks): the approval that
 * makes forms learner-visible, so it is the one place content is judged
 * complete and correct. A `pending` conjugation goes live; a published one with
 * an open draft has the draft applied to the live rows and removed. Nothing
 * happens to a published conjugation with no draft, and an archived one must be
 * restored first.
 */
export async function publishConjugation(
  db: DbClient,
  input: PublishConjugationServiceInput,
): Promise<ConjugationCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation.publish",
      key: input.idempotencyKey,
      payload: {
        learningItemId: input.learningItemId,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
      },
    },
    async (tx) => {
      const { verb, config, context } = await lockTarget(
        tx,
        input.learningItemId,
        input.tenseCode,
      );

      const stored = await requireStored(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      assertVersion(stored, input.expectedVersion);
      const status = statusOf(stored);
      if (status === "archived") {
        throw refused(
          "Archived conjugations cannot be published. Restore it first.",
        );
      }

      const draft =
        status === "published"
          ? await getConjugationDraft(tx, stored.id)
          : null;
      if (status === "published" && !draft) {
        throw refused("There are no unpublished changes to publish.");
      }

      const content = normalizeConjugationContent(
        draft?.content ?? contentOfStoredConjugation(stored),
        config,
      );
      assertNoIssues(
        validateConjugationContent(content, context, "publish"),
        "publish",
      );

      if (draft) {
        // Apply the snapshot to the live rows — a replacement, never a merge — and retire it.
        await replaceConjugationForms(
          tx,
          stored.id,
          formRows(content, context),
        );
        await deleteConjugationDraft(tx, stored.id);
      }
      const { version } = await updateConjugationRecord(tx, stored.id, {
        status: "published",
        ...(draft
          ? {
              classification: content.classification,
              explanation: content.explanation,
            }
          : {}),
      });

      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_PUBLISHED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, status },
        afterData: {
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
          appliedDraft: draft !== null,
          content,
        },
      });
      invalidateCurriculumCache(verb.languageId);
      return resultOf(
        input,
        stored,
        { status: "published", version, hasDraft: false },
        true,
      );
    },
  );
}

/**
 * Withdraws a conjugation from learners (Admin only). An open draft is
 * discarded with it — an archived conjugation is not edited, and a draft kept
 * behind it would be silently resurrected by a restore — and the audit event
 * records that it was. Learner progress is unaffected: it never pointed at
 * this content.
 */
export async function archiveConjugation(
  db: DbClient,
  input: ArchiveConjugationServiceInput,
): Promise<ConjugationCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation.archive",
      key: input.idempotencyKey,
      payload: {
        learningItemId: input.learningItemId,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
        reason: input.reason ?? null,
      },
    },
    async (tx) => {
      const { verb } = await lockTarget(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      const stored = await requireStored(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      assertVersion(stored, input.expectedVersion);
      const status = statusOf(stored);
      if (status === "archived") {
        throw refused("This conjugation is already archived.");
      }

      const discardedDraft = await deleteConjugationDraft(tx, stored.id);
      const { version } = await updateConjugationRecord(tx, stored.id, {
        status: "archived",
      });
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_ARCHIVED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        reason: input.reason ?? null,
        beforeData: { version: stored.version, status },
        afterData: {
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
          discardedDraft,
        },
      });
      invalidateCurriculumCache(verb.languageId);
      return resultOf(
        input,
        stored,
        { status: "archived", version, hasDraft: false },
        true,
      );
    },
  );
}

/**
 * Brings an archived conjugation back (Admin only) as `pending`, never straight
 * to published: the content was withdrawn, so putting it in front of learners
 * again is a publish, with its own check that the chart is complete.
 */
export async function restoreConjugation(
  db: DbClient,
  input: RestoreConjugationServiceInput,
): Promise<ConjugationCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation.restore",
      key: input.idempotencyKey,
      payload: {
        learningItemId: input.learningItemId,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
      },
    },
    async (tx) => {
      const { verb } = await lockTarget(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      const stored = await requireStored(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      assertVersion(stored, input.expectedVersion);
      if (statusOf(stored) !== "archived") {
        throw refused("Only an archived conjugation can be restored.");
      }

      const { version } = await updateConjugationRecord(tx, stored.id, {
        status: "pending",
      });
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_RESTORED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, status: "archived" },
        afterData: {
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
          status: "pending",
        },
      });
      invalidateCurriculumCache(verb.languageId);
      return resultOf(
        input,
        stored,
        { status: "pending", version, hasDraft: false },
        true,
      );
    },
  );
}

/**
 * Throws away a published conjugation's unpublished edit (authoring: writer or
 * Admin), returning the editor to what learners see. The audit event keeps the
 * discarded content — it is the only copy.
 */
export async function discardConjugationDraft(
  db: DbClient,
  input: DiscardConjugationDraftServiceInput,
): Promise<ConjugationCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation.discard-draft",
      key: input.idempotencyKey,
      payload: {
        learningItemId: input.learningItemId,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
      },
    },
    async (tx) => {
      const { verb } = await lockTarget(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      const stored = await requireStored(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      assertVersion(stored, input.expectedVersion);

      const draft = await getConjugationDraft(tx, stored.id);
      if (!draft) throw refused("There are no unpublished changes to discard.");

      await deleteConjugationDraft(tx, stored.id);
      const { version } = await updateConjugationRecord(tx, stored.id, {});
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_DRAFT_DISCARDED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, content: draft.content },
        afterData: {
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
        },
      });
      invalidateCurriculumCache(verb.languageId);
      return resultOf(
        input,
        stored,
        { status: statusOf(stored), version, hasDraft: false },
        true,
      );
    },
  );
}

/**
 * Everything the editor shows for one verb and tense: what is stored, any open
 * draft, what the regular rules suggest, and whether it could be published.
 * A read: no lock, no idempotency, no audit event.
 */
export async function getConjugationEditor(
  db: DbClient,
  input: { learningItemId: string; tenseCode?: string },
): Promise<ConjugationEditorModel> {
  const { verb, config, context } = await resolveTarget(
    db,
    input.learningItemId,
    input.tenseCode,
  );
  const { tenseCode } = context;

  const stored = await getStoredConjugation(
    db,
    input.learningItemId,
    tenseCode,
  );
  const draft = stored ? await getConjugationDraft(db, stored.id) : null;

  return buildConjugationEditorModel({
    verb: {
      learningItemId: verb.learningItemId,
      languageId: verb.languageId,
      languageCode: verb.languageCode,
      term: verb.term,
      meaning: verb.primaryMeaning,
      levelNumber: verb.levelNumber,
      status: verb.itemStatus,
    },
    tenseCode,
    config,
    stored: stored
      ? {
          conjugationId: stored.id,
          status: stored.status,
          version: stored.version,
          content: contentOfStoredConjugation(stored),
          origins: Object.fromEntries(
            Object.entries(stored.forms).map(([code, entry]) => [
              code,
              entry.origin,
            ]),
          ),
        }
      : null,
    // A draft only ever belongs to a published conjugation (see `saveConjugation`).
    draft:
      stored && statusOf(stored) === "published"
        ? (draft?.content ?? null)
        : null,
  });
}

export type ConjugationCoverageInput = {
  languageId: string;
  languageCode: string;
  tenseCode: string;
  levelId?: string;
  coverage?: ConjugationCoverageStatus;
  search?: string;
  limit: number;
  offset: number;
};

export type ConjugationCoveragePage = {
  rows: ConjugationCoverageRow[];
  /** How many verbs match the filters, whole list. */
  total: number;
  /** Every coverage state's size for the language and tense, whatever the filters. */
  counts: Record<ConjugationCoverageStatus, number>;
};

/**
 * One page of the coverage list — every verb of the language and where its
 * conjugation stands for one tense (spec 28 §16.5: incomplete coverage must be
 * visible) — with the header's counts. A read.
 */
export async function getConjugationCoverage(
  db: DbClient,
  input: ConjugationCoverageInput,
): Promise<ConjugationCoveragePage> {
  const config = getConjugationConfig(input.languageCode);
  if (!config)
    throw refused("Grammar Practice doesn't support this language yet.");
  if (!findConjugationTense(config, input.tenseCode)) {
    throw refused("This language has no such tense in Grammar Practice.");
  }

  const scope = {
    languageId: input.languageId,
    tenseCode: input.tenseCode,
    verbPartOfSpeech: config.verbPartOfSpeech,
  };
  const [page, counts] = await Promise.all([
    listConjugationCoverage(db, {
      ...scope,
      levelId: input.levelId,
      coverage: input.coverage,
      search: input.search,
      limit: input.limit,
      offset: input.offset,
    }),
    countConjugationCoverage(db, scope),
  ]);
  return { rows: page.rows, total: page.total, counts };
}
