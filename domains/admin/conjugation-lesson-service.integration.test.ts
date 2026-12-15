import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  conjugationLessons,
  userConjugationLessonCompletions,
} from "@/db/schema";
import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";
import {
  EMPTY_CONJUGATION_LESSON_CONTENT,
  type ConjugationLessonContent,
} from "@/domains/curriculum/conjugation";
import {
  getPublishedLesson,
  listPublishedLessonIdentities,
} from "@/domains/curriculum/conjugation/lesson-content-repository";
import {
  PUBLISHABLE_LESSON_CONTENT,
  TENER_FORMS,
  createConjugation,
  createLearner,
  createLevel,
  createUnsupportedLanguage,
  createVocabularyItem,
  ensureSpanish,
  recordLessonCompletion,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";
import { AdminError } from "@/lib/errors/admin-errors";

import { getAuditEvents } from "./audit-repository";
import {
  archiveConjugationLesson,
  discardConjugationLessonDraft,
  getConjugationLessonCoverage,
  getConjugationLessonEditor,
  publishConjugationLesson,
  restoreConjugationLesson,
  saveConjugationLesson,
} from "./conjugation-lesson-service";

/**
 * Spec 28 §16.3 against the real database: writing, publishing, withdrawing
 * and restoring a conjugation lesson, with the two layers of content (live and
 * one open draft), the version check, idempotency and the audit trail that the
 * Admin workflow promises. What a learner can read is checked through the
 * learner-facing reader, never by looking at the row.
 */

const TENSE = "present_indicative";
const SHARED = { kind: "shared", groupCode: "ar" } as const;

const text = (overrides: Partial<ConjugationLessonContent> = {}) => ({
  ...PUBLISHABLE_LESSON_CONTENT,
  ...overrides,
});
const IRREGULAR_TEXT = text({
  explanation: "The yo form adds a g, and the stem changes in most others.",
  stemChanges: "e becomes ie in tú, él and ellos.",
});

/** A person to act as, and the language the lessons are in. */
async function world(tx: TestTx) {
  const languageId = await ensureSpanish(tx);
  const actorUserId = await createLearner(tx, languageId);
  return { tx, languageId, actorUserId };
}
type World = Awaited<ReturnType<typeof world>>;

const command = (w: World, lessonKey = "ar") => ({
  languageId: w.languageId,
  lessonKey,
  tenseCode: TENSE,
  actorUserId: w.actorUserId,
  idempotencyKey: crypto.randomUUID(),
});

const save = (
  w: World,
  content: ConjugationLessonContent,
  expectedVersion: number | null,
  options: { lessonKey?: string; idempotencyKey?: string } = {},
) =>
  saveConjugationLesson(w.tx, {
    ...command(w, options.lessonKey),
    ...(options.idempotencyKey
      ? { idempotencyKey: options.idempotencyKey }
      : {}),
    expectedVersion,
    content,
  });
const publish = (w: World, expectedVersion: number, lessonKey = "ar") =>
  publishConjugationLesson(w.tx, { ...command(w, lessonKey), expectedVersion });
const archive = (w: World, expectedVersion: number, lessonKey = "ar") =>
  archiveConjugationLesson(w.tx, {
    ...command(w, lessonKey),
    expectedVersion,
    reason: "Rewriting it.",
  });
const restore = (w: World, expectedVersion: number, lessonKey = "ar") =>
  restoreConjugationLesson(w.tx, { ...command(w, lessonKey), expectedVersion });
const discard = (w: World, expectedVersion: number, lessonKey = "ar") =>
  discardConjugationLessonDraft(w.tx, {
    ...command(w, lessonKey),
    expectedVersion,
  });

/** What a learner is shown for this lesson: its live, published content, or nothing. */
const learnerSees = async (w: World) =>
  (
    await getPublishedLesson(w.tx, {
      languageId: w.languageId,
      tenseCode: TENSE,
      address: SHARED,
    })
  )?.content ?? null;

async function auditActions(tx: TestTx, resourceId: string) {
  const { items } = await getAuditEvents(tx, { resourceId, limit: 50 });
  return items.map((event) => event.action).sort();
}

const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => error,
  );
const adminCode = async (promise: Promise<unknown>) => {
  const error = await refusal(promise);
  return error instanceof AdminError ? error.code : error;
};

