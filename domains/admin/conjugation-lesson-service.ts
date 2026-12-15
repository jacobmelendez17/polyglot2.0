import type { DbClient } from "@/db/client";
import {
  buildConjugationLessonEditorModel,
  describeSharedLesson,
  findConjugationTense,
  formatLessonKey,
  getConjugationConfig,
  isVerbPartOfSpeech,
  lessonContentsEqual,
  normalizeLessonContent,
  parseLessonKey,
  validateLessonContent,
  type ConjugationLanguageConfig,
  type ConjugationLessonAddress,
  type ConjugationLessonContent,
  type ConjugationLessonCoverageStatus,
  type ConjugationLessonEditorModel,
  type ConjugationLessonIssue,
  type ConjugationLessonKind,
  type ConjugationLessonRecordStatus,
  type ConjugationLessonValidationTarget,
} from "@/domains/curriculum/conjugation";
import {
  getConjugationVerb,
  getStoredConjugation,
  type ConjugationVerb,
  type StoredConjugation,
} from "@/domains/curriculum/conjugation/conjugation-admin-repository";
import {
  getIrregularLesson,
  getSharedLesson,
  insertConjugationLesson,
  listSharedLessons,
  lockConjugationLesson,
  updateConjugationLesson,
  type StoredConjugationLesson,
} from "@/domains/curriculum/conjugation/lesson-admin-repository";
import { getLanguageById } from "@/domains/curriculum/curriculum-repository";
import { lockLearningItemForEdit } from "@/domains/curriculum/curriculum-mutation-repository";
import { withIdempotency } from "@/domains/idempotency";
import { AdminError } from "@/lib/errors/admin-errors";

import { recordAuditEvent } from "./audit-repository";
import { invalidateCurriculumCache } from "./cache-invalidation";

/**
 * The Admin workflow for Grammar Practice conjugation lessons (spec 28 §16.3):
 * writing a lesson, publishing it, withdrawing it, and discarding an
 * unpublished edit. It is the lesson twin of `conjugation-content-service.ts`
 * and takes the same shape for the same reasons. Authentication, authorization
 * (writers author; only an Admin publishes, withdraws and restores) and rate
 * limiting happen in the caller; idempotency, the version check, validation and
 * the audit event all happen here, in one transaction.
 *
 * **Two layers of content, so learners never read half an edit.** A lesson's
 * `content` is what learners read. A lesson that has never been published
 * (`pending`) is edited in place — there is no live version to protect. Once it
 * is published, an edit goes to `draft` on the same row and the live content is
 * left exactly as it is until an Admin publishes ("old version stays live").
 * The learner reader never looks at drafts.
 *
 * **One concurrency token.** `version` moves on every change to a lesson — its
 * content, its draft, its status. Every command after the first save names the
 * version the editor last saw; a stale one is `ADMIN_EDIT_CONFLICT`.
 *
 * **Locks.** An irregular lesson belongs to a verb, so its commands lock the
 * verb's row first — the same lock every edit of that verb takes, so a lesson
 * command and a conjugation command for one verb take turns. A shared lesson
 * has no verb, so it locks its own row once it exists, and its creation is made
 * race-free by the unique key: the second creator inserts nothing and is told
 * its screen is out of date.
 */

type LessonStatus = ConjugationLessonRecordStatus;

/** What every command answers: where the lesson stands now. */
export type ConjugationLessonCommandResult = {
  key: string;
  kind: ConjugationLessonKind;
  tenseCode: string;
  lessonId: string;
  status: LessonStatus;
  version: number;
  hasDraft: boolean;
  /** `false` only for a save that changed nothing (no write, no version move, no audit event). */
  changed: boolean;
};

type CommandBase = {
  languageId: string;
  /** A regular group (`ar`) or a verb's learning-item id. */
  lessonKey: string;
  tenseCode: string;
  actorUserId: string;
  idempotencyKey: string;
};

export type SaveConjugationLessonServiceInput = CommandBase & {
  /** The version the editor last saw; `null` when it was creating the lesson. */
  expectedVersion: number | null;
  content: ConjugationLessonContent;
};

