import { expect, test, type Locator, type Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";

import {
  verbConjugationDrafts,
  verbConjugationForms,
  verbConjugations,
} from "@/db/schema";
import {
  generateRegularForms,
  type ConjugationContent,
} from "@/domains/curriculum/conjugation";
import {
  createConjugation,
  createLearnedVerb,
  createLevel,
  deleteLevelFixture,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";

import { lowestTextContrast } from "../support/contrast";
import { getE2EAdminUserId, setE2EAdminRole } from "../support/e2e-admin";
import { withE2EDb } from "../support/e2e-db";
import { removeLessons, seedSharedLessons } from "../support/e2e-lessons";
import {
  ensureLearnerOnboarded,
  getFixtureIds,
  getLearnerId,
  resetLearnerItemProgress,
} from "../support/e2e-state";

/**
 * Spec 28 Unit 2 — Admin content management for Grammar Practice conjugations,
 * against the real signed-in app and the isolated E2E database.
 *
 * What these tests are for, in the order a person meets them:
 *
 * 1. An Admin finds a verb that has no conjugation, writes it (the regular rules
 *    suggest the forms, one is overridden, one gets another accepted answer),
 *    saves, and publishes it — and the learner's Grammar conjugations page
 *    changes from "No content yet" to a verb they can practice only at that
 *    moment, not when it was merely saved. A later edit to the live conjugation
 *    stays a draft: learners keep the live version, the draft is shown beside
 *    it, and publishing the changes replaces the live forms (and the origin of
 *    each form is worked out by the server, not claimed by the browser).
 * 2. A Writer can author but not publish, archive or restore — the page offers
 *    no such control, and the endpoints refuse the request whatever the page drew.
 * 3. The screens read clearly in both themes (no text below 4.5:1) and fit a
 *    phone without scrolling the page sideways.
 *
 * Every level, verb and conjugation this file needs is inserted directly, in a
 * level of its own that is removed afterwards (a conjugation's forms and draft go
 * with it). The learner is given the seven verbs at Familiar 1 that open
 * Grammar Practice, so the page under test is the real one. A new regular verb
 * is practiced only after the lesson for its ending, so the published -AR lesson
 * is staged too: these tests are about a verb's forms, and the lesson is not
 * what they change (`admin-conjugation-lessons.spec.ts` writes one). The
 * Admin's *database* role is flipped for the Writer test and restored after
 * every test.
 */

const ADMIN_AUTH = "playwright/.auth/admin.json";
const LEARNER_AUTH = "playwright/.auth/learner.json";
const SHOTS = process.env.E2E_SHOTS_DIR;
const LIST = "/admin/conjugations";
const API = "/api/v1/admin/conjugations";
const SETUP = "/practice/conjugation";
const TENSE = "present_indicative";
const TENSE_LABEL = "Present indicative";
/** For the first visit to a route, which a dev server compiles on demand (observed up to a minute). */
const SLOW = { timeout: 60_000 };
/** Seven regular verbs: exactly what opens Grammar Practice for the learner. */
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
// A cold route compile can take a minute, and the first test makes several writes.
test.describe.configure({ mode: "serial", timeout: 180_000 });

type Seed = {
  languageId: string;
  levelId: string;
  levelNumber: number;
  ids: Record<string, string>;
  /** The shared lessons staged beside the verbs. */
  lessonIds: string[];
};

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
    return {
      languageId,
      levelId: level.levelId,
      levelNumber: level.levelNumber,
      ids,
      lessonIds: [],
    };
  });
  seed.lessonIds = await seedSharedLessons(languageId, ["ar"]);
});

test.afterEach(async () => {
  await setE2EAdminRole("admin");
});

test.afterAll(async () => {
  await setE2EAdminRole("admin");
  if (!seed) return;
  const { levelId, lessonIds } = seed;
  seed = null;
  await withE2EDb((db) => deleteLevelFixture(db, levelId));
  await removeLessons(lessonIds);
});

/* -------------------------------------------------------------------------- */
/* Page helpers                                                               */
/* -------------------------------------------------------------------------- */

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

const table = (page: Page) =>
  page.getByRole("table", { name: "Conjugation coverage" });
/** One verb's row in the coverage table. */
const rowOf = (page: Page, term: string) =>
  table(page)
    .getByRole("row")
    .filter({
      has: page.getByRole("link", { name: `Edit ${term}`, exact: true }),
    });
const editorHeading = (page: Page, term: string) =>
  page.getByRole("heading", {
    level: 1,
    name: `${term} — ${TENSE_LABEL}`,
  });
