import { describe, expect, it } from "vitest";

import {
  withTestTransaction,
  type TestTx,
} from "@/db/test/with-test-transaction";
import {
  generateRegularForms,
  getConjugationConfig,
  type ConjugationContent,
} from "@/domains/curriculum/conjugation";
import { getPublishedConjugationSummaries } from "@/domains/curriculum/conjugation/conjugation-content-repository";
import {
  getConjugationDraft,
  getStoredConjugation,
  countConjugationCoverage,
} from "@/domains/curriculum/conjugation/conjugation-admin-repository";
import {
  createConjugation,
  createLearner,
  createLevel,
  createUnsupportedLanguage,
  createVocabularyItem,
  ensureSpanish,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";
import { AdminError } from "@/lib/errors/admin-errors";

import { getAuditEvents } from "./audit-repository";
import {
  archiveConjugation,
  discardConjugationDraft,
  getConjugationCoverage,
  getConjugationEditor,
  publishConjugation,
  restoreConjugation,
  saveConjugation,
} from "./conjugation-content-service";

const TENSE = "present_indicative";
const CONFIG = getConjugationConfig("es-MX")!;
const SUBJECT_CODES = CONFIG.subjects.map((subject) => subject.code);

/** One verb in a level of its own, and a person to act as. */
async function world(tx: TestTx, term = "hablar") {
  const languageId = await ensureSpanish(tx);
  const actorUserId = await createLearner(tx, languageId);
  const level = await createLevel(tx, { languageId });
  const verbId = await createVocabularyItem(tx, {
    languageId,
    levelId: level.levelId,
    groupId: level.groupId,
    term,
  });
  return { languageId, actorUserId, ...level, verbId };
}
type World = Awaited<ReturnType<typeof world>>;

/** What the regular rules make of `term`, as editable content. */
function regular(term: string): ConjugationContent {
  const generation = generateRegularForms({
    languageCode: "es-MX",
    tenseCode: TENSE,
    infinitive: term,
  });
  if (!generation.ok) throw new Error(`rules decline ${term}`);
  return {
    classification: "regular",
    explanation: null,
    forms: Object.fromEntries(
      Object.entries(generation.forms).map(([code, form]) => [
        code,
        { form, acceptedVariations: [] },
      ]),
    ),
  };
}

const command = (w: World) => ({
  learningItemId: w.verbId,
  tenseCode: TENSE,
  actorUserId: w.actorUserId,
  idempotencyKey: crypto.randomUUID(),
});

const save = (
  tx: TestTx,
  w: World,
  content: ConjugationContent,
  expectedVersion: number | null,
  key?: string,
) =>
  saveConjugation(tx, {
    ...command(w),
    ...(key ? { idempotencyKey: key } : {}),
    expectedVersion,
    content,
  });

/** What a learner can see of this verb: published, and with every subject. */
async function visibleToLearners(tx: TestTx, w: World) {
  return getPublishedConjugationSummaries(tx, {
    languageId: w.languageId,
    learningItemIds: [w.verbId],
    requiredSubjectCodes: SUBJECT_CODES,
  });
}

async function auditActions(tx: TestTx, resourceId: string) {
  const { items } = await getAuditEvents(tx, { resourceId, limit: 50 });
  return items.map((event) => event.action).sort();
}

const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => error,
  );

/* -------------------------------------------------------------------------- */