export type PublishConjugationLessonServiceInput = CommandBase & {
  expectedVersion: number;
};

export type ArchiveConjugationLessonServiceInput = CommandBase & {
  expectedVersion: number;
  reason?: string;
};

export type RestoreConjugationLessonServiceInput = CommandBase & {
  expectedVersion: number;
};

export type DiscardConjugationLessonDraftServiceInput = CommandBase & {
  expectedVersion: number;
};

type Target = {
  languageId: string;
  config: ConjugationLanguageConfig;
  tenseCode: string;
  address: ConjugationLessonAddress;
  /** An irregular lesson's verb, and that verb's saved conjugation for the tense. */
  verb: ConjugationVerb | null;
  conjugation: StoredConjugation | null;
};

/** The one answer for "no such lesson", so a caller learns nothing about ids it did not name correctly. */
function lessonNotFound(): AdminError {
  return new AdminError(
    "CURRICULUM_ITEM_NOT_FOUND",
    "That lesson could not be found.",
  );
}

function refused(message: string): AdminError {
  return new AdminError("CURRICULUM_VALIDATION_FAILED", message);
}

/**
 * The lesson at an address, or the reason it cannot exist: no such language, a
 * language or tense Grammar Practice does not offer, a path that names neither
 * a regular group nor a verb, or — for an irregular lesson — a verb that is not
 * a verb, is archived, or has no saved conjugation.
 *
 * `requireIrregular` is true for the two commands that put a lesson in front of
 * a learner or change what it says (save, publish): a verb classified regular
 * for the tense uses the shared lesson, so an irregular lesson for it is a
 * mistake. Reading, withdrawing, restoring and discarding a draft are allowed
 * either way, so an Admin can always see and withdraw a lesson whose verb was
 * reclassified after it was written.
 */
async function resolveTarget(
  db: DbClient,
  input: { languageId: string; lessonKey: string; tenseCode?: string },
  options: { requireIrregular: boolean },
): Promise<Target> {
  const language = await getLanguageById(db, input.languageId);
  if (!language) throw lessonNotFound();

  const config = getConjugationConfig(language.code);
  if (!config) {
    throw refused("Grammar Practice doesn't support this language yet.");
  }

  const address = parseLessonKey(language.code, input.lessonKey);
  if (!address) throw lessonNotFound();

  // A read may leave the tense out and get the language's first.
  const tenseCode = input.tenseCode ?? config.tenses[0]?.code;
  if (!tenseCode || !findConjugationTense(config, tenseCode)) {
    throw refused("This language has no such tense in Grammar Practice.");
  }

  if (address.kind === "shared") {
    return {
      languageId: language.id,
      config,
      tenseCode,
      address,
      verb: null,
      conjugation: null,
    };
  }

  const verb = await getConjugationVerb(db, address.learningItemId);
  if (!verb || verb.languageId !== language.id) throw lessonNotFound();
  if (!isVerbPartOfSpeech(config, verb.partOfSpeech)) {
    throw refused(`“${verb.term}” isn't a verb, so it has no lesson.`);
  }
  if (verb.itemStatus === "archived") {
    throw refused("Archived items cannot be edited.");
  }

  const conjugation = await getStoredConjugation(
    db,
    verb.learningItemId,
    tenseCode,
  );
  if (!conjugation) {
    throw refused(
      `Save “${verb.term}”'s conjugation first: an irregular lesson belongs to it.`,
    );
  }
  if (options.requireIrregular && conjugation.classification !== "irregular") {
    throw refused(
      `“${verb.term}” is regular in this tense, so it is taught by the shared lesson. Only an irregular verb has a lesson of its own.`,
    );
  }
  return {
    languageId: language.id,
    config,
    tenseCode,
    address,
    verb,
    conjugation,
  };
}

/** Locks what a command works on, then resolves it — the first thing every command does. */
async function lockTarget(
  tx: DbClient,
  input: CommandBase,
  options: { requireIrregular: boolean },
): Promise<Target> {
  // Resolve first only to learn which verb to lock; resolve again under the
  // lock so what the command acts on is what is true now.
  const probe = await resolveTarget(tx, input, options);
  if (probe.verb) {
    const locked = await lockLearningItemForEdit(tx, probe.verb.learningItemId);
    if (!locked) throw lessonNotFound();
    return resolveTarget(tx, input, options);
  }
  return probe;
}

