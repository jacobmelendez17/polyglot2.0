import type { DbClient } from "@/db/client";
import {
  buildConjugationSentenceEditorModel,
  findConjugationTense,
  getConjugationConfig,
  isVerbPartOfSpeech,
  normalizeSentenceContent,
  sentenceContentsEqual,
  validateSentenceContent,
  type ConjugationLanguageConfig,
  type ConjugationSentenceContent,
  type ConjugationSentenceEditorModel,
  type ConjugationSentenceIssue,
} from "@/domains/curriculum/conjugation";
import {
  getConjugationVerb,
  type ConjugationVerb,
} from "@/domains/curriculum/conjugation/conjugation-admin-repository";
import {
  deleteSentence,
  insertSentence,
  listSentencesForVerb,
  lockSentence,
  updateSentence,
  type StoredConjugationSentence,
} from "@/domains/curriculum/conjugation/sentence-admin-repository";
import { lockLearningItemForEdit } from "@/domains/curriculum/curriculum-mutation-repository";
import { withIdempotency } from "@/domains/idempotency";
import { AdminError } from "@/lib/errors/admin-errors";

import { recordAuditEvent } from "./audit-repository";
import { invalidateCurriculumCache } from "./cache-invalidation";

/**
 * The Admin workflow for Grammar Practice's practice sentences (spec 28 §16):
 * writing one, publishing it, withdrawing it, bringing it back, and deleting one
 * that was never needed. Authentication, authorization and rate limiting happen
 * in the caller, as for every Admin command; idempotency, the version check,
 * validation and the audit event all happen here, in one transaction.
 *
 * **Edited in place.** Unlike a conjugation chart or a lesson, a sentence has
 * no draft layer: it is one short piece of text, and a second copy to review
 * would cost more than it protects. What keeps learners from seeing unreviewed
 * text is instead who may touch a published sentence — only someone who may
 * publish (`actorCanPublish`, the caller's own answer from the role). A writer
 * writes new sentences and edits their `pending` ones; an Admin approves,
 * withdraws and restores, and is the only one to change a live one.
 *
 * **Complete at save.** Every stored sentence passes the same rules a publish
 * would apply (`validateSentenceContent`), so a sentence in the table can always
 * be published and publishing is only the approval. It is judged again at
 * publish, in case the rules or the language's subjects moved since it was
 * written.
 *
 * **One concurrency token.** `conjugation_sentences.version` moves on every
 * change to a sentence — its content or its status. Every command after the
 * first save names the version the screen last saw; a stale one is
 * `ADMIN_EDIT_CONFLICT`, never a silent overwrite.
 *
 * **One lock.** Every command locks the *verb's* `learning_items` row first
 * (`FOR UPDATE`), the same lock every other edit of that verb takes, then the
 * sentence row, so two commands for one verb take turns.
 */

type SentenceStatus = "pending" | "published" | "archived";

/** What every command answers: where the sentence stands now. */
export type ConjugationSentenceCommandResult = {
  learningItemId: string;
  tenseCode: string;
  sentenceId: string;
  /** `deleted` once the sentence is gone. */
  status: SentenceStatus | "deleted";
  version: number;
  /** `false` only for a save that changed nothing (no write, no version move, no audit event). */
  changed: boolean;
};

type CommandBase = {
  learningItemId: string;
  tenseCode: string;
  actorUserId: string;
  idempotencyKey: string;
};

export type SaveConjugationSentenceServiceInput = CommandBase & {
  /** The sentence being edited; `null` when writing a new one. */
  sentenceId: string | null;
  /** The version the screen last saw; `null` when writing a new sentence. */
  expectedVersion: number | null;
  /** Whether the actor may publish — and so may change a sentence that is live. */
  actorCanPublish: boolean;
  content: ConjugationSentenceContent;
};

export type ConjugationSentenceCommandServiceInput = CommandBase & {
  sentenceId: string;
  expectedVersion: number;
};

export type DeleteConjugationSentenceServiceInput =
  ConjugationSentenceCommandServiceInput & {
    /** Whether the actor may publish — and so may delete a withdrawn sentence. */
    actorCanPublish: boolean;
  };

type Target = {
  verb: ConjugationVerb;
  config: ConjugationLanguageConfig;
};

const RESOURCE_TYPE = "conjugation_sentence";

