import { describe, expect, it } from "vitest";

import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";
import { getConjugationConfig } from "@/domains/curriculum/conjugation";
import type { ConjugationSentenceContent } from "@/domains/curriculum/conjugation";
import {
  getPublishedSentencesByIds,
  listCompleteSentenceSets,
} from "@/domains/curriculum/conjugation/sentence-content-repository";
import {
  createLearner,
  createLevel,
  createVocabularyItem,
  ensureSpanish,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";
import { AdminError } from "@/lib/errors/admin-errors";

import { getAuditEvents } from "./audit-repository";
import {
  archiveConjugationSentence,
  deleteConjugationSentence,
  getConjugationSentenceEditor,
  publishConjugationSentence,
  restoreConjugationSentence,
  saveConjugationSentence,
} from "./conjugation-sentence-service";

const TENSE = "present_indicative";
const CONFIG = getConjugationConfig("es-MX")!;
const SUBJECT_CODES = CONFIG.subjects.map((subject) => subject.code);

const CONTENT: ConjugationSentenceContent = {
  subjectCode: "yo",
  kind: "simple",
  text: "Yo ___ en la biblioteca.",
  translation: "I study in the library.",
  answer: "estudio",
  acceptedVariations: [],
  availableFromLevel: 1,
};

/** One verb in a level of its own, a person to act as, and a learner who could be given the sentences. */
async function world(tx: TestTx) {
  const languageId = await ensureSpanish(tx);
  const actorUserId = await createLearner(tx, languageId);
  const learnerId = await createLearner(tx, languageId);
  const level = await createLevel(tx, {
    languageId,
    unlockedFor: [learnerId],
  });
  const verbId = await createVocabularyItem(tx, {
    languageId,
    levelId: level.levelId,
    groupId: level.groupId,
    term: "estudiar",
  });
  return { languageId, actorUserId, learnerId, ...level, verbId };
}
type World = Awaited<ReturnType<typeof world>>;

const base = (w: World) => ({
  learningItemId: w.verbId,
  tenseCode: TENSE,
  actorUserId: w.actorUserId,
});

/** A retry of an earlier request reuses its id; anything else is a request of its own. */
const requestOf = (options: { retryOf?: string }) =>
  options.retryOf ?? crypto.randomUUID();

const save = (
  tx: TestTx,
  w: World,
  content: ConjugationSentenceContent = CONTENT,
  options: {
    sentenceId?: string | null;
    expectedVersion?: number | null;
    actorCanPublish?: boolean;
    /** Sent twice to prove a retried request is answered once. */
    retryOf?: string;
  } = {},
) =>
  saveConjugationSentence(tx, {
    ...base(w),
    idempotencyKey: requestOf(options),
    sentenceId: options.sentenceId ?? null,
    expectedVersion: options.expectedVersion ?? null,
    actorCanPublish: options.actorCanPublish ?? true,
    content,
  });

const command = (
  fn: typeof publishConjugationSentence,
  tx: TestTx,
  w: World,
  created: { sentenceId: string; version: number },
) =>
  fn(tx, {
    ...base(w),
    idempotencyKey: crypto.randomUUID(),
    sentenceId: created.sentenceId,
    expectedVersion: created.version,
  });

const learnerSees = (tx: TestTx, w: World, ids: string[]) =>
  getPublishedSentencesByIds(tx, { languageId: w.languageId, ids });

const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => error,
  );

async function auditActions(tx: TestTx, resourceId: string) {
  const { items } = await getAuditEvents(tx, { resourceId, limit: 50 });
  return items.map((event) => event.action).sort();
}

/* -------------------------------------------------------------------------- */