async function findLesson(
  db: DbClient,
  target: Target,
): Promise<StoredConjugationLesson | null> {
  if (target.address.kind === "shared") {
    return getSharedLesson(db, {
      languageId: target.languageId,
      tenseCode: target.tenseCode,
      groupCode: target.address.groupCode,
    });
  }
  return target.conjugation
    ? getIrregularLesson(db, target.conjugation.id)
    : null;
}

/**
 * The lesson at the target, read under a row lock so a second command on the
 * same lesson waits for this one. Read once to find the row, locked, and read
 * again: the first read can be older than the lock.
 */
async function findLockedLesson(
  tx: DbClient,
  target: Target,
): Promise<StoredConjugationLesson | null> {
  const probe = await findLesson(tx, target);
  if (!probe) return null;
  await lockConjugationLesson(tx, probe.id);
  return findLesson(tx, target);
}

function statusOf(stored: StoredConjugationLesson): LessonStatus {
  // `draft` is a status the column allows and nothing writes; it reads as pending.
  return stored.status === "draft" ? "pending" : stored.status;
}

/** Only a published lesson can have an open draft; for any other status the draft column is ignored. */
function openDraftOf(
  stored: StoredConjugationLesson,
): ConjugationLessonContent | null {
  return statusOf(stored) === "published" ? stored.draft : null;
}

function validationTarget(target: Target): ConjugationLessonValidationTarget {
  return {
    kind: target.address.kind,
    languageCode: target.config.languageCode,
    tenseCode: target.tenseCode,
    groupCode:
      target.address.kind === "shared" ? target.address.groupCode : undefined,
  };
}

/** Refuses a command made from a screen that is out of date. */
function assertVersion(
  stored: StoredConjugationLesson,
  expectedVersion: number,
) {
  if (stored.version !== expectedVersion) {
    throw new AdminError(
      "ADMIN_EDIT_CONFLICT",
      "This lesson changed after you opened it. Reload the latest version before continuing.",
    );
  }
}

async function requireLesson(
  tx: DbClient,
  target: Target,
): Promise<StoredConjugationLesson> {
  const stored = await findLockedLesson(tx, target);
  if (!stored) throw refused("There is no lesson here yet.");
  return stored;
}

/** One sentence for a refusal that may have several causes: the first, and how many more. */
function describeIssues(issues: readonly ConjugationLessonIssue[]): string {
  const [first, ...rest] = issues;
  if (!first) return "That lesson couldn't be validated.";
  return rest.length === 0
    ? first.message
    : `${first.message} (${rest.length} more ${rest.length === 1 ? "problem" : "problems"}.)`;
}

function assertNoIssues(issues: readonly ConjugationLessonIssue[]): void {
  if (issues.length > 0) throw refused(describeIssues(issues));
}

function resultOf(
  input: CommandBase,
  target: Target,
  lessonId: string,
  state: { status: LessonStatus; version: number; hasDraft: boolean },
  changed: boolean,
): ConjugationLessonCommandResult {
  return {
    key: formatLessonKey(target.address),
    kind: target.address.kind,
    tenseCode: input.tenseCode,
    lessonId,
    ...state,
    changed,
  };
}

const RESOURCE_TYPE = "conjugation_lesson";

/** What an audit event says about which lesson it is, never what it contains beyond the content itself. */
function auditSubject(target: Target) {
  return {
    kind: target.address.kind,
    tenseCode: target.tenseCode,
    ...(target.address.kind === "shared"
      ? { groupCode: target.address.groupCode }
      : { learningItemId: target.address.learningItemId }),
  };
}

/**
 * Saves a lesson (authoring: writer or Admin).
 *
 * - **First save** creates the lesson as `pending`; `expectedVersion` is `null`.
 * - **A `pending` lesson** is edited in place.
 * - **A published lesson** keeps its live content; the content is saved as the
 *   one open draft, or — if it has come back to exactly what is live — the draft
 *   is removed.
 * - **An archived lesson** is not edited: restore it first.
 * - **A save that changes nothing** writes nothing, moves nothing and records
 *   nothing: re-saving an unchanged lesson must not accumulate audit events.
 */