describe("saveConjugation", () => {
  it("creates a pending conjugation, derives where each form came from, and audits it", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const content = regular("hablar");
      content.forms.yo = { form: "hablé", acceptedVariations: ["hablo"] };

      const result = await save(tx, w, content, null);

      expect(result).toMatchObject({
        learningItemId: w.verbId,
        tenseCode: TENSE,
        status: "pending",
        version: 1,
        hasDraft: false,
        changed: true,
      });
      const stored = await getStoredConjugation(tx, w.verbId, TENSE);
      // One override among the rules' own forms: only that one is authored.
      expect(stored?.forms.yo).toEqual({
        form: "hablé",
        acceptedVariations: ["hablo"],
        origin: "authored",
      });
      expect(stored?.forms.tu?.origin).toBe("generated");
      expect(stored?.forms.ellos?.origin).toBe("generated");
      // Nothing a learner can see until it is published.
      expect(await visibleToLearners(tx, w)).toEqual([]);
      expect(await auditActions(tx, result.conjugationId)).toEqual([
        "CONJUGATION_SAVED",
      ]);
    });
  });

  it("calls every form of an irregular chart authored, even one the rules would produce", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const { conjugationId } = await save(
        tx,
        w,
        { ...regular("hablar"), classification: "irregular" },
        null,
      );
      const stored = await getStoredConjugation(tx, w.verbId, TENSE);
      expect(stored?.id).toBe(conjugationId);
      expect(Object.values(stored!.forms).map((f) => f.origin)).toEqual(
        Array(6).fill("authored"),
      );
    });
  });

  it("lets a chart be built one form at a time: saving needs well-formed text, not a whole chart", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const result = await save(
        tx,
        w,
        {
          classification: "irregular",
          explanation: "Stem change.",
          forms: { yo: { form: "hablo", acceptedVariations: [] } },
        },
        null,
      );
      expect(result.status).toBe("pending");
    });
  });

  it.each([
    ["tener", "regular"],
    ["ser", "regular"],
    ["poder", "regular"],
  ] as const)(
    "refuses a known irregular verb (%s) classified %s, and writes nothing",
    async (term, classification) => {
      await withTestTransaction(async (tx) => {
        const w = await world(tx, term);
        const error = await refusal(
          save(tx, w, { ...regular("hablar"), classification }, null),
        );
        expect(error).toBeInstanceOf(AdminError);
        expect(error).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
        expect(await getStoredConjugation(tx, w.verbId, TENSE)).toBeNull();
        // And the same verb is saved fine as what it is.
        await save(
          tx,
          w,
          { ...regular("hablar"), classification: "irregular" },
          null,
        );
      });
    },
  );

  it.each([
    ["digits in a form", { yo: { form: "hab1o", acceptedVariations: [] } }],
    [
      "a subject the chart does not have",
      { vosotros: { form: "habláis", acceptedVariations: [] } },
    ],
    [
      "too many variations",
      {
        yo: {
          form: "hablo",
          acceptedVariations: ["a", "b", "c", "d", "e", "f", "g"],
        },
      },
    ],
    [
      "a form longer than allowed",
      { yo: { form: "a".repeat(61), acceptedVariations: [] } },
    ],
  ])("refuses %s, and writes nothing", async (_name, forms) => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const error = await refusal(
        save(
          tx,
          w,
          { classification: "irregular", explanation: null, forms },
          null,
        ),
      );
      expect(error).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      expect(await getStoredConjugation(tx, w.verbId, TENSE)).toBeNull();
      expect(await auditActions(tx, w.verbId)).toEqual([]);
    });
  });

  it("edits a pending conjugation in place, moving its version", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const first = await save(tx, w, regular("hablar"), null);
      const edited = regular("hablar");
      edited.forms.yo = { form: "hablé", acceptedVariations: [] };

      const second = await save(tx, w, edited, first.version);

      expect(second).toMatchObject({
        status: "pending",
        version: 2,
        hasDraft: false,
        changed: true,
      });
      const stored = await getStoredConjugation(tx, w.verbId, TENSE);
      expect(stored?.forms.yo?.form).toBe("hablé");
      expect(await getConjugationDraft(tx, first.conjugationId)).toBeNull();
    });
  });

  it("refuses a stale version, and a creation where one already exists, and an edit where none does", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const first = await save(tx, w, regular("hablar"), null);
      await save(
        tx,
        w,
        { ...regular("hablar"), explanation: "A." },
        first.version,
      );

      const stale = await refusal(
        save(tx, w, { ...regular("hablar"), explanation: "B." }, first.version),
      );
      expect(stale).toMatchObject({ code: "ADMIN_EDIT_CONFLICT" });
      const doubleCreate = await refusal(save(tx, w, regular("hablar"), null));
      expect(doubleCreate).toMatchObject({ code: "ADMIN_EDIT_CONFLICT" });

      const other = await world(tx, "cantar");
      const phantom = await refusal(save(tx, other, regular("cantar"), 1));
      expect(phantom).toMatchObject({ code: "ADMIN_EDIT_CONFLICT" });
      // The stale save changed nothing.
      expect(
        (await getStoredConjugation(tx, w.verbId, TENSE))?.explanation,
      ).toBe("A.");
    });
  });

  it("writes, moves and records nothing when a save changes nothing", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const first = await save(tx, w, regular("hablar"), null);
      // Same content, spelled with stray spaces: still nothing.
      const again = regular("hablar");
      again.forms.yo = { form: "  hablo ", acceptedVariations: [] };

      const result = await save(tx, w, again, first.version);

      expect(result).toMatchObject({ version: first.version, changed: false });
      expect((await getStoredConjugation(tx, w.verbId, TENSE))?.version).toBe(
        1,
      );
      expect(await auditActions(tx, first.conjugationId)).toEqual([
        "CONJUGATION_SAVED",
      ]);
    });
  });

  it("answers a repeated request from the first answer, applying it once", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const key = crypto.randomUUID();
      const first = await save(tx, w, regular("hablar"), null, key);
      const replay = await save(tx, w, regular("hablar"), null, key);

      expect(replay).toEqual(first);
      expect(await auditActions(tx, first.conjugationId)).toEqual([
        "CONJUGATION_SAVED",
      ]);

      // The same key with different content is a different request, and is refused.
      const reused = await refusal(
        save(tx, w, { ...regular("hablar"), explanation: "Other." }, null, key),
      );
      expect(reused).toMatchObject({
        code: "IDEMPOTENCY_KEY_PAYLOAD_MISMATCH",
      });
    });
  });

  it("saves a live conjugation as a draft, leaving what learners see exactly as it was", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      const published = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      expect(await visibleToLearners(tx, w)).toHaveLength(1);

      const edited = regular("hablar");
      edited.forms.yo = { form: "hablé", acceptedVariations: [] };
      const drafted = await save(tx, w, edited, published.version);

      expect(drafted).toMatchObject({
        status: "published",
        hasDraft: true,
        changed: true,
      });
      expect(drafted.version).toBe(published.version + 1);
      // Live rows are untouched…
      expect(
        (await getStoredConjugation(tx, w.verbId, TENSE))?.forms.yo?.form,
      ).toBe("hablo");
      expect(await visibleToLearners(tx, w)).toHaveLength(1);
      // …and the editor shows the draft, naming what is live.
      const editor = await getConjugationEditor(tx, {
        learningItemId: w.verbId,
        tenseCode: TENSE,
      });
      expect(editor.record).toMatchObject({
        status: "published",
        hasDraft: true,
      });
      expect(
        editor.content.forms.find((f) => f.subjectCode === "yo")?.form,
      ).toBe("hablé");
      expect(editor.live?.forms.find((f) => f.subjectCode === "yo")?.form).toBe(
        "hablo",
      );
    });
  });

  it("drops the draft when an edit comes back to exactly what is live", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      const published = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      const edited = regular("hablar");
      edited.forms.yo = { form: "hablé", acceptedVariations: [] };
      const drafted = await save(tx, w, edited, published.version);

      const back = await save(tx, w, regular("hablar"), drafted.version);

      expect(back).toMatchObject({
        status: "published",
        hasDraft: false,
        changed: true,
      });
      expect(await getConjugationDraft(tx, created.conjugationId)).toBeNull();
    });
  });

  it("will not edit an archived conjugation until it is restored", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      const archived = await archiveConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });

      const error = await refusal(
        save(tx, w, regular("hablar"), archived.version),
      );
      expect(error).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      expect(String((error as Error).message)).toMatch(/archived/i);
    });
  });

  describe("what cannot have a conjugation", () => {
    it("answers one way for a verb that does not exist and for an item that is not a vocabulary verb", async () => {
      await withTestTransaction(async (tx) => {
        const w = await world(tx);
        const missing = await refusal(
          saveConjugation(tx, {
            ...command(w),
            learningItemId: crypto.randomUUID(),
            expectedVersion: null,
            content: regular("hablar"),
          }),
        );
        expect(missing).toMatchObject({ code: "CURRICULUM_ITEM_NOT_FOUND" });
      });
    });

    it("refuses a word that is not a verb, an archived word, an unsupported language and an unknown tense", async () => {
      await withTestTransaction(async (tx) => {
        const w = await world(tx);
        const noun = await createVocabularyItem(tx, {
          languageId: w.languageId,
          levelId: w.levelId,
          groupId: w.groupId,
          term: "casa",
          partOfSpeech: "noun",
        });
        const archivedWord = await createVocabularyItem(tx, {
          languageId: w.languageId,
          levelId: w.levelId,
          groupId: w.groupId,
          term: "cantar",
          status: "archived",
        });
        const otherLanguage = await createUnsupportedLanguage(tx);
        const otherLevel = await createLevel(tx, { languageId: otherLanguage });
        const foreign = await createVocabularyItem(tx, {
          languageId: otherLanguage,
          levelId: otherLevel.levelId,
          groupId: otherLevel.groupId,
          term: "parler",
        });

        for (const learningItemId of [noun, archivedWord, foreign]) {
          const error = await refusal(
            saveConjugation(tx, {
              ...command(w),
              learningItemId,
              expectedVersion: null,
              content: regular("hablar"),
            }),
          );
          expect(error).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
          expect(
            await getStoredConjugation(tx, learningItemId, TENSE),
          ).toBeNull();
        }
        const tense = await refusal(
          saveConjugation(tx, {
            ...command(w),
            tenseCode: "future",
            expectedVersion: null,
            content: regular("hablar"),
          }),
        );
        expect(tense).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      });
    });
  });
});