/** A published irregular verb with its conjugation saved, ready to be given a lesson of its own. */
async function irregularVerb(
  w: World,
  classification: "regular" | "irregular" = "irregular",
) {
  const level = await createLevel(w.tx, { languageId: w.languageId });
  const learningItemId = await createVocabularyItem(w.tx, {
    languageId: w.languageId,
    levelId: level.levelId,
    groupId: level.groupId,
    term: "tener",
  });
  const conjugationId = await createConjugation(w.tx, {
    languageId: w.languageId,
    learningItemId,
    classification,
    forms: TENER_FORMS,
  });
  return { learningItemId, conjugationId };
}

/* -------------------------------------------------------------------------- */

describe("saveConjugationLesson — a shared lesson", () => {
  it("creates a pending lesson, audits it, and shows learners nothing", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      const result = await save(w, text(), null);

      expect(result).toMatchObject({
        key: "ar",
        kind: "shared",
        tenseCode: TENSE,
        status: "pending",
        version: 1,
        hasDraft: false,
        changed: true,
      });
      expect(await learnerSees(w)).toBeNull();
      expect(await listPublishedLessonIdentities(tx, w.languageId)).toEqual([]);
      expect(await auditActions(tx, result.lessonId)).toEqual([
        "CONJUGATION_LESSON_SAVED",
      ]);
    });
  });

  it("edits a pending lesson in place, and a save that changes nothing writes and audits nothing", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(w, text(), null);

      const unchanged = await save(w, text(), created.version);
      expect(unchanged).toMatchObject({
        changed: false,
        version: created.version,
      });

      const edited = await save(
        w,
        text({ tenseUsage: "Use it for what is true now and for habits." }),
        created.version,
      );
      expect(edited).toMatchObject({
        status: "pending",
        version: created.version + 1,
        hasDraft: false,
        changed: true,
      });
      expect(await auditActions(tx, created.lessonId)).toEqual([
        "CONJUGATION_LESSON_SAVED",
        "CONJUGATION_LESSON_SAVED",
      ]);
    });
  });

  it("cleans the text it keeps: blank notes and an empty example are dropped", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      await save(
        w,
        text({
          commonMistakes: ["Forgetting the -s.", "   "],
          examples: [
            { sentence: "Yo hablo.", translation: "I speak." },
            { sentence: " ", translation: "" },
          ],
        }),
        null,
      );

      const editor = await getConjugationLessonEditor(tx, {
        languageId: w.languageId,
        lessonKey: "ar",
        tenseCode: TENSE,
      });
      expect(editor.content.commonMistakes).toEqual(["Forgetting the -s."]);
      expect(editor.content.examples).toEqual([
        { sentence: "Yo hablo.", translation: "I speak." },
      ]);
    });
  });

  it("refuses a screen that is out of date, in either direction", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(w, text(), null);

      // Someone else already created it, and this screen thought it was new.
      expect(await adminCode(save(w, text(), null))).toBe(
        "ADMIN_EDIT_CONFLICT",
      );
      // Or this screen has an old version.
      expect(
        await adminCode(
          save(w, text({ tenseUsage: "Changed." }), created.version + 5),
        ),
      ).toBe("ADMIN_EDIT_CONFLICT");
      // Or it thought there was a lesson where none was written.
      expect(await adminCode(save(w, text(), 1, { lessonKey: "er" }))).toBe(
        "ADMIN_EDIT_CONFLICT",
      );
    });
  });

  it("refuses text that is too long, a half-written example, and a section only an irregular lesson has", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      expect(
        await adminCode(save(w, text({ tenseUsage: "x".repeat(2001) }), null)),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
      expect(
        await adminCode(
          save(
            w,
            text({ examples: [{ sentence: "Yo hablo.", translation: "" }] }),
            null,
          ),
        ),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
      expect(
        await adminCode(save(w, text({ stemChanges: "e becomes ie." }), null)),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
      // Nothing was written by any of them.
      const editor = await getConjugationLessonEditor(tx, {
        languageId: w.languageId,
        lessonKey: "ar",
        tenseCode: TENSE,
      });
      expect(editor.record).toBeNull();
    });
  });

  it("answers a retry with the same key as the first, and refuses the key for different content", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const key = crypto.randomUUID();

      const first = await save(w, text(), null, { idempotencyKey: key });
      const retry = await save(w, text(), null, { idempotencyKey: key });
      expect(retry).toEqual(first);

      expect(
        await refusal(
          save(w, text({ tenseUsage: "Different." }), null, {
            idempotencyKey: key,
          }),
        ),
      ).toMatchObject({ code: "IDEMPOTENCY_KEY_PAYLOAD_MISMATCH" });
      expect(await auditActions(tx, first.lessonId)).toEqual([
        "CONJUGATION_LESSON_SAVED",
      ]);
    });
  });

  it("names no lesson that does not exist: an unknown ending, an unknown tense, an unsupported language", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      expect(await adminCode(save(w, text(), null, { lessonKey: "xx" }))).toBe(
        "CURRICULUM_ITEM_NOT_FOUND",
      );
      expect(
        await adminCode(
          saveConjugationLesson(tx, {
            ...command(w),
            tenseCode: "future",
            expectedVersion: null,
            content: text(),
          }),
        ),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
      const other = await createUnsupportedLanguage(tx);
      expect(
        await adminCode(
          saveConjugationLesson(tx, {
            ...command(w),
            languageId: other,
            expectedVersion: null,
            content: text(),
          }),
        ),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
    });
  });
});