export async function saveConjugationLesson(
  db: DbClient,
  input: SaveConjugationLessonServiceInput,
): Promise<ConjugationLessonCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation-lesson.save",
      key: input.idempotencyKey,
      payload: {
        languageId: input.languageId,
        lessonKey: input.lessonKey,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
        content: input.content,
      },
    },
    async (tx) => {
      const target = await lockTarget(tx, input, { requireIrregular: true });

      const content = normalizeLessonContent(input.content);
      assertNoIssues(
        validateLessonContent(content, validationTarget(target), "save"),
      );

      const stored = await findLockedLesson(tx, target);

      if (!stored) {
        // Creating. A client that believes one exists is out of date.
        if (input.expectedVersion !== null) {
          throw new AdminError("ADMIN_EDIT_CONFLICT");
        }
        const created =
          target.address.kind === "shared"
            ? await insertConjugationLesson(tx, {
                kind: "shared",
                languageId: target.languageId,
                tenseCode: target.tenseCode,
                groupCode: target.address.groupCode,
                content,
              })
            : await insertConjugationLesson(tx, {
                kind: "irregular",
                languageId: target.languageId,
                tenseCode: target.tenseCode,
                conjugationId: target.conjugation!.id,
                content,
              });
        // Somebody created the same lesson first: this screen is out of date.
        if (!created) throw new AdminError("ADMIN_EDIT_CONFLICT");

        await recordAuditEvent(tx, {
          actorUserId: input.actorUserId,
          action: "CONJUGATION_LESSON_SAVED",
          resourceType: RESOURCE_TYPE,
          resourceId: created.id,
          afterData: {
            ...auditSubject(target),
            created: true,
            savedAsDraft: false,
            content,
          },
        });
        invalidateCurriculumCache(target.languageId);
        return resultOf(
          input,
          target,
          created.id,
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
        throw refused("This lesson is archived. Restore it before editing.");
      }

      const openDraft = openDraftOf(stored);
      const before = openDraft ?? stored.content;

      if (lessonContentsEqual(before, content)) {
        return resultOf(
          input,
          target,
          stored.id,
          { status, version: stored.version, hasDraft: openDraft !== null },
          false,
        );
      }

      let savedAsDraft = false;
      let version: number;
      if (status === "pending") {
        ({ version } = await updateConjugationLesson(tx, stored.id, {
          content,
        }));
      } else if (lessonContentsEqual(stored.content, content)) {
        // The edit has come back to exactly what is live: there is nothing left to publish.
        ({ version } = await updateConjugationLesson(tx, stored.id, {
          draft: null,
        }));
      } else {
        savedAsDraft = true;
        ({ version } = await updateConjugationLesson(tx, stored.id, {
          draft: content,
        }));
      }

      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_LESSON_SAVED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, status, content: before },
        afterData: { ...auditSubject(target), savedAsDraft, content },
      });
      invalidateCurriculumCache(target.languageId);
      return resultOf(
        input,
        target,
        stored.id,
        { status, version, hasDraft: savedAsDraft },
        true,
      );
    },
  );
}

/**
 * Publishes a lesson (Admin only — the caller checks): the approval that makes
 * it learner-visible, so it is the one place a lesson is judged complete. A
 * `pending` lesson goes live; a published one with an open draft has the draft
 * applied to its live content and removed. Nothing happens to a published lesson
 * with no draft, and an archived one must be restored first.
 */