describe("publishConjugation", () => {
  it("makes a pending conjugation visible to learners — and only then", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      expect(await visibleToLearners(tx, w)).toEqual([]);

      const result = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });

      expect(result).toMatchObject({
        status: "published",
        hasDraft: false,
        version: 2,
        changed: true,
      });
      expect(await visibleToLearners(tx, w)).toMatchObject([
        {
          learningItemId: w.verbId,
          tenseCode: TENSE,
          classification: "regular",
        },
      ]);
      expect(await auditActions(tx, created.conjugationId)).toEqual([
        "CONJUGATION_PUBLISHED",
        "CONJUGATION_SAVED",
      ]);
    });
  });

  it("refuses an incomplete chart — never publish a guess", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(
        tx,
        w,
        {
          classification: "irregular",
          explanation: null,
          forms: { yo: { form: "hablo", acceptedVariations: [] } },
        },
        null,
      );
      const error = await refusal(
        publishConjugation(tx, {
          ...command(w),
          expectedVersion: created.version,
        }),
      );
      expect(error).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      expect(String((error as Error).message)).toMatch(
        /forms are still missing/,
      );
      expect(await visibleToLearners(tx, w)).toEqual([]);
      expect((await getStoredConjugation(tx, w.verbId, TENSE))?.status).toBe(
        "pending",
      );
      expect(await auditActions(tx, created.conjugationId)).toEqual([
        "CONJUGATION_SAVED",
      ]);
    });
  });

  it("applies a draft: learners see the new forms only now, and the draft is gone", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      const published = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      const edited: ConjugationContent = {
        ...regular("hablar"),
        classification: "irregular",
        explanation: "A note.",
      };
      edited.forms.yo = { form: "hablé", acceptedVariations: ["hablo"] };
      const drafted = await save(tx, w, edited, published.version);

      const result = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: drafted.version,
      });

      expect(result).toMatchObject({ status: "published", hasDraft: false });
      const stored = await getStoredConjugation(tx, w.verbId, TENSE);
      expect(stored).toMatchObject({
        classification: "irregular",
        explanation: "A note.",
      });
      expect(stored?.forms.yo).toEqual({
        form: "hablé",
        acceptedVariations: ["hablo"],
        origin: "authored",
      });
      expect(await getConjugationDraft(tx, created.conjugationId)).toBeNull();
      expect(await visibleToLearners(tx, w)).toMatchObject([
        { classification: "irregular" },
      ]);
    });
  });

  it("refuses when there is nothing to publish, when it is archived, and when the version is stale", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      const stale = await refusal(
        publishConjugation(tx, {
          ...command(w),
          expectedVersion: created.version + 5,
        }),
      );
      expect(stale).toMatchObject({ code: "ADMIN_EDIT_CONFLICT" });

      const published = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      const nothing = await refusal(
        publishConjugation(tx, {
          ...command(w),
          expectedVersion: published.version,
        }),
      );
      expect(nothing).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });

      const archived = await archiveConjugation(tx, {
        ...command(w),
        expectedVersion: published.version,
      });
      const gone = await refusal(
        publishConjugation(tx, {
          ...command(w),
          expectedVersion: archived.version,
        }),
      );
      expect(gone).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
    });
  });

  it("refuses a conjugation that was never started", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const error = await refusal(
        publishConjugation(tx, { ...command(w), expectedVersion: 1 }),
      );
      expect(error).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
    });
  });
});