/** The one answer for "no such verb" and "not a vocabulary item", so a caller learns nothing about ids it did not name correctly. */
function verbNotFound(): AdminError {
  return new AdminError(
    "CURRICULUM_ITEM_NOT_FOUND",
    "That verb could not be found.",
  );
}

function sentenceNotFound(): AdminError {
  return new AdminError(
    "CURRICULUM_ITEM_NOT_FOUND",
    "That sentence could not be found.",
  );
}

function refused(message: string): AdminError {
  return new AdminError("CURRICULUM_VALIDATION_FAILED", message);
}

/**
 * The verb and what is known about conjugating it, or the reason it cannot have
 * practice sentences: not a vocabulary item, not a verb, a language or tense
 * Grammar Practice does not offer, or an archived item.
 */
async function resolveTarget(
  db: DbClient,
  learningItemId: string,
  requestedTenseCode: string | undefined,
): Promise<Target & { tenseCode: string }> {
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
    throw refused(`“${verb.term}” isn't a verb, so it has no sentences.`);
  }
  if (verb.itemStatus === "archived") {
    throw refused("Archived items cannot be edited.");
  }
  return { verb, config, tenseCode };
}

/** Locks the verb's row, then resolves it — the first thing every command does. */
async function lockTarget(
  tx: DbClient,
  learningItemId: string,
  tenseCode: string,
): Promise<Target> {
  const locked = await lockLearningItemForEdit(tx, learningItemId);
  if (!locked) throw verbNotFound();
  const { verb, config } = await resolveTarget(tx, learningItemId, tenseCode);
  return { verb, config };
}

/** The sentence, locked — and only if it belongs to this verb and tense, so an id cannot reach across verbs. */
async function lockOwnSentence(
  tx: DbClient,
  input: CommandBase & { sentenceId: string },
): Promise<StoredConjugationSentence> {
  const stored = await lockSentence(tx, input.sentenceId);
  if (
    !stored ||
    stored.learningItemId !== input.learningItemId ||
    stored.tenseCode !== input.tenseCode
  ) {
    throw sentenceNotFound();
  }
  return stored;
}

function statusOf(stored: StoredConjugationSentence): SentenceStatus {
  // `draft` is a status the column allows and nothing writes; it reads as pending.
  return stored.status === "draft" ? "pending" : stored.status;
}

/** Refuses a command made from a screen that is out of date. */
function assertVersion(
  stored: StoredConjugationSentence,
  expectedVersion: number,
) {
  if (stored.version !== expectedVersion) {
    throw new AdminError(
      "ADMIN_EDIT_CONFLICT",
      "This sentence changed after you opened it. Reload the latest version before continuing.",
    );
  }
}

/** One sentence for a refusal that may have several causes: the first, and how many more. */
function assertNoIssues(issues: readonly ConjugationSentenceIssue[]): void {
  const [first, ...rest] = issues;
  if (!first) return;
  throw refused(
    rest.length === 0
      ? first.message
      : `${first.message} (${rest.length} more ${rest.length === 1 ? "problem" : "problems"}.)`,
  );
}

function resultOf(
  input: CommandBase,
  sentenceId: string,
  state: { status: SentenceStatus | "deleted"; version: number },
  changed: boolean,
): ConjugationSentenceCommandResult {
  return {
    learningItemId: input.learningItemId,
    tenseCode: input.tenseCode,
    sentenceId,
    ...state,
    changed,
  };
}

/**
 * Writes a sentence (authoring: writer or Admin) — a new one as `pending`, or
 * an edit to an existing one in place. A published sentence is changed only by
 * an actor who may publish; an archived one is not edited until it is restored.
 * A save that changes nothing writes nothing, moves nothing and records
 * nothing: re-saving an unchanged sentence must not accumulate audit events.
 */