export async function publishConjugationLesson(
  db: DbClient,
  input: PublishConjugationLessonServiceInput,
): Promise<ConjugationLessonCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation-lesson.publish",
      key: input.idempotencyKey,
      payload: {
        languageId: input.languageId,
        lessonKey: input.lessonKey,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
      },
    },
    async (tx) => {
      const target = await lockTarget(tx, input, { requireIrregular: true });
      const stored = await requireLesson(tx, target);
      assertVersion(stored, input.expectedVersion);
      const status = statusOf(stored);
      if (status === "archived") {
        throw refused(
          "An archived lesson cannot be published. Restore it first.",
        );
      }

      const draft = openDraftOf(stored);
      if (status === "published" && !draft) {
        throw refused("There are no unpublished changes to publish.");
      }

      const content = normalizeLessonContent(draft ?? stored.content);
      assertNoIssues(
        validateLessonContent(content, validationTarget(target), "publish"),
      );

      // Apply the snapshot to the live content — a replacement, never a merge — and retire the draft.
      const { version } = await updateConjugationLesson(tx, stored.id, {
        status: "published",
        content,
        draft: null,
      });

      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_LESSON_PUBLISHED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, status },
        afterData: {
          ...auditSubject(target),
          appliedDraft: draft !== null,
          content,
        },
      });
      invalidateCurriculumCache(target.languageId);
      return resultOf(
        input,
        target,
        stored.id,
        { status: "published", version, hasDraft: false },
        true,
      );
    },
  );
}

/**
 * Withdraws a lesson from learners (Admin only). An open draft is discarded
 * with it — an archived lesson is not edited, and a draft kept behind it would
 * be silently resurrected by a restore — and the audit event records that it
 * was. A learner who completed the lesson keeps their completion: it never
 * pointed at this content, only at the lesson.
 */
export async function archiveConjugationLesson(
  db: DbClient,
  input: ArchiveConjugationLessonServiceInput,
): Promise<ConjugationLessonCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation-lesson.archive",
      key: input.idempotencyKey,
      payload: {
        languageId: input.languageId,
        lessonKey: input.lessonKey,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
        reason: input.reason ?? null,
      },
    },
    async (tx) => {
      const target = await lockTarget(tx, input, { requireIrregular: false });
      const stored = await requireLesson(tx, target);
      assertVersion(stored, input.expectedVersion);
      const status = statusOf(stored);
      if (status === "archived") {
        throw refused("This lesson is already archived.");
      }

      const discardedDraft = openDraftOf(stored) !== null;
      const { version } = await updateConjugationLesson(tx, stored.id, {
        status: "archived",
        draft: null,
      });
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_LESSON_ARCHIVED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        reason: input.reason ?? null,
        beforeData: { version: stored.version, status },
        afterData: { ...auditSubject(target), discardedDraft },
      });
      invalidateCurriculumCache(target.languageId);
      return resultOf(
        input,
        target,
        stored.id,
        { status: "archived", version, hasDraft: false },
        true,
      );
    },
  );
}

/**
 * Brings an archived lesson back (Admin only) as `pending`, never straight to
 * published: the lesson was withdrawn, so putting it in front of learners again
 * is a publish, with its own check that it is complete.
 */
export async function restoreConjugationLesson(
  db: DbClient,
  input: RestoreConjugationLessonServiceInput,
): Promise<ConjugationLessonCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation-lesson.restore",
      key: input.idempotencyKey,
      payload: {
        languageId: input.languageId,
        lessonKey: input.lessonKey,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
      },
    },
    async (tx) => {
      const target = await lockTarget(tx, input, { requireIrregular: false });
      const stored = await requireLesson(tx, target);
      assertVersion(stored, input.expectedVersion);
      if (statusOf(stored) !== "archived") {
        throw refused("Only an archived lesson can be restored.");
      }

      const { version } = await updateConjugationLesson(tx, stored.id, {
        status: "pending",
      });
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_LESSON_RESTORED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, status: "archived" },
        afterData: { ...auditSubject(target), status: "pending" },
      });
      invalidateCurriculumCache(target.languageId);
      return resultOf(
        input,
        target,
        stored.id,
        { status: "pending", version, hasDraft: false },
        true,
      );
    },
  );
}

/**
 * Throws away a published lesson's unpublished edit (authoring: writer or
 * Admin), returning the editor to what learners read. The audit event keeps the
 * discarded content — it is the only copy.
 */