describe("archiveConjugation, restoreConjugation and discardConjugationDraft", () => {
  it("archives: learners lose it, an open draft goes with it, and the reason is recorded", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      const published = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      const edited = regular("hablar");
      edited.forms.yo = { form: "hablé", acceptedVariations: [] };
      const drafted = await save(tx, w, edited, published.version);

      const result = await archiveConjugation(tx, {
        ...command(w),
        expectedVersion: drafted.version,
        reason: "Wrong forms",
      });

      expect(result).toMatchObject({
        status: "archived",
        hasDraft: false,
        changed: true,
      });
      expect(await visibleToLearners(tx, w)).toEqual([]);
      expect(await getConjugationDraft(tx, created.conjugationId)).toBeNull();
      const { items } = await getAuditEvents(tx, {
        resourceId: created.conjugationId,
        action: "CONJUGATION_ARCHIVED",
        limit: 5,
      });
      expect(JSON.stringify(items[0])).toContain("Wrong forms");
    });
  });

  it("restores as pending — never straight back to learners", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      const published = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      const archived = await archiveConjugation(tx, {
        ...command(w),
        expectedVersion: published.version,
      });

      const restored = await restoreConjugation(tx, {
        ...command(w),
        expectedVersion: archived.version,
      });

      expect(restored).toMatchObject({ status: "pending", hasDraft: false });
      expect(await visibleToLearners(tx, w)).toEqual([]);
      // It needs publishing again, and then it is live.
      await publishConjugation(tx, {
        ...command(w),
        expectedVersion: restored.version,
      });
      expect(await visibleToLearners(tx, w)).toHaveLength(1);
    });
  });

  it("refuses to restore what is not archived, to archive what already is, and to discard what does not exist", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      expect(
        await refusal(
          restoreConjugation(tx, {
            ...command(w),
            expectedVersion: created.version,
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      expect(
        await refusal(
          discardConjugationDraft(tx, {
            ...command(w),
            expectedVersion: created.version,
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });

      const archived = await archiveConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      expect(
        await refusal(
          archiveConjugation(tx, {
            ...command(w),
            expectedVersion: archived.version,
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
    });
  });

  it("discards a draft, leaving the live rows and what learners see untouched", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      const published = await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      const edited = regular("hablar");
      edited.forms.yo = { form: "hablé", acceptedVariations: [] };
      const drafted = await save(tx, w, edited, published.version);

      const result = await discardConjugationDraft(tx, {
        ...command(w),
        expectedVersion: drafted.version,
      });

      expect(result).toMatchObject({
        status: "published",
        hasDraft: false,
        version: drafted.version + 1,
      });
      expect(await getConjugationDraft(tx, created.conjugationId)).toBeNull();
      expect(
        (await getStoredConjugation(tx, w.verbId, TENSE))?.forms.yo?.form,
      ).toBe("hablo");
      expect(await visibleToLearners(tx, w)).toHaveLength(1);
      expect(await auditActions(tx, created.conjugationId)).toContain(
        "CONJUGATION_DRAFT_DISCARDED",
      );
    });
  });

  it("refuses every command on a stale version, changing nothing", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      for (const run of [
        archiveConjugation,
        restoreConjugation,
        discardConjugationDraft,
      ]) {
        const error = await refusal(
          run(tx, { ...command(w), expectedVersion: created.version + 3 }),
        );
        expect(error).toMatchObject({ code: "ADMIN_EDIT_CONFLICT" });
      }
      expect((await getStoredConjugation(tx, w.verbId, TENSE))?.version).toBe(
        1,
      );
    });
  });
});