export async function saveConjugationSentence(
  db: DbClient,
  input: SaveConjugationSentenceServiceInput,
): Promise<ConjugationSentenceCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation-sentence.save",
      key: input.idempotencyKey,
      payload: {
        learningItemId: input.learningItemId,
        tenseCode: input.tenseCode,
        sentenceId: input.sentenceId,
        expectedVersion: input.expectedVersion,
        content: input.content,
      },
    },
    async (tx) => {
      const { verb, config } = await lockTarget(
        tx,
        input.learningItemId,
        input.tenseCode,
      );

      const content = normalizeSentenceContent(input.content);
      assertNoIssues(validateSentenceContent(content, config));

      if (input.sentenceId === null) {
        // Writing a new one. A client that believes one exists is out of date.
        if (input.expectedVersion !== null) {
          throw new AdminError("ADMIN_EDIT_CONFLICT");
        }
        const created = await insertSentence(tx, {
          languageId: verb.languageId,
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
          content,
        });
        await recordAuditEvent(tx, {
          actorUserId: input.actorUserId,
          action: "CONJUGATION_SENTENCE_SAVED",
          resourceType: RESOURCE_TYPE,
          resourceId: created.id,
          afterData: {
            learningItemId: input.learningItemId,
            tenseCode: input.tenseCode,
            created: true,
            content,
          },
        });
        invalidateCurriculumCache(verb.languageId);
        return resultOf(
          input,
          created.id,
          { status: "pending", version: created.version },
          true,
        );
      }

      if (input.expectedVersion === null) {
        throw new AdminError("ADMIN_EDIT_CONFLICT");
      }
      const stored = await lockOwnSentence(tx, {
        ...input,
        sentenceId: input.sentenceId,
      });
      assertVersion(stored, input.expectedVersion);
      const status = statusOf(stored);
      if (status === "archived") {
        throw refused("This sentence is archived. Restore it before editing.");
      }
      if (status === "published" && !input.actorCanPublish) {
        throw new AdminError(
          "FORBIDDEN",
          "Only an administrator can change a published sentence.",
        );
      }
      if (sentenceContentsEqual(stored.content, content)) {
        return resultOf(
          input,
          stored.id,
          { status, version: stored.version },
          false,
        );
      }

      const { version } = await updateSentence(tx, stored.id, { content });
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_SENTENCE_SAVED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: {
          version: stored.version,
          status,
          content: stored.content,
        },
        afterData: {
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
          content,
        },
      });
      invalidateCurriculumCache(verb.languageId);
      return resultOf(input, stored.id, { status, version }, true);
    },
  );
}

/**
 * Publishes a sentence (Admin only — the caller checks): the approval that
 * makes it learner-visible. Only a `pending` sentence is published; an archived
 * one is restored first. It is judged against the rules again here.
 */
export async function publishConjugationSentence(
  db: DbClient,
  input: ConjugationSentenceCommandServiceInput,
): Promise<ConjugationSentenceCommandResult> {
  return runStatusChange(db, input, {
    operation: "admin.conjugation-sentence.publish",
    action: "CONJUGATION_SENTENCE_PUBLISHED",
    nextStatus: "published",
    allowedFrom: ["pending"],
    refusal: {
      published: "This sentence is already published.",
      archived: "Archived sentences cannot be published. Restore it first.",
    },
    revalidate: true,
  });
}

/** Withdraws a sentence from learners (Admin only). It keeps its text and can be restored. */
export async function archiveConjugationSentence(
  db: DbClient,
  input: ConjugationSentenceCommandServiceInput,
): Promise<ConjugationSentenceCommandResult> {
  return runStatusChange(db, input, {
    operation: "admin.conjugation-sentence.archive",
    action: "CONJUGATION_SENTENCE_ARCHIVED",
    nextStatus: "archived",
    allowedFrom: ["pending", "published"],
    refusal: { archived: "This sentence is already archived." },
    revalidate: false,
  });
}

/** Brings an archived sentence back as `pending` (Admin only): it is approved again before learners see it. */
export async function restoreConjugationSentence(
  db: DbClient,
  input: ConjugationSentenceCommandServiceInput,
): Promise<ConjugationSentenceCommandResult> {
  return runStatusChange(db, input, {
    operation: "admin.conjugation-sentence.restore",
    action: "CONJUGATION_SENTENCE_RESTORED",
    nextStatus: "pending",
    allowedFrom: ["archived"],
    refusal: {
      pending: "Only an archived sentence can be restored.",
      published: "Only an archived sentence can be restored.",
    },
    revalidate: false,
  });
}

type StatusChange = {
  operation: string;
  action:
    | "CONJUGATION_SENTENCE_PUBLISHED"
    | "CONJUGATION_SENTENCE_ARCHIVED"
    | "CONJUGATION_SENTENCE_RESTORED";
  nextStatus: SentenceStatus;
  allowedFrom: readonly SentenceStatus[];
  /** What to tell the actor when the sentence is in a status the change cannot start from. */
  refusal: Partial<Record<SentenceStatus, string>>;
  /** Judge the sentence against the content rules again (publishing). */
  revalidate: boolean;
};

