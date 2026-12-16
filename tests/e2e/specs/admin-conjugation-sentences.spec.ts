import { expect, test, type Locator, type Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";

import { conjugationSentences } from "@/db/schema";
import { getConjugationConfig } from "@/domains/curriculum/conjugation";
import {
  HABLAR_FORMS,
  createConjugation,
  createLearnedVerb,
  createLevel,
  createSentence,
  deleteLevelFixture,
  setConjugationProgress,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";

import { setE2EAdminRole } from "../support/e2e-admin";
import { withE2EDb } from "../support/e2e-db";
import {
  ensureLearnerOnboarded,
  getFixtureIds,
  getLearnerId,
  resetLearnerItemProgress,
} from "../support/e2e-state";
import {
  expectScheme,
  noSidewaysScroll,
  shot,
  textBelowAA,
} from "../support/page-checks";

/**
 * Spec 28 Unit 6 — authoring the practice sentences Stage 2 and 3 are built
 * from, against the real signed-in app and the isolated E2E database.
 *
 * What these tests are for: an Admin writes the one missing sentence for a verb
 * (a sentence without exactly one blank is refused and saves nothing), publishes
 * it, and the learner's verb that was waiting for content ("Content not
 * available yet") opens at the very moment the last subject is covered — not when
 * the sentence was merely saved. A Writer can write and delete their own pending
 * sentence but is offered no publishing, and cannot change a published one. The
 * screen reads clearly in both themes and fits a phone.
 *
 * The level, the verbs, five published sentences and the learner's progress are
 * inserted directly, in a level of their own that is removed afterwards. The
 * Admin's *database* role is flipped for the Writer test and restored after every
 * test.
 */

const ADMIN_AUTH = "playwright/.auth/admin.json";
const LEARNER_AUTH = "playwright/.auth/learner.json";
const LIST = "/admin/conjugations";
const SETUP = "/practice/conjugation";
const TENSE = "present_indicative";
const TENSE_LABEL = "Present indicative";
const SLOW = { timeout: 60_000 };
const HOUR = 60 * 60 * 1000;
const BLANK_TEXT = "Yo ___ en la biblioteca.";
const BLANK_MISSING = "Mark where the verb goes with three underscores: ___.";
const SUBJECTS = getConjugationConfig("es-MX")!.subjects;
/** Seven verbs: what opens Grammar Practice for the learner. */
const VERBS = [
  "hablar",
  "comer",
  "vivir",
  "caminar",
  "beber",
  "correr",
  "escribir",
] as const;

test.use({ storageState: ADMIN_AUTH });
test.describe.configure({ mode: "serial", timeout: 180_000 });

type Seed = { levelId: string; ids: Record<string, string> };
let seed: Seed | null = null;

function seeded(): Seed {
  if (!seed) throw new Error("The seeded level is not ready.");
  return seed;
}

test.beforeAll(async () => {
  await ensureLearnerOnboarded();
  await resetLearnerItemProgress();
  const learnerId = await getLearnerId();
  const { languageId } = await getFixtureIds();
  seed = await withE2EDb(async (db) => {
    const level = await createLevel(db, {
      languageId,
      unlockedFor: [learnerId],
    });
    const ids: Record<string, string> = {};
    for (const term of VERBS) {
      ids[term] = await createLearnedVerb(db, {
        userId: learnerId,
        languageId,
        levelId: level.levelId,
        groupId: level.groupId,
        term,
        stage: "familiar_1",
      });
    }
    // `hablar` is due at Stage 2 (simple sentences) and has a published
    // sentence for every subject but `yo`, so it waits for exactly one.
    const hablar = ids.hablar!;
    await createConjugation(db, {
      languageId,
      learningItemId: hablar,
      classification: "regular",
      forms: HABLAR_FORMS,
    });
    await setConjugationProgress(db, {
      userId: learnerId,
      languageId,
      learningItemId: hablar,
      stage: "stage_2",
      nextReviewAt: new Date(Date.now() - HOUR),
    });
    for (const subject of SUBJECTS.filter((entry) => entry.code !== "yo")) {
      await createSentence(db, {
        languageId,
        learningItemId: hablar,
        subjectCode: subject.code,
        kind: "simple",
        answer: HABLAR_FORMS[subject.code as keyof typeof HABLAR_FORMS],
      });
    }
    return { levelId: level.levelId, ids };
  });
});

test.afterEach(async () => {
  await setE2EAdminRole("admin");
});

test.afterAll(async () => {
  await setE2EAdminRole("admin");
  if (!seed) return;
  const { levelId } = seed;
  seed = null;
  // Takes the sentences and the progress with it.
  await withE2EDb((db) => deleteLevelFixture(db, levelId));
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const heading = (page: Page, term: string) =>
  page.getByRole("heading", {
    level: 1,
    name: `${term} — practice sentences — ${TENSE_LABEL}`,
  });
const section = (page: Page, title: string) =>
  page.getByRole("region", { name: title });
const SIMPLE = "Simple sentences · Stage 2";
const COMPLEX = "Complex sentences · Stage 3";
const addForYo = (page: Page) =>
  page.getByRole("button", { name: "Add a simple sentence for yo" });
const form = (page: Page) =>
  page.getByRole("form", { name: "New sentence for yo" });

async function openEditor(page: Page, term: string): Promise<void> {
  await page.goto(`${LIST}/${seeded().ids[term]}/sentences?tense=${TENSE}`);
  await expect(heading(page, term)).toBeVisible(SLOW);
}

/** What the learner's Grammar conjugations page says about one verb (a fresh load, so nothing is stale). */
async function learnerState(learnerPage: Page, term: string): Promise<Locator> {
  await learnerPage.goto(SETUP);
  const row = learnerPage
    .locator('ul[aria-label="Your verbs"] > li')
    .filter({ hasText: term });
  await expect(row).toBeVisible(SLOW);
  return row;
}

async function readSentences(learningItemId: string) {
  return withE2EDb((db) =>
    db
      .select()
      .from(conjugationSentences)
      .where(
        and(
          eq(conjugationSentences.learningItemId, learningItemId),
          eq(conjugationSentences.subjectCode, "yo"),
        ),
      ),
  );
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

test.describe("Grammar practice sentences", () => {
  test("an Admin writes the missing sentence, publishes it, and the learner's waiting verb opens", async ({
    page,
    browser,
  }) => {
    const { ids } = seeded();
    const learner = await browser.newContext({ storageState: LEARNER_AUTH });
    const learnerPage = await learner.newPage();

    try {
      // Waiting for one sentence, the verb says so in words — and is not "Locked".
      const waiting = await learnerState(learnerPage, "hablar");
      await expect(waiting.locator('[data-state="waiting"]')).toHaveText(
        "Content not available yet",
      );
      await expect(waiting).not.toContainText("Locked");

      // The editor says what is missing, by kind.
      await openEditor(page, "hablar");
      const simple = section(page, SIMPLE);
      await expect(simple.locator("[data-complete]")).toHaveAttribute(
        "data-complete",
        "false",
      );
      await expect(simple).toContainText(
        "Not ready: still needs a published sentence for yo.",
      );
      await expect(section(page, COMPLEX)).toContainText(
        "Not ready: still needs a published sentence for yo, nosotros / nosotras, tú, ustedes, él / ella / usted, ellos / ellas.",
      );
      await shot(page, "admin-sentences-missing");

      // A sentence without exactly one blank is refused, and saves nothing.
      await addForYo(page).click();
      await form(page)
        .getByLabel(/^Sentence, with/)
        .fill("Yo hablo en la biblioteca.");
      await form(page)
        .getByLabel("Translation", { exact: true })
        .fill("I speak in the library.");
      await form(page)
        .getByLabel(/^Answer/)
        .fill("hablo");
      // The form starts at the verb's own level; the throwaway level's number
      // is far past the field's real range, which the browser would refuse.
      await form(page).getByLabel("Available from level").fill("1");
      await form(page).getByRole("button", { name: "Save sentence" }).click();
      await expect(page.getByText(BLANK_MISSING)).toBeVisible();
      expect(await readSentences(ids.hablar!)).toHaveLength(0);

      // With its blank it is saved — pending, so learners still wait.
      await form(page)
        .getByLabel(/^Sentence, with/)
        .fill(BLANK_TEXT);
      await form(page).getByRole("button", { name: "Save sentence" }).click();
      await expect(form(page)).toHaveCount(0);
      const sentence = simple.locator("li[data-status]").filter({
        hasText: BLANK_TEXT,
      });
      await expect(sentence).toContainText("Pending approval");
      await expect(sentence).toContainText("Answer: hablo");
      await expect(simple).toContainText("Not ready");
      await expect(page.getByText(BLANK_MISSING)).toHaveCount(0);
      expect(await readSentences(ids.hablar!)).toMatchObject([
        { status: "pending", text: BLANK_TEXT, answer: "hablo" },
      ]);
      await expect(await learnerState(learnerPage, "hablar")).toContainText(
        "Content not available yet",
      );

      // Published, the last subject is covered: the stage is ready.
      await page
        .getByRole("button", { name: `Publish sentence “${BLANK_TEXT}”` })
        .click();
      await expect(sentence).toContainText("Published");
      await expect(simple.locator("[data-complete]")).toHaveAttribute(
        "data-complete",
        "true",
      );
      await expect(simple).toContainText(
        "Ready: every subject has a published sentence, so learners can practice Stage 2.",
      );
      expect(await readSentences(ids.hablar!)).toMatchObject([
        { status: "published" },
      ]);
      await shot(page, "admin-sentences-ready");

      // The learner's verb is now practiced, not waiting.
      const open = await learnerState(learnerPage, "hablar");
      await expect(open.locator('[data-state="reviewable"]')).toHaveText(
        "Review due",
      );

      // Readable in both themes, and on a phone.
      for (const scheme of ["dark", "light"] as const) {
        await expectScheme(page, scheme);
        expect(
          await textBelowAA(page, [
            ["simple sentences", simple],
            ["complex sentences", section(page, COMPLEX)],
          ]),
          `sentence editor, ${scheme}`,
        ).toEqual([]);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await noSidewaysScroll(page);
    } finally {
      await learner.close();
    }
  });

  test("a Writer can write and delete a pending sentence, but is offered no publishing and cannot change a published one", async ({
    page,
  }) => {
    const { ids } = seeded();
    await setE2EAdminRole("writer");

    // A published sentence is the Admin's to change.
    await openEditor(page, "hablar");
    const simple = section(page, SIMPLE);
    await expect(
      simple.locator("li[data-status]").filter({ hasText: BLANK_TEXT }),
    ).toContainText("Published");
    await expect(
      page.getByRole("button", { name: `Edit sentence “${BLANK_TEXT}”` }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /^Archive sentence/ }),
    ).toHaveCount(0);

    // Their own is theirs to write, and to take back.
    await openEditor(page, "comer");
    await addForYo(page).click();
    await form(page)
      .getByLabel(/^Sentence, with/)
      .fill("Yo ___ pan en casa.");
    await form(page)
      .getByLabel("Translation", { exact: true })
      .fill("I eat bread at home.");
    await form(page)
      .getByLabel(/^Answer/)
      .fill("como");
    await form(page).getByLabel("Available from level").fill("1");
    await form(page).getByRole("button", { name: "Save sentence" }).click();
    const mine = section(page, SIMPLE)
      .locator("li[data-status]")
      .filter({ hasText: "Yo ___ pan en casa." });
    await expect(mine).toContainText("Pending approval");
    await expect(
      page.getByRole("button", { name: /^Publish sentence/ }),
    ).toHaveCount(0);
    expect(await readSentences(ids.comer!)).toHaveLength(1);

    await page
      .getByRole("button", { name: "Delete sentence “Yo ___ pan en casa.”" })
      .click();
    await page
      .getByRole("button", {
        name: "Confirm deleting sentence “Yo ___ pan en casa.”",
      })
      .click();
    await expect(mine).toHaveCount(0);
    expect(await readSentences(ids.comer!)).toHaveLength(0);
  });
});