describe("saveConjugationSentence", () => {
  it("writes a new sentence as pending, with an audit event, and learners cannot see it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);

      expect(created).toMatchObject({
        status: "pending",
        version: 1,
        changed: true,
        learningItemId: w.verbId,
        tenseCode: TENSE,
      });
      expect(await auditActions(tx, created.sentenceId)).toEqual([
        "CONJUGATION_SENTENCE_SAVED",
      ]);
      expect(await learnerSees(tx, w, [created.sentenceId])).toEqual([]);
    });
  });

  it("normalizes what it stores", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, {
        ...CONTENT,
        text: "  Yo   ___ en la biblioteca. ",
        acceptedVariations: ["  ", "  yo   estudio "],
      });
      const editor = await getConjugationSentenceEditor(tx, {
        learningItemId: w.verbId,
      });
      expect(editor.sentences).toEqual([
        expect.objectContaining({
          id: created.sentenceId,
          text: "Yo ___ en la biblioteca.",
          acceptedVariations: ["yo estudio"],
        }),
      ]);
    });
  });

  it.each([
    ["no blank", { text: "Yo estudio en la biblioteca." }],
    ["two blanks", { text: "Yo ___ y tú ___." }],
    ["no translation", { translation: "" }],
    ["no answer", { answer: "" }],
    ["a subject the language lacks", { subjectCode: "vosotros" }],
  ])("refuses %s, and stores nothing", async (_label, patch) => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      expect(
        await refusal(save(tx, w, { ...CONTENT, ...patch })),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      const editor = await getConjugationSentenceEditor(tx, {
        learningItemId: w.verbId,
      });
      expect(editor.sentences).toEqual([]);
    });
  });

  it("edits a pending sentence in place and moves its version; saving it unchanged does nothing", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);

      const edited = await save(
        tx,
        w,
        { ...CONTENT, answer: "estudié" },
        { sentenceId: created.sentenceId, expectedVersion: created.version },
      );
      expect(edited).toMatchObject({ changed: true, version: 2 });

      const same = await save(
        tx,
        w,
        { ...CONTENT, answer: "estudié" },
        { sentenceId: created.sentenceId, expectedVersion: edited.version },
      );
      expect(same).toMatchObject({ changed: false, version: 2 });
      expect(await auditActions(tx, created.sentenceId)).toEqual([
        "CONJUGATION_SENTENCE_SAVED",
        "CONJUGATION_SENTENCE_SAVED",
      ]);
    });
  });

  it("refuses an edit made from a stale screen", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      await save(
        tx,
        w,
        { ...CONTENT, answer: "estudié" },
        { sentenceId: created.sentenceId, expectedVersion: 1 },
      );
      expect(
        await refusal(
          save(
            tx,
            w,
            { ...CONTENT, answer: "estudiaré" },
            { sentenceId: created.sentenceId, expectedVersion: 1 },
          ),
        ),
      ).toMatchObject({ code: "ADMIN_EDIT_CONFLICT" });
    });
  });

  it("only someone who may publish can change a published sentence", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      const published = await command(
        publishConjugationSentence,
        tx,
        w,
        created,
      );

      const edit = { ...CONTENT, answer: "estudié" };
      const asWriter = await refusal(
        save(tx, w, edit, {
          sentenceId: created.sentenceId,
          expectedVersion: published.version,
          actorCanPublish: false,
        }),
      );
      expect(asWriter).toBeInstanceOf(AdminError);
      expect(asWriter).toMatchObject({ code: "FORBIDDEN" });

      const asAdmin = await save(tx, w, edit, {
        sentenceId: created.sentenceId,
        expectedVersion: published.version,
        actorCanPublish: true,
      });
      expect(asAdmin).toMatchObject({ status: "published", changed: true });
      // The live text changed with it: that is what an Admin editing a live sentence means.
      expect(await learnerSees(tx, w, [created.sentenceId])).toEqual([
        expect.objectContaining({ answer: "estudié" }),
      ]);
    });
  });

  it("will not reach across verbs: another verb's sentence id is not found", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      const otherVerb = await createVocabularyItem(tx, {
        languageId: w.languageId,
        levelId: w.levelId,
        groupId: w.groupId,
        term: "caminar",
      });
      expect(
        await refusal(
          saveConjugationSentence(tx, {
            learningItemId: otherVerb,
            tenseCode: TENSE,
            actorUserId: w.actorUserId,
            idempotencyKey: crypto.randomUUID(),
            sentenceId: created.sentenceId,
            expectedVersion: created.version,
            actorCanPublish: true,
            content: CONTENT,
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_ITEM_NOT_FOUND" });
    });
  });

  it("refuses a word that is not a verb, an archived item and a tense the language lacks", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const noun = await createVocabularyItem(tx, {
        languageId: w.languageId,
        levelId: w.levelId,
        groupId: w.groupId,
        term: "casa",
        partOfSpeech: "noun",
      });
      expect(
        await refusal(
          saveConjugationSentence(tx, {
            ...base(w),
            learningItemId: noun,
            idempotencyKey: crypto.randomUUID(),
            sentenceId: null,
            expectedVersion: null,
            actorCanPublish: true,
            content: CONTENT,
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      expect(
        await refusal(
          saveConjugationSentence(tx, {
            ...base(w),
            tenseCode: "future",
            idempotencyKey: crypto.randomUUID(),
            sentenceId: null,
            expectedVersion: null,
            actorCanPublish: true,
            content: CONTENT,
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
    });
  });

  it("replays a retried command instead of writing twice", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const request = crypto.randomUUID();
      const first = await save(tx, w, CONTENT, { retryOf: request });
      const again = await save(tx, w, CONTENT, { retryOf: request });
      expect(again).toEqual(first);
      const editor = await getConjugationSentenceEditor(tx, {
        learningItemId: w.verbId,
      });
      expect(editor.sentences).toHaveLength(1);
    });
  });
});

describe("publishing, withdrawing and restoring", () => {
  it("publishes a pending sentence, makes it visible to learners, and records who approved it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      const published = await command(
        publishConjugationSentence,
        tx,
        w,
        created,
      );

      expect(published).toMatchObject({ status: "published", version: 2 });
      expect(await learnerSees(tx, w, [created.sentenceId])).toEqual([
        expect.objectContaining({
          id: created.sentenceId,
          text: CONTENT.text,
          answer: "estudio",
        }),
      ]);
      expect(await auditActions(tx, created.sentenceId)).toEqual([
        "CONJUGATION_SENTENCE_PUBLISHED",
        "CONJUGATION_SENTENCE_SAVED",
      ]);
    });
  });

  it("refuses to publish twice, or from a stale version", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      const published = await command(
        publishConjugationSentence,
        tx,
        w,
        created,
      );
      expect(
        await refusal(command(publishConjugationSentence, tx, w, published)),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      expect(
        await refusal(command(publishConjugationSentence, tx, w, created)),
      ).toMatchObject({ code: "ADMIN_EDIT_CONFLICT" });
    });
  });

  it("withdraws a published sentence from learners, and restores it as pending — never straight back", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      const published = await command(
        publishConjugationSentence,
        tx,
        w,
        created,
      );

      const archived = await command(
        archiveConjugationSentence,
        tx,
        w,
        published,
      );
      expect(archived.status).toBe("archived");
      expect(await learnerSees(tx, w, [created.sentenceId])).toEqual([]);
      // An archived sentence is neither edited nor published until restored.
      expect(
        await refusal(
          save(tx, w, CONTENT, {
            sentenceId: created.sentenceId,
            expectedVersion: archived.version,
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      expect(
        await refusal(command(publishConjugationSentence, tx, w, archived)),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });

      const restored = await command(
        restoreConjugationSentence,
        tx,
        w,
        archived,
      );
      expect(restored.status).toBe("pending");
      expect(await learnerSees(tx, w, [created.sentenceId])).toEqual([]);
      // Only an archived sentence is restored.
      expect(
        await refusal(command(restoreConjugationSentence, tx, w, restored)),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
    });
  });
});