describe("saveConjugationLesson — an irregular verb's own lesson", () => {
  it("belongs to the verb's conjugation and is written only for an irregular verb", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await irregularVerb(w);

      const created = await save(w, IRREGULAR_TEXT, null, {
        lessonKey: tener.learningItemId,
      });

      expect(created).toMatchObject({
        key: tener.learningItemId,
        kind: "irregular",
        status: "pending",
        version: 1,
      });
      const [row] = await tx
        .select()
        .from(conjugationLessons)
        .where(eq(conjugationLessons.id, created.lessonId));
      expect(row).toMatchObject({
        kind: "irregular",
        conjugationId: tener.conjugationId,
        groupCode: null,
      });
    });
  });

  it("refuses a verb whose conjugation is regular — the shared lesson teaches it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const hablar = await irregularVerb(w, "regular");

      expect(
        await adminCode(
          save(w, text(), null, { lessonKey: hablar.learningItemId }),
        ),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
    });
  });

  it("refuses a verb that has no conjugation saved yet", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const level = await createLevel(tx, { languageId: w.languageId });
      const bare = await createVocabularyItem(tx, {
        languageId: w.languageId,
        levelId: level.levelId,
        groupId: level.groupId,
        term: "ser",
      });

      expect(
        await adminCode(save(w, IRREGULAR_TEXT, null, { lessonKey: bare })),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
    });
  });

  it("refuses an item that is not a verb, and one that is not in this language", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const level = await createLevel(tx, { languageId: w.languageId });
      const noun = await createVocabularyItem(tx, {
        languageId: w.languageId,
        levelId: level.levelId,
        groupId: level.groupId,
        term: "casa",
        partOfSpeech: "noun",
      });

      expect(
        await adminCode(save(w, IRREGULAR_TEXT, null, { lessonKey: noun })),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
      expect(
        await adminCode(
          save(w, IRREGULAR_TEXT, null, { lessonKey: crypto.randomUUID() }),
        ),
      ).toBe("CURRICULUM_ITEM_NOT_FOUND");
    });
  });
});

describe("publishConjugationLesson", () => {
  it("refuses a lesson that is missing what learners cannot do without, and says what", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(
        w,
        { ...EMPTY_CONJUGATION_LESSON_CONTENT, tenseUsage: "Now." },
        null,
      );

      const error = await refusal(publish(w, created.version));

      expect(error).toBeInstanceOf(AdminError);
      expect((error as AdminError).code).toBe("CURRICULUM_VALIDATION_FAILED");
      expect((error as AdminError).message).toMatch(/endings work/i);
      expect(await learnerSees(w)).toBeNull();
    });
  });

  it("makes a complete lesson what learners read, and audits it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(w, text(), null);

      const published = await publish(w, created.version);

      expect(published).toMatchObject({
        status: "published",
        hasDraft: false,
        version: created.version + 1,
      });
      expect(await learnerSees(w)).toEqual(text());
      expect(await auditActions(tx, created.lessonId)).toEqual([
        "CONJUGATION_LESSON_PUBLISHED",
        "CONJUGATION_LESSON_SAVED",
      ]);
    });
  });

  it("refuses a stale version, and a lesson nobody has written", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(w, text(), null);

      expect(await adminCode(publish(w, created.version + 1))).toBe(
        "ADMIN_EDIT_CONFLICT",
      );
      expect(await adminCode(publish(w, 1, "er"))).toBe(
        "CURRICULUM_VALIDATION_FAILED",
      );
    });
  });

  it("publishes a verb's own lesson, shown to learners at the verb's address", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await irregularVerb(w);
      const created = await save(w, IRREGULAR_TEXT, null, {
        lessonKey: tener.learningItemId,
      });

      await publish(w, created.version, tener.learningItemId);

      const seen = await getPublishedLesson(tx, {
        languageId: w.languageId,
        tenseCode: TENSE,
        address: { kind: "irregular", learningItemId: tener.learningItemId },
      });
      expect(seen?.content).toEqual(IRREGULAR_TEXT);
    });
  });
});