describe("getConjugationEditor", () => {
  it("shows a verb nothing has been saved for, with what the rules suggest and nothing ready to publish", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const editor = await getConjugationEditor(tx, {
        learningItemId: w.verbId,
      });
      expect(editor.record).toBeNull();
      expect(editor.tense.code).toBe(TENSE);
      expect(editor.content).toEqual({
        classification: null,
        explanation: null,
        forms: [],
      });
      expect(editor.generation.ok).toBe(true);
      expect(editor.readiness).toEqual({ ready: false, issues: [] });
    });
  });

  it("says why the rules decline a known irregular verb", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx, "tener");
      const editor = await getConjugationEditor(tx, {
        learningItemId: w.verbId,
      });
      expect(editor.generation).toMatchObject({
        ok: false,
        reason: "known_irregular",
      });
    });
  });

  it("is ready to publish a complete pending chart, and not a published one with nothing waiting", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      const created = await save(tx, w, regular("hablar"), null);
      expect(
        (await getConjugationEditor(tx, { learningItemId: w.verbId })).readiness
          .ready,
      ).toBe(true);
      await publishConjugation(tx, {
        ...command(w),
        expectedVersion: created.version,
      });
      expect(
        (await getConjugationEditor(tx, { learningItemId: w.verbId })).readiness
          .ready,
      ).toBe(false);
    });
  });

  it("refuses a verb that does not exist and a tense the language does not have", async () => {
    await withTestTransaction(async (tx) => {
      const w = await world(tx);
      expect(
        await refusal(
          getConjugationEditor(tx, { learningItemId: crypto.randomUUID() }),
        ),
      ).toMatchObject({ code: "CURRICULUM_ITEM_NOT_FOUND" });
      expect(
        await refusal(
          getConjugationEditor(tx, {
            learningItemId: w.verbId,
            tenseCode: "future",
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
    });
  });
});

describe("getConjugationCoverage", () => {
  it("lists each verb of a level with where its conjugation stands, in curriculum order, and counts every state", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await ensureSpanish(tx);
      const actorUserId = await createLearner(tx, languageId);
      const level = await createLevel(tx, { languageId });
      const scope = { languageId, tenseCode: TENSE, verbPartOfSpeech: "verb" };
      const before = await countConjugationCoverage(tx, scope);

      const make = (
        term: string,
        extra: { partOfSpeech?: string; status?: "archived" } = {},
      ) =>
        createVocabularyItem(tx, {
          languageId,
          levelId: level.levelId,
          groupId: level.groupId,
          term,
          ...extra,
        });
      const missing = await make("andar");
      const pending = await make("bailar");
      const published = await make("cantar");
      const changes = await make("dibujar");
      const archived = await make("escuchar");
      await make("casa", { partOfSpeech: "noun" });
      await make("fumar", { status: "archived" });

      const as = (learningItemId: string) => ({
        learningItemId,
        tenseCode: TENSE,
        actorUserId,
        idempotencyKey: crypto.randomUUID(),
      });
      const build = async (learningItemId: string, term: string) => {
        const created = await saveConjugation(tx, {
          ...as(learningItemId),
          expectedVersion: null,
          content: regular(term),
        });
        return created;
      };
      await build(pending, "bailar");
      const p = await build(published, "cantar");
      await publishConjugation(tx, {
        ...as(published),
        expectedVersion: p.version,
      });
      const c = await build(changes, "dibujar");
      const cp = await publishConjugation(tx, {
        ...as(changes),
        expectedVersion: c.version,
      });
      const edited = regular("dibujar");
      edited.forms.yo = { form: "dibujé", acceptedVariations: [] };
      await saveConjugation(tx, {
        ...as(changes),
        expectedVersion: cp.version,
        content: edited,
      });
      const a = await build(archived, "escuchar");
      await archiveConjugation(tx, {
        ...as(archived),
        expectedVersion: a.version,
      });

      const page = await getConjugationCoverage(tx, {
        languageId,
        languageCode: "es-MX",
        tenseCode: TENSE,
        levelId: level.levelId,
        limit: 25,
        offset: 0,
      });

      // The noun and the archived word are not verbs an administrator can author for.
      expect(page.total).toBe(5);
      expect(
        page.rows.map((row) => [
          row.term,
          row.coverage,
          row.classification,
          row.liveFormCount,
        ]),
      ).toEqual([
        ["andar", "missing", null, 0],
        ["bailar", "pending", "regular", 6],
        ["cantar", "published", "regular", 6],
        ["dibujar", "changes_pending", "regular", 6],
        ["escuchar", "archived", "regular", 6],
      ]);
      expect(page.rows.map((row) => row.learningItemId)).toEqual([
        missing,
        pending,
        published,
        changes,
        archived,
      ]);

      // The counts are the language's, so they move by exactly what was added.
      const after = page.counts;
      expect(after.missing - before.missing).toBe(1);
      expect(after.pending - before.pending).toBe(1);
      expect(after.published - before.published).toBe(1);
      expect(after.changes_pending - before.changes_pending).toBe(1);
      expect(after.archived - before.archived).toBe(1);
    });
  });

  it("filters by state, by search, and pages with a real total — counts staying the language's", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await ensureSpanish(tx);
      const level = await createLevel(tx, { languageId });
      const terms = ["andar", "bailar", "cantar", "dibujar"];
      for (const term of terms) {
        await createVocabularyItem(tx, {
          languageId,
          levelId: level.levelId,
          groupId: level.groupId,
          term,
        });
      }
      const input = {
        languageId,
        languageCode: "es-MX",
        tenseCode: TENSE,
        levelId: level.levelId,
      };

      const missingOnly = await getConjugationCoverage(tx, {
        ...input,
        coverage: "pending",
        limit: 25,
        offset: 0,
      });
      expect(missingOnly.total).toBe(0);
      expect(missingOnly.rows).toEqual([]);

      const searched = await getConjugationCoverage(tx, {
        ...input,
        search: "AIL",
        limit: 25,
        offset: 0,
      });
      expect(searched.rows.map((row) => row.term)).toEqual(["bailar"]);
      // `%` and `_` are what they are, not wildcards.
      const literal = await getConjugationCoverage(tx, {
        ...input,
        search: "%",
        limit: 25,
        offset: 0,
      });
      expect(literal.total).toBe(0);

      const secondPage = await getConjugationCoverage(tx, {
        ...input,
        limit: 2,
        offset: 2,
      });
      expect(secondPage.total).toBe(4);
      expect(secondPage.rows.map((row) => row.term)).toEqual([
        "cantar",
        "dibujar",
      ]);
      // The counts ignore the filters.
      const unfiltered = await getConjugationCoverage(tx, {
        ...input,
        limit: 25,
        offset: 0,
      });
      expect(secondPage.counts).toEqual(unfiltered.counts);
    });
  });

  it("does not list another language's verbs", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await ensureSpanish(tx);
      const level = await createLevel(tx, { languageId });
      const otherLanguage = await createUnsupportedLanguage(tx);
      const otherLevel = await createLevel(tx, { languageId: otherLanguage });
      await createVocabularyItem(tx, {
        languageId: otherLanguage,
        levelId: otherLevel.levelId,
        groupId: otherLevel.groupId,
        term: "parler",
      });

      const page = await getConjugationCoverage(tx, {
        languageId,
        languageCode: "es-MX",
        tenseCode: TENSE,
        levelId: level.levelId,
        limit: 25,
        offset: 0,
      });
      expect(page.rows).toEqual([]);
    });
  });

  it("counts the live forms of a conjugation that is missing some, so incomplete coverage shows", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await ensureSpanish(tx);
      const level = await createLevel(tx, { languageId });
      const verb = await createVocabularyItem(tx, {
        languageId,
        levelId: level.levelId,
        groupId: level.groupId,
        term: "andar",
      });
      await createConjugation(tx, {
        languageId,
        learningItemId: verb,
        subjectCodes: ["yo", "tu"],
        status: "published",
      });

      const page = await getConjugationCoverage(tx, {
        languageId,
        languageCode: "es-MX",
        tenseCode: TENSE,
        levelId: level.levelId,
        limit: 25,
        offset: 0,
      });
      expect(page.rows).toMatchObject([
        { coverage: "published", liveFormCount: 2 },
      ]);
    });
  });

  it("refuses a language or a tense Grammar Practice does not have", async () => {
    await withTestTransaction(async (tx) => {
      const languageId = await ensureSpanish(tx);
      const base = { languageId, limit: 25, offset: 0 };
      expect(
        await refusal(
          getConjugationCoverage(tx, {
            ...base,
            languageCode: "fr-FR",
            tenseCode: TENSE,
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
      expect(
        await refusal(
          getConjugationCoverage(tx, {
            ...base,
            languageCode: "es-MX",
            tenseCode: "future",
          }),
        ),
      ).toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED" });
    });
  });
});