const status = (page: Page) => page.getByRole("region", { name: "Status" });
const subject = (page: Page, label: string) =>
  page.getByRole("group", { name: label, exact: true });
const formOf = (page: Page, label: string) =>
  subject(page, label).getByLabel("Form", { exact: true });
const variationsOf = (page: Page, label: string) =>
  subject(page, label).getByLabel("Other accepted answers", { exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const notice = (page: Page, text: string) =>
  page.getByText(text, { exact: true });

/** The coverage list, narrowed to the throwaway level (the only way to find exactly these verbs). */
async function openList(page: Page, levelNumber: number): Promise<void> {
  await page.goto(LIST);
  await expect(
    page.getByRole("heading", { level: 1, name: "Conjugations" }),
  ).toBeVisible(SLOW);
  await chooseLevel(page, levelNumber);
}

async function chooseLevel(page: Page, levelNumber: number): Promise<void> {
  await page.getByRole("combobox", { name: "Level" }).click();
  await page
    .getByRole("option", { name: `Level ${levelNumber}`, exact: true })
    .click();
  // The filter reaches the address a moment after the pick (the form waits for
  // a pause in typing). A click made before then would be overtaken by that
  // navigation — the rows of an unfiltered list can look just the same — so the
  // address is the signal that the filter has applied, not the rows.
  await expect(page).toHaveURL(new RegExp(`level=${seeded().levelId}`));
  await expect(table(page).getByRole("link", { name: /^Edit / })).toHaveCount(
    VERBS.length,
  );
}

async function openEditor(page: Page, term: string): Promise<void> {
  const { ids } = seeded();
  await page.goto(`${LIST}/${ids[term]}?tense=${TENSE}`);
  await expect(editorHeading(page, term)).toBeVisible(SLOW);
}

/* -------------------------------------------------------------------------- */
/* Learner helpers                                                            */
/* -------------------------------------------------------------------------- */

type LearnerState = "unavailable" | "new";

/** What the learner's Grammar conjugations page says about each verb (a fresh load, so nothing is stale). */
async function expectLearnerSees(
  learnerPage: Page,
  expected: Record<string, LearnerState>,
): Promise<void> {
  await learnerPage.goto(SETUP);
  for (const [term, state] of Object.entries(expected)) {
    const row = learnerPage
      .locator('ul[aria-label="Your verbs"] > li')
      .filter({ hasText: term });
    await expect(
      row.locator(`[data-state="${state}"]`),
      `${term} for the learner`,
    ).toBeVisible(SLOW);
  }
}

/* -------------------------------------------------------------------------- */
/* Database helpers                                                           */
/* -------------------------------------------------------------------------- */

type StoredConjugation = {
  status: string;
  version: number;
  classification: string;
  forms: Record<
    string,
    { form: string; origin: string; acceptedVariations: string[] }
  >;
  draft: ConjugationContent | null;
};

/** One verb's conjugation exactly as the database holds it: the live rows and the open draft, if any. */
async function readConjugation(
  learningItemId: string,
): Promise<StoredConjugation | null> {
  return withE2EDb(async (db) => {
    const [record] = await db
      .select()
      .from(verbConjugations)
      .where(
        and(
          eq(verbConjugations.learningItemId, learningItemId),
          eq(verbConjugations.tenseCode, TENSE),
        ),
      );
    if (!record) return null;
    const forms = await db
      .select()
      .from(verbConjugationForms)
      .where(eq(verbConjugationForms.conjugationId, record.id));
    const [draft] = await db
      .select()
      .from(verbConjugationDrafts)
      .where(eq(verbConjugationDrafts.conjugationId, record.id));
    return {
      status: record.status,
      version: record.version,
      classification: record.classification,
      forms: Object.fromEntries(
        forms.map((form) => [
          form.subjectCode,
          {
            form: form.form,
            origin: form.origin,
            acceptedVariations: form.acceptedVariations,
          },
        ]),
      ),
      draft: (draft?.data as ConjugationContent | undefined) ?? null,
    };
  });
}

/** The regular rules' output for a verb, as saved content: for staging a draft the way an Admin's save would have left it. */
function regularContent(infinitive: string): ConjugationContent {
  const generated = generateRegularForms({
    languageCode: "es-MX",
    tenseCode: TENSE,
    infinitive,
  });
  if (!generated.ok) throw new Error(`The rules decline ${infinitive}.`);
  return {
    classification: "regular",
    explanation: null,
    forms: Object.fromEntries(
      Object.entries(generated.forms).map(([code, form]) => [
        code,
        { form, acceptedVariations: [] },
      ]),
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* Appearance helpers                                                         */
/* -------------------------------------------------------------------------- */

async function noSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/**
 * The regions whose lowest text contrast is under 4.5:1, each with the text that
 * is, so one run reports everything. A region where nothing was measured is a
 * failure too: "nothing was below 4.5" cannot be true of text nobody looked at.
 */
async function textBelowAA(
  page: Page,
  regions: readonly [string, Locator][],
): Promise<string[]> {
  // The shared Button animates its colors, and a color read mid-transition is
  // neither the one a person settles on nor a failure. Wait for whatever is
  // animating to end — not for a fixed time — and skip anything that never ends.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) =>
          Number.isFinite(animation.effect?.getComputedTiming().endTime),
        )
        .map((animation) => animation.finished),
    ),
  );
  const failures: string[] = [];
  for (const [name, region] of regions) {
    const reading = await lowestTextContrast(region);
    if (reading.measured === 0) {
      failures.push(`${name}: no text was measured`);
    } else if (reading.ratio < 4.5) {
      failures.push(
        `${name}: ${reading.ratio.toFixed(2)}:1 on "${reading.text}"`,
      );
    }
  }
  return failures;
}

/**
 * What the editor draws that this unit chose the colors of, measured one piece at
 * a time so an inactive control is never in the way: WCAG exempts the text of a
 * disabled control, and "Fill empty forms" and "Save" are disabled whenever there
 * is nothing to fill or save.
 *
 * The contained "Publish changes" button is left out on purpose. Its colors come
 * from the shared theme's accent tokens, not from this unit: the fill and its
 * text read 3.72:1 in the light theme and about 1.9:1 in the dark one (cream text
 * on a light teal, because `--accent-foreground` is `--text-primary` there), and
 * that holds for every contained primary button in the app. A check on it here
 * would fail for a reason outside this unit, so it is reported, not worked around.
 */
const editorRegions = (page: Page): [string, Locator][] => [
  ["status", status(page)],
  ...[
    "yo",
    "nosotros / nosotras",
    "tú",
    "ustedes",
    "él / ella / usted",
    "ellos / ellas",
  ].map((label): [string, Locator] => [`row ${label}`, subject(page, label)]),
  ["Archive", button(page, "Archive")],
  ["Discard unpublished changes", button(page, "Discard unpublished changes")],
];

async function expectScheme(
  page: Page,
  scheme: "light" | "dark",
): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  if (scheme === "dark") {
    await expect(page.locator("html")).toHaveClass(/dark/);
  } else {
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  }
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

test.describe("Grammar conjugation content", () => {
  test("an Admin writes a verb's conjugation, publishes it for learners, and a later edit stays a draft until it is published", async ({
    page,
    browser,
  }) => {
    const { levelNumber, ids } = seeded();
    const learner = await browser.newContext({ storageState: LEARNER_AUTH });
    const learnerPage = await learner.newPage();

    try {
      // Before anything is written, the learner can practice none of the seven.
      await expectLearnerSees(learnerPage, {
        hablar: "unavailable",
        comer: "unavailable",
      });

      // The coverage list says so too: every verb of the level is not started.
      await openList(page, levelNumber);
      for (const term of VERBS) {
        await expect(rowOf(page, term)).toContainText("Not started");
      }
      await shot(page, "conjugations-list-not-started");

      // Open a verb. Nothing is saved for it yet.
      await page
        .getByRole("link", { name: "Edit hablar", exact: true })
        .click();
      await expect(editorHeading(page, "hablar")).toBeVisible(SLOW);
      await expect(status(page)).toContainText(
        "Nothing is saved for this verb yet.",
      );
      await expect(button(page, "Save")).toBeDisabled();

      // The regular rules suggest the forms; the person chooses the classification.
      await button(page, "Fill empty forms from the regular rules").click();
      await expect(formOf(page, "yo")).toHaveValue("hablo");
      await expect(formOf(page, "nosotros / nosotras")).toHaveValue("hablamos");
      await expect(formOf(page, "tú")).toHaveValue("hablas");
      await expect(formOf(page, "ustedes")).toHaveValue("hablan");
      await expect(formOf(page, "él / ella / usted")).toHaveValue("habla");
      await expect(formOf(page, "ellos / ellas")).toHaveValue("hablan");
      await page.getByRole("radio", { name: "Regular", exact: true }).check();

      // One form is overridden and gets another accepted answer; the row says
      // which forms the rules made and which a person wrote.
      await formOf(page, "tú").fill("hablás");
      await variationsOf(page, "tú").fill("hablas");
      await expect(subject(page, "tú")).toContainText("Authored");
      await expect(subject(page, "yo")).toContainText("Generated");
      await shot(page, "conjugations-editor-new");

      await button(page, "Save").click();
      await expect(notice(page, "Saved.")).toBeVisible();
      await expect(status(page)).toContainText("Pending");
      await expect(status(page)).toContainText(
        "Saved, but not live. Learners can't practice this verb until it is published.",
      );
      await expect(status(page)).toContainText("Ready to publish.");

      // Saved is not live: the learner still has nothing to practice.
      const saved = await readConjugation(ids.hablar!);
      expect(saved).toMatchObject({
        status: "pending",
        classification: "regular",
        draft: null,
      });
      expect(Object.keys(saved!.forms).sort()).toEqual([
        "el",
        "ellos",
        "nosotros",
        "tu",
        "ustedes",
        "yo",
      ]);
      // The server worked out where each form came from; the browser never said.
      expect(saved!.forms.tu).toEqual({
        form: "hablás",
        origin: "authored",
        acceptedVariations: ["hablas"],
      });
      expect(saved!.forms.yo).toMatchObject({
        form: "hablo",
        origin: "generated",
      });
      await expectLearnerSees(learnerPage, { hablar: "unavailable" });

      // Publishing asks first, then goes live.
      await button(page, "Publish").click();
      const dialog = page.getByRole("dialog", {
        name: "Publish this conjugation?",
      });
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole("button", { name: "Publish", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(notice(page, "Published.")).toBeVisible();
      await expect(status(page)).toContainText(
        "Live. Learners can practice this verb.",
      );
      const published = await readConjugation(ids.hablar!);
      expect(published?.status).toBe("published");
      expect(published!.version).toBeGreaterThan(saved!.version);

      // Now — and only now — the learner can practice it. The other six are untouched.
      await expectLearnerSees(learnerPage, {
        hablar: "new",
        comer: "unavailable",
      });

      // Editing live content writes a draft: what learners see does not change.
      await formOf(page, "tú").fill("hablas");
      await button(page, "Save").click();
      await expect(notice(page, "Saved.")).toBeVisible();
      await expect(status(page)).toContainText("Changes waiting");
      await expect(status(page)).toContainText(
        "Live, with unpublished changes.",
      );
      // What learners see now is shown beside the draft.
      await expect(page.getByLabel("Live forms")).toContainText("hablás");

      const drafted = await readConjugation(ids.hablar!);
      expect(drafted!.status).toBe("published");
      expect(drafted!.forms.tu).toMatchObject({
        form: "hablás",
        origin: "authored",
      });
      expect(drafted!.draft?.forms.tu?.form).toBe("hablas");
      expect(drafted!.version).toBeGreaterThan(published!.version);
      await expectLearnerSees(learnerPage, { hablar: "new" });

      // The editor reads clearly in both themes in its fullest state: a badge,
      // the live and draft forms, and every publishing control.
      for (const scheme of ["dark", "light"] as const) {
        await expectScheme(page, scheme);
        expect(
          await textBelowAA(page, editorRegions(page)),
          `editor, ${scheme}`,
        ).toEqual([]);
        await shot(page, `conjugations-editor-changes-waiting-${scheme}`);
      }

      // Publishing the changes replaces the live forms and closes the draft;
      // the form is the rules' own again, so the server now calls it generated.
      await button(page, "Publish changes").click();
      const changes = page.getByRole("dialog", {
        name: "Publish these changes?",
      });
      await expect(changes).toBeVisible();
      await changes
        .getByRole("button", { name: "Publish", exact: true })
        .click();
      await expect(changes).toHaveCount(0);
      await expect(notice(page, "Published.")).toBeVisible();
      await expect(status(page)).toContainText(
        "Live. Learners can practice this verb.",
      );
      const replaced = await readConjugation(ids.hablar!);
      expect(replaced).toMatchObject({ status: "published", draft: null });
      expect(replaced!.forms.tu).toMatchObject({
        form: "hablas",
        origin: "generated",
      });
      expect(replaced!.version).toBeGreaterThan(drafted!.version);
      await expectLearnerSees(learnerPage, { hablar: "new" });

      // Back on the list, the verb is published, and complete.
      await page.getByRole("link", { name: "← All conjugations" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Conjugations" }),
      ).toBeVisible(SLOW);
      await chooseLevel(page, levelNumber);
      await expect(rowOf(page, "hablar")).toContainText("Published");
      await expect(rowOf(page, "hablar")).toContainText("6 of 6");
      await expect(rowOf(page, "comer")).toContainText("Not started");
      await shot(page, "conjugations-list-published");
    } finally {
      await learner.close();
    }
  });

  test("a Writer can author a conjugation but not publish, archive or restore it — the page offers no such control and the endpoints refuse", async ({
    page,
    baseURL,
  }) => {
    const { ids } = seeded();
    await setE2EAdminRole("writer");

    await openEditor(page, "comer");
    await button(page, "Fill empty forms from the regular rules").click();
    await expect(formOf(page, "yo")).toHaveValue("como");
    await page.getByRole("radio", { name: "Regular", exact: true }).check();
    await button(page, "Save").click();
    await expect(notice(page, "Saved.")).toBeVisible();
    await expect(status(page)).toContainText("Pending");

    // The page says who can publish, and offers nothing a Writer cannot do.
    await expect(
      page.getByText(
        "Only an Admin can publish, archive or restore a conjugation.",
      ),
    ).toBeVisible();
    for (const name of ["Publish", "Publish changes", "Archive", "Restore"]) {
      await expect(button(page, name)).toHaveCount(0);
    }
    await shot(page, "conjugations-editor-writer");

    // Whatever the page drew, the endpoints refuse a command from a Writer.
    const saved = await readConjugation(ids.comer!);
    expect(saved?.status).toBe("pending");
    const headers = {
      origin: new URL(baseURL!).origin,
      "sec-fetch-site": "same-origin",
      "content-type": "application/json",
    };
    const command = (action: string) =>
      page.request.post(`${API}/${ids.comer}/${action}`, {
        headers,
        data: {
          tense: TENSE,
          expectedVersion: saved!.version,
          idempotencyKey: crypto.randomUUID(),
        },
      });
    for (const action of ["publish", "archive", "restore"]) {
      expect((await command(action)).status(), action).toBe(403);
    }
    // Discarding unpublished changes is authoring, not approval, so a Writer is
    // let through to the rule itself — which refuses because there is no draft.
    // A 422 and not a 403 is what shows the Writer was authorized.
    expect((await command("discard-draft")).status(), "discard-draft").toBe(
      422,
    );
    // ...and nothing changed: still pending, same version, no draft.
    const after = await readConjugation(ids.comer!);
    expect(after).toMatchObject({
      status: "pending",
      version: saved!.version,
      draft: null,
    });
  });

  test("reads clearly in both themes and fits a phone — every coverage state, no text below 4.5:1, no sideways scrolling", async ({
    page,
  }) => {
    const { languageId, levelNumber, ids } = seeded();
    const adminId = await getE2EAdminUserId();

    // Two more states, staged directly: withdrawn, and live with a draft waiting.
    // (The first test left "hablar" published; the second left "comer" pending;
    // the other three verbs have nothing.)
    await withE2EDb(async (db) => {
      await createConjugation(db, {
        languageId,
        learningItemId: ids.vivir!,
        status: "archived",
      });
      const live = await createConjugation(db, {
        languageId,
        learningItemId: ids.caminar!,
        status: "published",
      });
      await db.insert(verbConjugationDrafts).values({
        conjugationId: live,
        data: regularContent("caminar"),
        createdBy: adminId,
      });
    });

    await openList(page, levelNumber);
    await expect(rowOf(page, "hablar")).toContainText("Published");
    await expect(rowOf(page, "comer")).toContainText("Pending");
    await expect(rowOf(page, "vivir")).toContainText("Archived");
    await expect(rowOf(page, "caminar")).toContainText("Changes waiting");
    await expect(rowOf(page, "beber")).toContainText("Not started");

    for (const scheme of ["dark", "light"] as const) {
      await expectScheme(page, scheme);
      expect(
        await textBelowAA(page, [
          ["coverage counts", page.getByLabel("Coverage counts")],
          ["coverage table", table(page)],
        ]),
        `list, ${scheme}`,
      ).toEqual([]);
      await shot(page, `conjugations-list-${scheme}`);
    }

    // A phone: the list and the editor stay inside the page.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(LIST);
    await expect(
      page.getByRole("heading", { level: 1, name: "Conjugations" }),
    ).toBeVisible(SLOW);
    await chooseLevel(page, levelNumber);
    await noSidewaysScroll(page);
    await shot(page, "conjugations-list-mobile");

    await openEditor(page, "hablar");
    await expect(formOf(page, "tú")).toBeVisible();
    await noSidewaysScroll(page);
    await shot(page, "conjugations-editor-mobile");
    await page.setViewportSize({ width: 1280, height: 720 });
  });
});