describe("a published lesson being edited", () => {
  async function live(w: World) {
    const created = await save(w, text(), null);
    return publish(w, created.version);
  }

  it("keeps showing learners the live text while the edit waits as a draft", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const published = await live(w);

      const edited = await save(
        w,
        text({ tenseUsage: "The new wording." }),
        published.version,
      );

      expect(edited).toMatchObject({ status: "published", hasDraft: true });
      expect(await learnerSees(w)).toEqual(text());
      const editor = await getConjugationLessonEditor(tx, {
        languageId: w.languageId,
        lessonKey: "ar",
        tenseCode: TENSE,
      });
      // The editor shows the draft and says what is live.
      expect(editor.content.tenseUsage).toBe("The new wording.");
      expect(editor.live?.tenseUsage).toBe(text().tenseUsage);
    });
  });

  it("applies the draft whole when published, and the draft is gone", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const published = await live(w);
      const edited = await save(
        w,
        text({ tenseUsage: "The new wording." }),
        published.version,
      );

      const result = await publish(w, edited.version);

      expect(result).toMatchObject({ status: "published", hasDraft: false });
      expect((await learnerSees(w))?.tenseUsage).toBe("The new wording.");
    });
  });

  it("drops the draft when an edit comes back to exactly what is live", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const published = await live(w);
      const edited = await save(
        w,
        text({ tenseUsage: "Something else." }),
        published.version,
      );

      const reverted = await save(w, text(), edited.version);

      expect(reverted).toMatchObject({ hasDraft: false, changed: true });
    });
  });

  it("refuses to publish when nothing is waiting", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const published = await live(w);

      expect(await adminCode(publish(w, published.version))).toBe(
        "CURRICULUM_VALIDATION_FAILED",
      );
    });
  });

  it("discards an unpublished edit, returning the editor to what learners read, and keeps it in the audit trail", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const published = await live(w);
      const edited = await save(
        w,
        text({ tenseUsage: "Throw this away." }),
        published.version,
      );

      const result = await discard(w, edited.version);

      expect(result).toMatchObject({ status: "published", hasDraft: false });
      expect(await learnerSees(w)).toEqual(text());
      const { items } = await getAuditEvents(tx, {
        resourceId: published.lessonId,
        action: "CONJUGATION_LESSON_DRAFT_DISCARDED",
        limit: 10,
      });
      expect(JSON.stringify(items[0]?.beforeData)).toContain(
        "Throw this away.",
      );
      // And there is then nothing left to discard.
      expect(await adminCode(discard(w, result.version))).toBe(
        "CURRICULUM_VALIDATION_FAILED",
      );
    });
  });
});

describe("withdrawing and restoring a lesson", () => {
  it("withdraws a lesson from learners, drops its draft, and restores it as pending — never straight back", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(w, text(), null);
      const published = await publish(w, created.version);
      const edited = await save(
        w,
        text({ tenseUsage: "Waiting." }),
        published.version,
      );

      const archived = await archive(w, edited.version);
      expect(archived).toMatchObject({ status: "archived", hasDraft: false });
      expect(await learnerSees(w)).toBeNull();

      const restored = await restore(w, archived.version);
      expect(restored).toMatchObject({ status: "pending", hasDraft: false });
      // Restoring is not publishing: learners still see nothing...
      expect(await learnerSees(w)).toBeNull();
      // ...and the unpublished edit did not come back with it.
      const editor = await getConjugationLessonEditor(tx, {
        languageId: w.languageId,
        lessonKey: "ar",
        tenseCode: TENSE,
      });
      expect(editor.content.tenseUsage).toBe(text().tenseUsage);

      await publish(w, restored.version);
      expect(await learnerSees(w)).toEqual(text());
    });
  });

  it("leaves a learner's completion standing through a withdrawal and a restore", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const learnerId = await createLearner(tx, w.languageId);
      const created = await save(w, text(), null);
      const published = await publish(w, created.version);
      await recordLessonCompletion(tx, {
        userId: learnerId,
        languageId: w.languageId,
        lessonId: created.lessonId,
      });

      const archived = await archive(w, published.version);
      await restore(w, archived.version);

      expect(
        await tx
          .select()
          .from(userConjugationLessonCompletions)
          .where(eq(userConjugationLessonCompletions.userId, learnerId)),
      ).toHaveLength(1);
    });
  });

  it("refuses to archive twice, to restore what is not archived, and to edit an archived lesson", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(w, text(), null);

      expect(await adminCode(restore(w, created.version))).toBe(
        "CURRICULUM_VALIDATION_FAILED",
      );
      const archived = await archive(w, created.version);
      expect(await adminCode(archive(w, archived.version))).toBe(
        "CURRICULUM_VALIDATION_FAILED",
      );
      expect(
        await adminCode(
          save(w, text({ tenseUsage: "Edit." }), archived.version),
        ),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
      expect(await adminCode(publish(w, archived.version))).toBe(
        "CURRICULUM_VALIDATION_FAILED",
      );
    });
  });

  it("records the reason a lesson was withdrawn", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(w, text(), null);

      await archive(w, created.version);

      const { items } = await getAuditEvents(tx, {
        resourceId: created.lessonId,
        action: "CONJUGATION_LESSON_ARCHIVED",
        limit: 10,
      });
      expect(items[0]?.reason).toBe("Rewriting it.");
    });
  });
});