export async function discardConjugationLessonDraft(
  db: DbClient,
  input: DiscardConjugationLessonDraftServiceInput,
): Promise<ConjugationLessonCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation-lesson.discard-draft",
      key: input.idempotencyKey,
      payload: {
        languageId: input.languageId,
        lessonKey: input.lessonKey,
        tenseCode: input.tenseCode,
        expectedVersion: input.expectedVersion,
      },
    },
    async (tx) => {
      const target = await lockTarget(tx, input, { requireIrregular: false });
      const stored = await requireLesson(tx, target);
      assertVersion(stored, input.expectedVersion);

      const draft = openDraftOf(stored);
      if (!draft) throw refused("There are no unpublished changes to discard.");

      const { version } = await updateConjugationLesson(tx, stored.id, {
        draft: null,
      });
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_LESSON_DRAFT_DISCARDED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, content: draft },
        afterData: auditSubject(target),
      });
      invalidateCurriculumCache(target.languageId);
      return resultOf(
        input,
        target,
        stored.id,
        { status: statusOf(stored), version, hasDraft: false },
        true,
      );
    },
  );
}

/**
 * Everything the editor shows for one lesson: what is stored, any open draft,
 * context for the person writing, and whether it could be published. A read: no
 * lock, no idempotency, no audit event.
 */
export async function getConjugationLessonEditor(
  db: DbClient,
  input: { languageId: string; lessonKey: string; tenseCode?: string },
): Promise<ConjugationLessonEditorModel> {
  const target = await resolveTarget(db, input, { requireIrregular: false });
  const stored = await findLesson(db, target);

  return buildConjugationLessonEditorModel({
    config: target.config,
    languageId: target.languageId,
    tenseCode: target.tenseCode,
    address: target.address,
    verb: target.verb
      ? {
          learningItemId: target.verb.learningItemId,
          term: target.verb.term,
          meaning: target.verb.primaryMeaning,
          levelNumber: target.verb.levelNumber,
        }
      : null,
    stored: stored
      ? {
          id: stored.id,
          status: stored.status,
          version: stored.version,
          content: stored.content,
          // A draft only ever belongs to a published lesson (see `saveConjugationLesson`).
          draft: openDraftOf(stored),
        }
      : null,
    verbForms: target.conjugation
      ? Object.fromEntries(
          Object.entries(target.conjugation.forms).map(([code, entry]) => [
            code,
            entry.form,
          ]),
        )
      : null,
  });
}

export type ConjugationLessonCoverageRow = {
  /** The lesson's address in a URL (the regular group). */
  key: string;
  title: string;
  coverage: ConjugationLessonCoverageStatus;
};

export type ConjugationLessonCoveragePage = {
  rows: ConjugationLessonCoverageRow[];
};

function coverageOf(
  stored: StoredConjugationLesson | undefined,
): ConjugationLessonCoverageStatus {
  if (!stored) return "missing";
  const status = statusOf(stored);
  if (status === "published") {
    return openDraftOf(stored) !== null ? "changes_pending" : "published";
  }
  return status;
}

/**
 * Where every shared lesson stands for a language and tense (spec 28 §16.5:
 * missing content must be identifiable) — one row per regular group the
 * language configures, whether or not anyone has started it. A read.
 */
export async function getConjugationLessonCoverage(
  db: DbClient,
  input: { languageId: string; tenseCode: string },
): Promise<
  ConjugationLessonCoveragePage & { config: ConjugationLanguageConfig }
> {
  const language = await getLanguageById(db, input.languageId);
  if (!language) throw lessonNotFound();
  const config = getConjugationConfig(language.code);
  if (!config) {
    throw refused("Grammar Practice doesn't support this language yet.");
  }
  if (!findConjugationTense(config, input.tenseCode)) {
    throw refused("This language has no such tense in Grammar Practice.");
  }

  const stored = await listSharedLessons(db, input);
  const byGroup = new Map(
    stored.map((lesson) => [lesson.groupCode ?? "", lesson]),
  );
  return {
    config,
    rows: config.regularGroups.flatMap((group) => {
      const title = describeSharedLesson(config, input.tenseCode, group.code);
      if (!title) return [];
      return [
        {
          key: group.code,
          title,
          coverage: coverageOf(byGroup.get(group.code)),
        },
      ];
    }),
  };
}