describe("deleteConjugationSentence", () => {
  const remove = (
    tx: TestTx,
    w: World,
    created: { sentenceId: string; version: number },
    actorCanPublish = true,
  ) =>
    deleteConjugationSentence(tx, {
      ...base(w),
      idempotencyKey: crypto.randomUUID(),
      sentenceId: created.sentenceId,
      expectedVersion: created.version,
      actorCanPublish,
    });

  it("deletes a pending sentence, keeping an audit event of what it said", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      const removed = await remove(tx, w, created, false);
      expect(removed).toMatchObject({ status: "deleted", changed: true });
      expect(
        (await getConjugationSentenceEditor(tx, { learningItemId: w.verbId }))
          .sentences,
      ).toEqual([]);
      const { items } = await getAuditEvents(tx, {
        resourceId: created.sentenceId,
        action: "CONJUGATION_SENTENCE_DELETED",
        limit: 5,
      });
      expect(JSON.stringify(items[0])).toContain("estudio");
    });
  });

  it("will not delete a live sentence: it is archived first", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      const published = await command(
        publishConjugationSentence,
        tx,
        w,
        created,
      );
      expect(await refusal(remove(tx, w, published))).toMatchObject({
        code: "CURRICULUM_VALIDATION_FAILED",
      });
    });
  });

  it("leaves an archived sentence to someone who may publish", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w);
      const published = await command(
        publishConjugationSentence,
        tx,
        w,
        created,
      );
      const archived = await command(
        archiveConjugationSentence,
        tx,
        w,
        published,
      );
      expect(await refusal(remove(tx, w, archived, false))).toMatchObject({
        code: "FORBIDDEN",
      });
      expect(await remove(tx, w, archived, true)).toMatchObject({
        status: "deleted",
      });
    });
  });
});

describe("what makes a stage available", () => {
  it("a kind is complete only when every subject has a published sentence — for the editor and for learners", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const setOf = async () =>
        listCompleteSentenceSets(tx, {
          userId: w.learnerId,
          languageId: w.languageId,
          learningItemIds: [w.verbId],
          requiredSubjectCodes: SUBJECT_CODES,
        });

      let last: { sentenceId: string; version: number } | null = null;
      for (const subjectCode of SUBJECT_CODES) {
        const created = await save(tx, w, {
          ...CONTENT,
          subjectCode,
          text: `${subjectCode} ___ ahora.`,
        });
        last = await command(publishConjugationSentence, tx, w, created);
        const editor = await getConjugationSentenceEditor(tx, {
          learningItemId: w.verbId,
        });
        const simple = editor.coverage.find(
          (entry) => entry.kind === "simple",
        )!;
        const isLast = subjectCode === SUBJECT_CODES[SUBJECT_CODES.length - 1];
        expect(simple.isComplete).toBe(isLast);
        expect(await setOf()).toHaveLength(isLast ? 1 : 0);
      }

      // Withdrawing any one of them closes the stage again.
      await command(archiveConjugationSentence, tx, w, last!);
      expect(await setOf()).toEqual([]);
    });
  });
});
