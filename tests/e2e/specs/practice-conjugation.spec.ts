import { expect, test, type Locator, type Page } from "@playwright/test";
import { and, asc, eq } from "drizzle-orm";

import {
  userConjugationLessonCompletions,
  userConjugationProgress,
  userItemProgress,
} from "@/db/schema";
import {
  createConjugation,
  createLearnedVerb,
  createLevel,
  createSentenceSet,
  deleteLevelFixture,
  setConjugationProgress,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";
import type { SrsStage } from "@/domains/srs";

import { lowestTextContrast } from "../support/contrast";
import { withE2EDb } from "../support/e2e-db";
import { removeLessons, seedSharedLessons } from "../support/e2e-lessons";
import {
  ensureLearnerOnboarded,
  getFixtureIds,
  getLearnerId,
  resetLearnerItemProgress,
} from "../support/e2e-state";

/**
 * Spec 28 Units 1 + 3 — Grammar conjugations: the unlock rule and the setup
 * page. The learner's verbs, their content, the lessons they are taught with
 * and their progress are staged straight in the database (the admin screens
 * have their own specs), in a level of their own that is removed afterwards.
 * Taking a lesson is `practice-conjugation-lessons.spec.ts`.
 *
 * What these tests are for: the unlock follows what the learner has actually
 * reached (the hub and the page's own address agree), a locked learner is shown
 * nothing about their verbs, every state is told apart by words and not only by
 * color, a verb that cannot be practiced can never be selected — not even by
 * editing the address — and looking at the page changes nothing the learner has
 * earned.
 */

const AUTH = "playwright/.auth/learner.json";
const SHOTS = process.env.E2E_SHOTS_DIR;
const SETUP = "/practice/conjugation";
const DAY = 24 * 60 * 60 * 1000;

type PlannedVerb = {
  term: string;
  stage: SrsStage;
  content?: "regular" | "irregular";
  /** A complete published set of practice sentences of this kind — what a Stage 2 or 3 verb needs to be practiced rather than wait. */
  sentences?: "simple" | "complex";
  progress?: {
    stage: "stage_1" | "stage_2" | "stage_3" | "mastered";
    dueIn: number | null;
  };
};

let seededLevelId: string | null = null;
let seededLessonIds: string[] = [];

async function removeSeed(): Promise<void> {
  const lessonIds = seededLessonIds;
  seededLessonIds = [];
  if (seededLevelId) {
    const levelId = seededLevelId;
    seededLevelId = null;
    await withE2EDb((db) => deleteLevelFixture(db, levelId));
  }
  await removeLessons(lessonIds);
}

/**
 * Starts from a learner with no vocabulary progress, then gives them one fresh
 * level they have unlocked and the verbs in `plan`, and the published shared
 * lessons for the endings in `sharedLessons` — a new regular verb can only be
 * practiced once the lesson for its ending exists. Returns each verb's id by
 * its word.
 */
async function seed(
  plan: readonly PlannedVerb[],
  { sharedLessons = [] }: { sharedLessons?: readonly string[] } = {},
): Promise<Record<string, string>> {
  await removeSeed();
  await resetLearnerItemProgress();
  const userId = await getLearnerId();
  const { languageId } = await getFixtureIds();
  seededLessonIds = await seedSharedLessons(languageId, sharedLessons);

  return withE2EDb(async (db) => {
    const level = await createLevel(db, { languageId, unlockedFor: [userId] });
    seededLevelId = level.levelId;
    const ids: Record<string, string> = {};
    for (const verb of plan) {
      const learningItemId = await createLearnedVerb(db, {
        userId,
        languageId,
        levelId: level.levelId,
        groupId: level.groupId,
        term: verb.term,
        stage: verb.stage,
      });
      ids[verb.term] = learningItemId;
      if (verb.content) {
        await createConjugation(db, {
          languageId,
          learningItemId,
          classification: verb.content,
        });
      }
      if (verb.sentences) {
        await createSentenceSet(db, {
          languageId,
          learningItemId,
          kind: verb.sentences,
          forms: {},
        });
      }
      if (verb.progress) {
        await setConjugationProgress(db, {
          userId,
          languageId,
          learningItemId,
          stage: verb.progress.stage,
          nextReviewAt:
            verb.progress.dueIn === null
              ? null
              : new Date(Date.now() + verb.progress.dueIn),
        });
      }
    }
    return ids;
  });
}

/** Everything the learner has earned, as the database holds it. */
async function readEarnedProgress(userId: string) {
  return withE2EDb(async (db) => ({
    core: await db
      .select()
      .from(userItemProgress)
      .where(eq(userItemProgress.userId, userId))
      .orderBy(asc(userItemProgress.learningItemId)),
    conjugation: await db
      .select()
      .from(userConjugationProgress)
      .where(eq(userConjugationProgress.userId, userId))
      .orderBy(
        asc(userConjugationProgress.learningItemId),
        asc(userConjugationProgress.tenseCode),
      ),
    lessonCompletions: await db
      .select()
      .from(userConjugationLessonCompletions)
      .where(eq(userConjugationLessonCompletions.userId, userId))
      .orderBy(asc(userConjugationLessonCompletions.lessonId)),
  }));
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

async function shotOf(target: Locator, name: string): Promise<void> {
  if (SHOTS) await target.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const hubCard = (page: Page) =>
  page.getByRole("article", { name: "Grammar conjugations" });
const verbRow = (page: Page, term: string) =>
  page.locator('ul[aria-label="Your verbs"] > li').filter({ hasText: term });
const verbBox = (page: Page, term: string) =>
  page.getByRole("checkbox", { name: new RegExp(term) });
const modes = (page: Page) =>
  page.getByRole("navigation", { name: "Session mode" });
const preview = (page: Page) =>
  page.getByRole("region", { name: "Session preview" });
/** The stat tile under "Conjugation progress" for one state. */
const stat = (page: Page, state: string) =>
  page.locator(`dt:has([data-state="${state}"]) + dd`);

/**
 * Every region of the setup page that holds text a learner reads, for a choice
 * with a lesson ahead (so "Start session" is a link, an active control that is
 * measured). A disabled "Start session" button would be left out — WCAG exempts
 * inactive controls, and its reason sits in a paragraph.
 */
function setupRegions(page: Page): [string, Locator][] {
  return [
    ["header", page.locator("main section.practice-canopy")],
    ["overview", page.getByRole("region", { name: "Where you stand" })],
    ["choices", page.getByRole("region", { name: "Choose what to practice" })],
    ["preview heading", preview(page).getByRole("heading")],
    ["preview summary", preview(page).locator("p").nth(0)],
    ["preview counts", preview(page).locator("dl")],
    [
      "start session",
      preview(page).getByRole("link", { name: "Start session" }),
    ],
  ];
}

/** The regions whose lowest text contrast is under 4.5:1, each with the text that is, so one run reports everything. */
async function textBelowAA(
  page: Page,
  regions: readonly [string, Locator][],
): Promise<string[]> {
  // The shared Button animates its colors (`transition-all`), and a color read
  // mid-transition is neither the one the learner settles on nor a failure. Wait
  // for whatever is animating to end — not for a fixed time — and skip anything
  // that never ends.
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

test.describe("Grammar conjugations", () => {
  test.use({ storageState: AUTH });

  test.beforeEach(async () => {
    await ensureLearnerOnboarded();
  });

  test.afterAll(async () => {
    await removeSeed();
  });

  test("is locked until seven verbs have reached Familiar 1, on the hub and at its own address, and opens the moment the seventh does", async ({
    page,
  }) => {
    const learnerId = await getLearnerId();
    const six = ["hablar", "comer", "vivir", "beber", "correr", "caminar"];
    const ids = await seed([
      ...six.map((term) => ({ term, stage: "familiar_1" as const })),
      // Learned, but not yet at Familiar 1: it must not count.
      { term: "escribir", stage: "beginner_4" },
    ]);

    // The hub says it is locked, how far along the learner is, and offers no way in.
    await page.goto("/practice");
    const card = hubCard(page);
    await expect(card).toBeVisible();
    await expect(card.getByText("6 / 7 verbs")).toBeVisible();
    await expect(
      card.getByRole("progressbar", { name: "6 of 7 verbs" }),
    ).toBeVisible();
    await expect(
      card.getByText(
        "Reach Familiar 1 with seven verbs to unlock conjugation practice.",
      ),
    ).toBeVisible();
    await expect(card.getByRole("button", { name: "Locked" })).toBeDisabled();
    await expect(card.getByRole("link")).toHaveCount(0);
    // What this unit added to the card is readable (the card's older text is not part of it).
    expect(
      await textBelowAA(page, [
        ["locked badge", card.locator("span").filter({ hasText: /^Locked$/ })],
        [
          "unlock progress",
          card
            .getByText(
              "Reach Familiar 1 with seven verbs to unlock conjugation practice.",
            )
            .locator(".."),
        ],
      ]),
      "hub card",
    ).toEqual([]);
    await shotOf(card, "conjugation-hub-card-locked");

    // Typing the address shows the same state, and nothing about the verbs.
    await page.goto(SETUP);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Grammar conjugations — Locked",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("progressbar", { name: "6 of 7 verbs" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Where you stand" }),
    ).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Your verbs" })).toHaveCount(0);
    for (const term of [...six, "escribir"]) {
      await expect(page.getByText(term)).toHaveCount(0);
    }
    await expect(
      page.getByRole("link", { name: "Start lessons" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Do reviews" })).toBeVisible();
    expect(
      await textBelowAA(page, [
        ["header", page.locator("main section.practice-canopy")],
        [
          "locked panel",
          page.getByRole("region", { name: "Grammar conjugations — Locked" }),
        ],
      ]),
      "locked page",
    ).toEqual([]);
    await shot(page, "conjugation-locked");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SETUP);
    await expect(
      page.getByRole("progressbar", { name: "6 of 7 verbs" }),
    ).toBeVisible();
    await noSidewaysScroll(page);
    await shot(page, "conjugation-locked-mobile");
    await page.setViewportSize({ width: 1280, height: 800 });

    // The seventh verb reaches Familiar 1: the page opens on the next visit.
    await withE2EDb((db) =>
      db
        .update(userItemProgress)
        .set({ srsStage: "familiar_1", highestSrsStageReached: "familiar_1" })
        .where(
          and(
            eq(userItemProgress.userId, learnerId),
            eq(userItemProgress.learningItemId, ids.escribir!),
          ),
        ),
    );
    await page.goto(SETUP);
    await expect(
      page.getByRole("heading", { name: "Where you stand" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Grammar conjugations — Locked" }),
    ).toHaveCount(0);
    await expect(page.getByText("7 of 7 verbs")).toBeVisible();

    await page.goto("/practice");
    await expect(
      hubCard(page).getByRole("link", { name: "Set up" }),
    ).toHaveAttribute("href", SETUP);
    await expect(
      hubCard(page).getByRole("button", { name: "Locked" }),
    ).toHaveCount(0);
    await shotOf(hubCard(page), "conjugation-hub-card-unlocked");
  });

  test("shows every verb's state in words, selects only what can be practiced, and changes nothing the learner has earned", async ({
    page,
  }) => {
    const learnerId = await getLearnerId();
    // `hablar` is the one new verb, so it is the one whose lesson matters: the
    // -AR lesson is published. The other regular verbs are already in the
    // progression, which a lesson never gates.
    const ids = await seed(
      [
        { term: "hablar", stage: "familiar_1", content: "regular" },
        {
          term: "comer",
          stage: "familiar_2",
          content: "regular",
          sentences: "simple",
          progress: { stage: "stage_2", dueIn: -DAY },
        },
        {
          term: "vivir",
          stage: "master",
          content: "regular",
          progress: { stage: "stage_1", dueIn: 3 * DAY },
        },
        {
          term: "tener",
          stage: "intermediate",
          content: "irregular",
          progress: { stage: "mastered", dueIn: null },
        },
        // Reached Familiar 1, but no practice content has been published for them.
        { term: "caminar", stage: "familiar_1" },
        { term: "beber", stage: "familiar_1" },
        { term: "correr", stage: "familiar_1" },
        // Learned, below Familiar 1.
        { term: "escribir", stage: "beginner_2" },
      ],
      { sharedLessons: ["ar"] },
    );
    const earnedBefore = await readEarnedProgress(learnerId);

    // The hub opens onto the page.
    await page.goto("/practice");
    await expect(
      hubCard(page).getByText("Locked", { exact: true }),
    ).toHaveCount(0);
    await hubCard(page).getByRole("link", { name: "Set up" }).click();
    await expect(page).toHaveURL(new RegExp(`${SETUP}$`));
    await expect(
      page.getByRole("heading", { level: 1, name: "Grammar conjugations" }),
    ).toBeVisible();

    // Where the learner stands, and each verb's state in words.
    await expect(page.getByText("7 of 8 verbs")).toBeVisible();
    await expect(stat(page, "new")).toHaveText("1");
    await expect(stat(page, "reviewable")).toHaveText("1");
    await expect(stat(page, "scheduled")).toHaveText("1");
    await expect(stat(page, "mastered")).toHaveText("1");
    await expect(stat(page, "locked")).toHaveText("1");
    await expect(
      page.getByRole("list", { name: "Available tenses" }),
    ).toHaveText("Present indicative");

    await expect(
      verbRow(page, "hablar").locator('[data-state="new"]'),
    ).toHaveText("New");
    await expect(verbRow(page, "hablar")).toContainText("Regular");
    await expect(
      verbRow(page, "comer").locator('[data-state="reviewable"]'),
    ).toHaveText("Review due");
    await expect(verbRow(page, "comer")).toContainText("Stage 2");
    await expect(
      verbRow(page, "vivir").locator('[data-state="scheduled"]'),
    ).toHaveText("Scheduled");
    await expect(verbRow(page, "vivir")).toContainText("Next review in 3 days");
    await expect(
      verbRow(page, "tener").locator('[data-state="mastered"]'),
    ).toHaveText("Mastered");
    await expect(verbRow(page, "tener")).toContainText("Irregular");
    for (const term of ["caminar", "beber", "correr"]) {
      await expect(
        verbRow(page, term).locator('[data-state="unavailable"]'),
      ).toHaveText("No content yet");
    }
    await expect(
      verbRow(page, "escribir").locator('[data-state="locked"]'),
    ).toHaveText("Locked");
    await expect(verbRow(page, "escribir")).toContainText(
      "Reach Familiar 1 to unlock it. Highest so far: Beginner 2.",
    );
    // A verb's own Familiar 1 progress is not conjugation progress: no "Stage" for a new one.
    await expect(verbRow(page, "hablar")).not.toContainText("Stage");

    // Each mode says how much it would practice; the first one is chosen.
    const mode = (name: RegExp) => modes(page).getByRole("link", { name });
    await expect(mode(/New items/)).toHaveAttribute("aria-current", "page");
    await expect(mode(/New items/)).toHaveText(/New items\s*1/);
    await expect(mode(/Review items/)).toHaveText(/Review items\s*1/);
    await expect(mode(/Mixed practice/)).toHaveText(/Mixed practice\s*2/);
    await expect(mode(/Mastered practice/)).toHaveText(/Mastered practice\s*1/);
    await expect(
      preview(page).getByText("Practice 1 new conjugation from 1 verb."),
    ).toBeVisible();
    // The new verb has a lesson ahead, so a session can begin: with that lesson.
    await expect(
      preview(page).getByText(
        "You'll begin with a short lesson that ends with a quiz.",
      ),
    ).toBeVisible();
    await expect(
      preview(page).getByRole("link", { name: "Start session" }),
    ).toHaveAttribute("href", `${SETUP}/session`);
    await expect(verbRow(page, "hablar")).toContainText("Lesson first");
    // Only a new verb has a lesson still to show: the rest are already in the progression.
    await expect(verbRow(page, "comer")).not.toContainText("Lesson");
    // One tense so far, so there is nothing to filter by.
    await expect(page.getByRole("navigation", { name: "Tense" })).toHaveCount(
      0,
    );
    await shot(page, "conjugation-setup");

    await mode(/Mixed practice/).click();
    await expect(page).toHaveURL(/mode=mixed/);
    await expect(mode(/Mixed practice/)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      preview(page).getByText(
        "Practice 1 new conjugation and 1 review from 2 verbs.",
      ),
    ).toBeVisible();

    // The verb-type filter narrows the list and the preview, never the standing.
    await modes(page)
      .getByRole("link", { name: /Mastered practice/ })
      .click();
    await expect(
      preview(page).getByText("Practice 1 mastered conjugation from 1 verb."),
    ).toBeVisible();
    // No lesson is ahead of a mastered verb, but it can be practiced again
    // (the chart, unless another exercise is chosen): Start is open.
    await expect(
      preview(page).getByRole("link", { name: "Start session" }),
    ).toHaveAttribute("href", `${SETUP}/session?mode=mastered`);
    await expect(
      page
        .getByRole("navigation", { name: "Practice mastered items with" })
        .getByRole("link", { name: "Chart", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    const types = page.getByRole("navigation", { name: "Verb type" });
    await types.getByRole("link", { name: "Irregular verbs" }).click();
    await expect(page.locator('ul[aria-label="Your verbs"] > li')).toHaveCount(
      1,
    );
    await expect(verbRow(page, "tener")).toBeVisible();
    await expect(page.getByText("7 of 8 verbs")).toBeVisible();
    // "Regular verbs" is also inside "Irregular verbs".
    await types
      .getByRole("link", { name: "Regular verbs", exact: true })
      .click();
    await expect(verbRow(page, "tener")).toHaveCount(0);
    await expect(
      preview(page).getByText(
        "You haven't mastered any conjugations yet. Try a different tense or verb type.",
      ),
    ).toBeVisible();
    await types.getByRole("link", { name: "All verb types" }).click();
    // The mode links carry the filters, so let this navigation land before using one.
    await expect(page).not.toHaveURL(/type=/);

    // Specific mode: tick from the keyboard alone. Verbs that cannot be
    // practiced now have a checkbox that cannot be reached or ticked.
    await mode(/Specific items/).click();
    await expect(page).toHaveURL(/mode=specific/);
    await expect(
      preview(page).getByText(
        "Tick the verbs you want to practice, then update the selection.",
      ),
    ).toBeVisible();
    for (const term of ["hablar", "comer", "tener"]) {
      await expect(verbBox(page, term)).toBeEnabled();
    }
    for (const term of ["vivir", "caminar", "beber", "correr", "escribir"]) {
      await expect(verbBox(page, term)).toBeDisabled();
    }

    await mode(/Specific items/).focus();
    const stops: string[] = [];
    for (
      let press = 0;
      press < 20 && !stops.includes("Update selection");
      press++
    ) {
      await page.keyboard.press("Tab");
      const stop = await page.evaluate(
        () =>
          document.activeElement?.id ||
          document.activeElement?.textContent?.trim() ||
          "",
      );
      stops.push(stop);
      if (
        stop === `conjugation-verb-${ids.hablar}` ||
        stop === `conjugation-verb-${ids.tener}`
      ) {
        await page.keyboard.press("Space");
      }
    }
    expect(
      stops.filter(
        (stop) =>
          stop.startsWith("conjugation-verb-") || stop === "Update selection",
      ),
    ).toEqual([
      `conjugation-verb-${ids.hablar}`,
      `conjugation-verb-${ids.comer}`,
      `conjugation-verb-${ids.tener}`,
      "Update selection",
    ]);
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/verb=/);
    expect(new URL(page.url()).searchParams.getAll("verb").sort()).toEqual(
      [ids.hablar!, ids.tener!].sort(),
    );
    await expect(
      preview(page).getByText(
        "Practice 1 new conjugation and 1 mastered conjugation from 2 verbs.",
      ),
    ).toBeVisible();
    await expect(verbBox(page, "hablar")).toBeChecked();
    await expect(verbBox(page, "tener")).toBeChecked();
    await expect(verbBox(page, "comer")).not.toBeChecked();
    await shot(page, "conjugation-specific");

    // Back and Forward keep the boxes and the preview telling the same story.
    await page.goBack();
    await expect(page).not.toHaveURL(/verb=/);
    await expect(
      preview(page).getByText(
        "Tick the verbs you want to practice, then update the selection.",
      ),
    ).toBeVisible();
    await expect(verbBox(page, "hablar")).not.toBeChecked();
    await expect(verbBox(page, "tener")).not.toBeChecked();
    await page.goForward();
    await expect(page).toHaveURL(/verb=/);
    await expect(verbBox(page, "hablar")).toBeChecked();
    await expect(verbBox(page, "tener")).toBeChecked();

    // Editing the address cannot select what the page would not let you tick:
    // a locked verb, a verb with nothing due, a verb with no content, a stranger.
    const forged = [
      ids.escribir,
      ids.vivir,
      ids.caminar,
      ids.hablar,
      "not-a-verb",
    ]
      .map((id) => `verb=${id}`)
      .join("&");
    await page.goto(`${SETUP}?mode=specific&${forged}`);
    await expect(
      preview(page).getByText("Practice 1 new conjugation from 1 verb."),
    ).toBeVisible();
    await expect(verbBox(page, "hablar")).toBeChecked();
    for (const term of ["escribir", "vivir", "caminar"]) {
      await expect(verbBox(page, term)).not.toBeChecked();
      await expect(verbBox(page, term)).toBeDisabled();
    }
    // A selection that cannot be practiced says so, and Start stays unavailable.
    await page.goto(`${SETUP}?mode=specific&verb=${ids.escribir}`);
    await expect(
      preview(page).getByText("The ticked verbs can't be practiced right now."),
    ).toBeVisible();
    await expect(
      preview(page).getByRole("button", { name: "Start session" }),
    ).toBeDisabled();

    // Nonsense in the address is the page's defaults, not an error.
    await page.goto(`${SETUP}?mode=bogus&tense=zzz&type=weird&verb=`);
    await expect(
      page.getByRole("heading", { name: "Where you stand" }),
    ).toBeVisible();
    await expect(mode(/New items/)).toHaveAttribute("aria-current", "page");

    // Dark, then light, with every piece of text readable (code-standards.md:
    // 4.5:1 for text that carries meaning, measured over all of it).
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`${SETUP}?mode=mixed`);
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(
      page.getByRole("heading", { name: "Where you stand" }),
    ).toBeVisible();
    await shot(page, "conjugation-setup-dark");
    expect(await textBelowAA(page, setupRegions(page)), "dark").toEqual([]);

    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`${SETUP}?mode=mixed`);
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    expect(await textBelowAA(page, setupRegions(page)), "light").toEqual([]);

    // A phone: nothing scrolls sideways, in either Mixed or Specific mode.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${SETUP}?mode=mixed`);
    await expect(
      page.getByRole("heading", { name: "Where you stand" }),
    ).toBeVisible();
    await noSidewaysScroll(page);
    await shot(page, "conjugation-setup-mobile");
    await page.goto(`${SETUP}?mode=specific&verb=${ids.hablar}`);
    await expect(verbBox(page, "hablar")).toBeChecked();
    await noSidewaysScroll(page);
    await shot(page, "conjugation-specific-mobile");

    // After all of that, nothing the learner has earned moved.
    expect(await readEarnedProgress(learnerId)).toEqual(earnedBefore);
  });
});