describe("what the editor and the coverage list show", () => {
  const editorOf = (w: World, lessonKey = "ar") =>
    getConjugationLessonEditor(w.tx, {
      languageId: w.languageId,
      lessonKey,
      tenseCode: TENSE,
    });

  it("shows a lesson nobody has started as empty, with the endings the regular pattern gives", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      const editor = await editorOf(w);

      expect(editor).toMatchObject({
        key: "ar",
        kind: "shared",
        title: "Regular -AR verbs · Present indicative",
        record: null,
        content: EMPTY_CONJUGATION_LESSON_CONTENT,
        live: null,
        readiness: { ready: false, issues: [] },
      });
      expect(editor.reference).toMatchObject({ kind: "endings" });
    });
  });

  it("says what stands in the way of publishing, then that it is ready", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      await save(
        w,
        { ...EMPTY_CONJUGATION_LESSON_CONTENT, tenseUsage: "x" },
        null,
      );
      const incomplete = await editorOf(w);
      expect(incomplete.readiness.ready).toBe(false);
      expect(incomplete.readiness.issues.map((issue) => issue.code)).toEqual(
        expect.arrayContaining(["missing_explanation", "missing_example"]),
      );

      await save(w, text(), incomplete.record!.version);
      expect((await editorOf(w)).readiness).toEqual({
        ready: true,
        issues: [],
      });
    });
  });

  it("shows an irregular verb's own saved forms as the reference to write against", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const tener = await irregularVerb(w);

      const editor = await editorOf(w, tener.learningItemId);

      expect(editor).toMatchObject({
        kind: "irregular",
        title: "tener (irregular) · Present indicative",
        verb: { term: "tener" },
      });
      expect(editor.reference).toMatchObject({ kind: "forms" });
      expect(
        editor.reference?.kind === "forms"
          ? editor.reference.forms.map((row) => row.form)
          : [],
      ).toEqual(["tengo", "tenemos", "tienes", "tienen", "tiene", "tienen"]);
    });
  });

  it("lists every regular ending, whether or not anyone started its lesson, with where each stands", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const coverage = () =>
        getConjugationLessonCoverage(tx, {
          languageId: w.languageId,
          tenseCode: TENSE,
        }).then((page) => page.rows.map((row) => [row.key, row.coverage]));
      expect(await coverage()).toEqual([
        ["ar", "missing"],
        ["er", "missing"],
        ["ir", "missing"],
      ]);

      const ar = await save(w, text(), null, { lessonKey: "ar" });
      const er = await save(w, text(), null, { lessonKey: "er" });
      const ir = await save(w, text(), null, { lessonKey: "ir" });
      const arLive = await publish(w, ar.version, "ar");
      await save(w, text({ tenseUsage: "Waiting." }), arLive.version, {
        lessonKey: "ar",
      });
      const erLive = await publish(w, er.version, "er");
      await archive(w, erLive.version, "er");
      expect(ir.status).toBe("pending");

      expect(await coverage()).toEqual([
        ["ar", "changes_pending"],
        ["er", "archived"],
        ["ir", "pending"],
      ]);
    });
  });

  it("refuses a tense the language does not offer", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);

      expect(
        await adminCode(
          getConjugationLessonCoverage(tx, {
            languageId: w.languageId,
            tenseCode: "future",
          }),
        ),
      ).toBe("CURRICULUM_VALIDATION_FAILED");
    });
  });
});