async function runStatusChange(
  db: DbClient,
  input: ConjugationSentenceCommandServiceInput,
  change: StatusChange,
): Promise<ConjugationSentenceCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: change.operation,
      key: input.idempotencyKey,
      payload: {
        learningItemId: input.learningItemId,
        tenseCode: input.tenseCode,
        sentenceId: input.sentenceId,
        expectedVersion: input.expectedVersion,
      },
    },
    async (tx) => {
      const { verb, config } = await lockTarget(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      const stored = await lockOwnSentence(tx, input);
      assertVersion(stored, input.expectedVersion);
      const status = statusOf(stored);
      if (!change.allowedFrom.includes(status)) {
        throw refused(
          change.refusal[status] ??
            "That change isn't available for this sentence.",
        );
      }
      if (change.revalidate) {
        assertNoIssues(
          validateSentenceContent(
            normalizeSentenceContent(stored.content),
            config,
          ),
        );
      }

      const { version } = await updateSentence(tx, stored.id, {
        status: change.nextStatus,
      });
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: change.action,
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: { version: stored.version, status },
        afterData: {
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
          version,
          status: change.nextStatus,
          content: stored.content,
        },
      });
      invalidateCurriculumCache(verb.languageId);
      return resultOf(
        input,
        stored.id,
        { status: change.nextStatus, version },
        true,
      );
    },
  );
}

/**
 * Deletes a sentence that was never published or has been withdrawn. A live
 * sentence is archived first, so nothing a learner may be looking at vanishes in
 * one step; a withdrawn one is deleted only by an actor who may publish, as
 * withdrawing it was.
 */
export async function deleteConjugationSentence(
  db: DbClient,
  input: DeleteConjugationSentenceServiceInput,
): Promise<ConjugationSentenceCommandResult> {
  return withIdempotency(
    db,
    {
      userId: input.actorUserId,
      operation: "admin.conjugation-sentence.delete",
      key: input.idempotencyKey,
      payload: {
        learningItemId: input.learningItemId,
        tenseCode: input.tenseCode,
        sentenceId: input.sentenceId,
        expectedVersion: input.expectedVersion,
      },
    },
    async (tx) => {
      const { verb } = await lockTarget(
        tx,
        input.learningItemId,
        input.tenseCode,
      );
      const stored = await lockOwnSentence(tx, input);
      assertVersion(stored, input.expectedVersion);
      const status = statusOf(stored);
      if (status === "published") {
        throw refused(
          "Archive a published sentence before deleting it, so learners are not left mid-exercise.",
        );
      }
      if (status === "archived" && !input.actorCanPublish) {
        throw new AdminError(
          "FORBIDDEN",
          "Only an administrator can delete an archived sentence.",
        );
      }

      await deleteSentence(tx, stored.id);
      await recordAuditEvent(tx, {
        actorUserId: input.actorUserId,
        action: "CONJUGATION_SENTENCE_DELETED",
        resourceType: RESOURCE_TYPE,
        resourceId: stored.id,
        beforeData: {
          learningItemId: input.learningItemId,
          tenseCode: input.tenseCode,
          version: stored.version,
          status,
          content: stored.content,
        },
      });
      invalidateCurriculumCache(verb.languageId);
      return resultOf(
        input,
        stored.id,
        { status: "deleted", version: stored.version },
        true,
      );
    },
  );
}

/**
 * Everything the Admin sentence screen needs for one verb and tense. A read: it
 * takes no lock and records nothing. `tenseCode` left out means the language's
 * first tense. Refuses a verb or tense that cannot have sentences with the same
 * errors a command does, so the page can answer a stale address with a 404.
 */
export async function getConjugationSentenceEditor(
  db: DbClient,
  input: { learningItemId: string; tenseCode?: string },
): Promise<ConjugationSentenceEditorModel> {
  const { verb, config, tenseCode } = await resolveTarget(
    db,
    input.learningItemId,
    input.tenseCode,
  );
  const sentences = await listSentencesForVerb(db, {
    learningItemId: input.learningItemId,
    tenseCode,
  });
  return buildConjugationSentenceEditorModel({
    verb,
    config,
    tenseCode,
    sentences,
  });
}
