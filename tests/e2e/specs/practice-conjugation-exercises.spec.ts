import { expect, test, type Locator, type Page } from "@playwright/test";
import { and, asc, eq } from "drizzle-orm";

import {
  practiceSessions,
  userConjugationAnswers,
  userConjugationAttempts,
  userConjugationProgress,
} from "@/db/schema";
import { getConjugationConfig } from "@/domains/curriculum/conjugation";
import {
  HABLAR_FORMS,
  createConjugation,
  createLearnedVerb,
  createLevel,
  createSentenceSet,
  deleteLevelFixture,
  setConjugationProgress,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";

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
 * Spec 28 Units 5–7 — Grammar Practice exercises, against the real signed-in app
 * and the isolated E2E database: the chart, the simple and the complex sentence
 * exercise, the schedule they set, and the summary.
 *
 * What these tests are for: a wrong form comes back until it is typed right, but
 * only the first try counts; leaving halfway keeps the answers and changes
 * nothing; the item's stage and review date change **once**, when the exercise is
 * finished, and by the schedule the owner chose (a clean exercise goes up a stage,
 * a miss goes down one); and what is shown — in words, in both themes, on a
 * phone — says what happened. The learner's verbs, their conjugations, sentences
 * and progress are staged directly (the admin screens have their own specs), in a
 * level of their own that is removed afterwards.
 */

const AUTH = "playwright/.auth/learner.json";
const SETUP = "/practice/conjugation";
const SESSION = `${SETUP}/session`;
const SLOW = { timeout: 60_000 };
const HOUR = 60 * 60 * 1000;
/** What the answer pages leave out of the contrast check, and why: see `practice-conjugation-lessons.spec.ts` (the shared accent helpers are 2.7:1 on the light page; reported on their own). */
const SHARED_ACCENT_HELPERS = {
  selector: '[role="group"][aria-label="Character helpers"]',
};

test.use({ storageState: AUTH });
test.describe.configure({ mode: "serial", timeout: 240_000 });

const COMER_FORMS = {
  yo: "como",
  tu: "comes",
  el: "come",
  nosotros: "comemos",
  ustedes: "comen",
  ellos: "comen",
} as const;

/** Each form by the subject the screen shows for it. */
function bySubject(forms: Record<string, string>): Record<string, string> {
  return {
    yo: forms.yo!,
    tú: forms.tu!,
    "él / ella / usted": forms.el!,
    "nosotros / nosotras": forms.nosotros!,
    ustedes: forms.ustedes!,
    "ellos / ellas": forms.ellos!,
  };
}

type PlannedVerb = {
  term: string;
  forms: Record<string, string>;
  progress: { stage: "stage_1" | "stage_2" | "stage_3"; dueIn: number };
  sentences?: "simple" | "complex";
};

/** Enough other verbs at Familiar 1 to open Grammar Practice (seven in all). */
const FILLER = ["vivir", "beber", "correr", "caminar", "escribir", "abrir"];

let seededLevelId: string | null = null;

async function removeSeed(): Promise<void> {
  const learnerId = await getLearnerId();
  await withE2EDb(async (db) => {
    if (seededLevelId) {
      const levelId = seededLevelId;
      seededLevelId = null;
      // Takes the exercises, their answers, the sentences and the progress with it.
      await deleteLevelFixture(db, levelId);
    }
    await db
      .delete(practiceSessions)
      .where(
        and(
          eq(practiceSessions.userId, learnerId),
          eq(practiceSessions.practiceType, "conjugation"),
        ),
      );
  });
}

/** A learner with seven verbs at Familiar 1: the `plan` ones with content, progress and (where given) sentences, the rest with nothing to practice. */
async function seed(plan: readonly PlannedVerb[]): Promise<void> {
  await removeSeed();
  await resetLearnerItemProgress();
  const userId = await getLearnerId();
  const { languageId } = await getFixtureIds();

  await withE2EDb(async (db) => {
    const level = await createLevel(db, { languageId, unlockedFor: [userId] });
    seededLevelId = level.levelId;
    const verbs = [
      ...plan.map((verb) => verb.term),
      ...FILLER.slice(0, 7 - plan.length),
    ];
    for (const term of verbs) {
      const learningItemId = await createLearnedVerb(db, {
        userId,
        languageId,
        levelId: level.levelId,
        groupId: level.groupId,
        term,
        stage: "familiar_1",
      });
      const planned = plan.find((verb) => verb.term === term);
      if (!planned) continue;
      await createConjugation(db, {
        languageId,
        learningItemId,
        classification: "regular",
        forms: planned.forms,
      });
      if (planned.sentences) {
        await createSentenceSet(db, {
          languageId,
          learningItemId,
          kind: planned.sentences,
          forms: planned.forms,
        });
      }
      await setConjugationProgress(db, {
        userId,
        languageId,
        learningItemId,
        stage: planned.progress.stage,
        nextReviewAt: new Date(Date.now() + planned.progress.dueIn),
      });
    }
  });
}

/** Everything an exercise leaves behind, as the database holds it. */
async function readRecord() {
  const userId = await getLearnerId();
  return withE2EDb(async (db) => {
    const progress = await db
      .select()
      .from(userConjugationProgress)
      .where(eq(userConjugationProgress.userId, userId));
    const attempts = await db
      .select()
      .from(userConjugationAttempts)
      .where(eq(userConjugationAttempts.userId, userId))
      .orderBy(asc(userConjugationAttempts.createdAt));
    const answers = await db
      .select({
        attemptId: userConjugationAnswers.attemptId,
        sequence: userConjugationAnswers.sequence,
        subjectCode: userConjugationAnswers.subjectCode,
        tryNumber: userConjugationAnswers.tryNumber,
        isCorrect: userConjugationAnswers.isCorrect,
      })
      .from(userConjugationAnswers)
      .innerJoin(
        userConjugationAttempts,
        eq(userConjugationAnswers.attemptId, userConjugationAttempts.id),
      )
      .where(eq(userConjugationAttempts.userId, userId))
      .orderBy(asc(userConjugationAnswers.sequence));
    const sessions = await db
      .select()
      .from(practiceSessions)
      .where(
        and(
          eq(practiceSessions.userId, userId),
          eq(practiceSessions.practiceType, "conjugation"),
        ),
      );
    return { progress, attempts, answers, sessions };
  });
}

/** How far a stored date is from `Date.now() + offset`, in minutes. */
function minutesFrom(date: Date | null, offset: number): number {
  return Math.abs((date!.getTime() - (Date.now() + offset)) / 60_000);
}

/* -------------------------------------------------------------------------- */
/* Page helpers                                                               */
/* -------------------------------------------------------------------------- */

const preview = (page: Page) =>
  page.getByRole("region", { name: "Session preview" });
const cell = (page: Page, subject: string) => page.locator(`#chart-${subject}`);
const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check answers" });
const result = (page: Page) =>
  page.getByRole("region", { name: "Exercise result" });
const blank = (page: Page) =>
  page.getByRole("textbox", { name: /^Fill the blank for / });
const feedback = (page: Page) => page.locator("[data-feedback]");

/** Through the setup page, as a learner would: the preview, then Start. */
async function startReviews(page: Page, summary: string): Promise<void> {
  await page.goto(`${SETUP}?mode=review`);
  await expect(preview(page).getByText(summary)).toBeVisible(SLOW);
  await preview(page).getByRole("link", { name: "Start session" }).click();
  await expect(page).toHaveURL(new RegExp(`${SESSION}\\?mode=review$`));
}

/** The subject the sentence is asking about, as the learner reads it. */
async function askedSubject(page: Page): Promise<string> {
  const label = await blank(page).getAttribute("aria-label");
  return /^Fill the blank for ([^:]+):/.exec(label!)![1]!;
}

/**
 * Takes a sentence exercise to its result, typing the right form for each
 * sentence it asks — except the first time it asks about `missSubject`, which is
 * answered wrongly. Returns the subjects in the order they were asked.
 */
async function takeSentences(
  page: Page,
  forms: Record<string, string>,
  missSubject?: string,
): Promise<string[]> {
  const asked: string[] = [];
  let missesLeft = missSubject === undefined ? 0 : 1;
  // Six sentences, plus one more for each that is missed; a bound so an
  // exercise that never ends fails here instead of at the test's time limit.
  for (let turn = 0; turn < 12; turn++) {
    await expect(blank(page).or(result(page))).toBeVisible(SLOW);
    if (await result(page).isVisible()) break;

    const subject = await askedSubject(page);
    asked.push(subject);
    const miss = subject === missSubject && missesLeft > 0;
    if (miss) missesLeft -= 1;
    await blank(page).fill(miss ? "equivocado" : forms[subject]!);
    await blank(page).press("Enter");
    await expect(feedback(page)).toHaveAttribute(
      "data-feedback",
      miss ? "incorrect" : "correct",
    );
    // Moves past the feedback from the keyboard, as a learner would.
    await blank(page).press("Enter");
    await expect(feedback(page)).toHaveCount(0);
  }
  return asked;
}

/** Reads, in both themes, everything on the screen; the shared accent helpers are left out (see above). */
async function expectReadable(page: Page, name: string): Promise<void> {
  const regions: [string, Locator][] = [["screen", page.locator("main")]];
  for (const scheme of ["dark", "light"] as const) {
    await expectScheme(page, scheme);
    expect(
      await textBelowAA(page, regions, SHARED_ACCENT_HELPERS),
      `${name}, ${scheme}`,
    ).toEqual([]);
  }
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

test.beforeEach(async () => {
  await ensureLearnerOnboarded();
});

test.afterAll(async () => {
  await removeSeed();
});

test.describe("Grammar Practice exercises", () => {
  test("a chart: the missed row comes back, only the first try counts, leaving keeps the answers, and the item moves once — when the chart is finished", async ({
    page,
  }) => {
    await seed([
      {
        term: "hablar",
        forms: HABLAR_FORMS,
        progress: { stage: "stage_1", dueIn: -HOUR },
      },
    ]);
    const before = (await readRecord()).progress[0]!;

    await startReviews(page, "Practice 1 review from 1 verb.");

    // ---- The chart, with what it is for ------------------------------------
    await expect(
      page.getByRole("heading", { level: 1, name: "hablar" }),
    ).toBeVisible(SLOW);
    await expect(page.getByText("Exercise 1 of 1")).toBeVisible();
    await expect(
      page.getByText("Present indicative · Stage 1 · Chart"),
    ).toBeVisible();
    await expect(
      page
        .getByRole("list", { name: "Conjugation chart" })
        .getByRole("listitem"),
    ).toHaveCount(6);
    // Nothing is checked until something is typed, and it starts on the first row.
    await expect(checkButton(page)).toBeDisabled();
    await expect(cell(page, "yo")).toBeFocused();

    // Enter walks down the rows and ends on the button: it never submits by itself.
    const rows = getConjugationConfig("es-MX")!.subjects.map(
      (subject) => subject.code as keyof typeof HABLAR_FORMS,
    );
    expect(rows[0]).toBe("yo");
    for (const [index, subject] of rows.entries()) {
      // The first row is answered wrongly, with a form of another tense.
      await cell(page, subject).fill(
        index === 0 ? "hablé" : HABLAR_FORMS[subject],
      );
      await cell(page, subject).press("Enter");
      if (index < rows.length - 1) {
        await expect(cell(page, rows[index + 1]!)).toBeFocused();
      }
    }
    await expect(checkButton(page)).toBeFocused();
    await expect(page.locator('li[data-status="done"]')).toHaveCount(0);

    // ---- Checked: five rows are done, the missed one is asked again --------
    await checkButton(page).click();
    await expect(page.locator('li[data-status="done"]')).toHaveCount(5);
    const missed = page.locator('li[data-subject="yo"][data-status="pending"]');
    await expect(missed).toContainText("You entered “hablé”.");
    await expect(missed).toContainText("Expected “hablo”");
    await expect(cell(page, "yo")).toHaveValue("");
    await expect(cell(page, "yo")).toBeFocused();
    await shot(page, "conjugation-chart-miss");
    await expectReadable(page, "chart with a miss");
    await page.setViewportSize({ width: 390, height: 844 });
    await noSidewaysScroll(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Nothing about the item has moved: it is still due, as it was.
    const midway = await readRecord();
    expect(midway.progress).toEqual([before]);
    expect(midway.attempts).toHaveLength(1);
    expect(midway.attempts[0]!.status).toBe("in_progress");

    // ---- Leaving keeps the answers and changes nothing ---------------------
    await page.getByRole("button", { name: "Exit exercise" }).click();
    const dialog = page.getByRole("dialog", { name: "Leave this exercise?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Leave exercise" }).click();
    await expect(page).toHaveURL(new RegExp(`${SETUP}\\?mode=review$`));
    expect((await readRecord()).progress).toEqual([before]);

    // Back in, it picks up where it stopped: five rows are done, one is waiting.
    await page.goto(`${SESSION}?mode=review`);
    await expect(page.locator('li[data-status="done"]')).toHaveCount(5, SLOW);
    await expect(missed).toContainText("Expected “hablo”");

    // ---- The missed row, typed right: the exercise is finished -------------
    await cell(page, "yo").fill(HABLAR_FORMS.yo);
    await checkButton(page).click();
    await expect(result(page)).toBeVisible(SLOW);
    await expect(
      result(page).getByRole("heading", { name: "Exercise finished" }),
    ).toBeVisible();
    // The first try is what counted, so one miss is a miss — even though it was corrected.
    await expect(result(page)).toContainText("5 of 6 right on the first try.");
    await expect(result(page)).toContainText(
      "Staying at Stage 1 · Chart. Next review in 4 hours.",
    );
    await expect(result(page)).toContainText("Worth another look");
    await expect(result(page)).toContainText("“hablé”");
    await shot(page, "conjugation-chart-result");
    await expectReadable(page, "chart result");

    // The stage and the date changed now, once: a miss at Stage 1 is Stage 1 in four hours.
    const finished = await readRecord();
    expect(finished.progress).toHaveLength(1);
    expect(finished.progress[0]).toMatchObject({ stage: "stage_1" });
    expect(
      minutesFrom(finished.progress[0]!.nextReviewAt, 4 * HOUR),
    ).toBeLessThan(5);
    expect(finished.attempts).toHaveLength(1);
    expect(finished.attempts[0]).toMatchObject({
      kind: "chart",
      status: "finished",
      isClean: false,
      isSupplemental: false,
      stageBefore: "stage_1",
      stageAfter: "stage_1",
    });
    // Every try was kept: the first try of the missed row is the one that counted.
    expect(finished.answers).toHaveLength(7);
    expect(
      finished.answers
        .filter((answer) => answer.subjectCode === "yo")
        .map((answer) => [answer.tryNumber, answer.isCorrect]),
    ).toEqual([
      [1, false],
      [2, true],
    ]);

    // ---- The summary -------------------------------------------------------
    await page.getByRole("button", { name: "See summary" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Session complete" }),
    ).toBeVisible();
    await expect(page.getByText("1 exercise finished.")).toBeVisible();
    await expect(
      page.getByText("Clean runs", { exact: true }).locator(".."),
    ).toContainText("0 of 1");
    await expect(
      page.getByText("Right first time", { exact: true }).locator(".."),
    ).toContainText("83%");
    await expect(
      page
        .getByRole("list", { name: "Exercises in this session" })
        .getByRole("listitem"),
    ).toContainText("hablar");
    await shot(page, "conjugation-session-summary");
    await expectReadable(page, "summary");
    // The session is logged once, when its summary is reached.
    await expect.poll(async () => (await readRecord()).sessions.length).toBe(1);
    await expect(
      page.getByRole("link", { name: "Back to Grammar Practice" }),
    ).toHaveAttribute("href", `${SETUP}?mode=review`);
  });

  test("sentences: a miss in a simple exercise sends the item back to Stage 1, and a clean complex exercise masters it", async ({
    page,
  }) => {
    await seed([
      // Oldest due first: this one is practiced first.
      {
        term: "hablar",
        forms: HABLAR_FORMS,
        progress: { stage: "stage_2", dueIn: -2 * HOUR },
        sentences: "simple",
      },
      {
        term: "comer",
        forms: COMER_FORMS,
        progress: { stage: "stage_3", dueIn: -HOUR },
        sentences: "complex",
      },
    ]);

    await startReviews(page, "Practice 2 reviews from 2 verbs.");

    // ---- Stage 2: six simple sentences, each with its translation ---------
    await expect(
      page.getByRole("heading", { level: 1, name: "hablar" }),
    ).toBeVisible(SLOW);
    await expect(page.getByText("Exercise 1 of 2")).toBeVisible();
    await expect(
      page.getByText("Present indicative · Stage 2 · Simple sentences"),
    ).toBeVisible();
    await expect(page.getByText("0 / 6 sentences")).toBeVisible();
    await expect(blank(page)).toBeFocused();
    // The infinitive is in brackets, and a simple sentence shows what it means.
    await expect(page.getByText("(hablar)")).toBeVisible();
    await expect(page.getByText("Translation:")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Show translation" }),
    ).toHaveCount(0);

    // An empty submission does nothing and shows no error.
    await blank(page).press("Enter");
    await expect(feedback(page)).toHaveCount(0);

    const first = await askedSubject(page);
    await blank(page).fill("hablaba");
    await blank(page).press("Enter");
    await expect(feedback(page)).toHaveAttribute("data-feedback", "incorrect");
    await expect(feedback(page)).toContainText("Not quite");
    await expect(feedback(page)).toContainText("hablaba");
    await expect(feedback(page)).toContainText(bySubject(HABLAR_FORMS)[first]!);
    await shot(page, "conjugation-sentence-wrong");
    await expectReadable(page, "sentence feedback");
    await page.setViewportSize({ width: 390, height: 844 });
    await noSidewaysScroll(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await blank(page).press("Enter");
    await expect(feedback(page)).toHaveCount(0);

    // The rest right; the one missed comes back before the end.
    const rest = await takeSentences(page, bySubject(HABLAR_FORMS));
    expect([first, ...rest]).toHaveLength(7);
    expect(
      [first, ...rest].filter((subject) => subject === first),
    ).toHaveLength(2);

    await expect(result(page)).toBeVisible(SLOW);
    // One first-try miss makes it unclean — which drops the item a stage.
    await expect(result(page)).toContainText("5 of 6 right on the first try.");
    await expect(result(page)).toContainText(
      "Back to Stage 1 · Chart. Next review in 4 hours.",
    );
    await page.getByRole("button", { name: "Next exercise" }).click();

    // ---- Stage 3: complex sentences, the translation behind a button --------
    await expect(
      page.getByRole("heading", { level: 1, name: "comer" }),
    ).toBeVisible(SLOW);
    await expect(page.getByText("Exercise 2 of 2")).toBeVisible();
    await expect(
      page.getByText("Present indicative · Stage 3 · Complex sentences"),
    ).toBeVisible();
    await expect(page.getByText("Translation:")).toHaveCount(0);
    await page.getByRole("button", { name: "Show translation" }).click();
    await expect(page.getByText("Translation:")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Show translation" }),
    ).toHaveCount(0);

    // A clean run: all six right the first time.
    await takeSentences(page, bySubject(COMER_FORMS));
    await expect(result(page)).toBeVisible(SLOW);
    await expect(
      result(page).getByRole("heading", { name: "Clean run!" }),
    ).toBeVisible();
    await expect(result(page)).toContainText("6 of 6 right on the first try.");
    await expect(result(page)).toContainText("Mastered!");
    await shot(page, "conjugation-sentence-mastered");
    await expectReadable(page, "mastered result");

    // Each item moved once, by its own exercise.
    const finished = await readRecord();
    const byKind = new Map(
      finished.attempts.map((attempt) => [attempt.kind, attempt]),
    );
    expect(byKind.get("simple")).toMatchObject({
      status: "finished",
      isClean: false,
      stageBefore: "stage_2",
      stageAfter: "stage_1",
    });
    expect(byKind.get("complex")).toMatchObject({
      status: "finished",
      isClean: true,
      stageBefore: "stage_3",
      stageAfter: "mastered",
    });
    const stages = finished.progress.map((row) => row.stage).sort();
    expect(stages).toEqual(["mastered", "stage_1"]);
    const hablar = finished.progress.find((row) => row.stage === "stage_1")!;
    expect(minutesFrom(hablar.nextReviewAt, 4 * HOUR)).toBeLessThan(5);
    // Mastered is permanent: it is never due again.
    const comer = finished.progress.find((row) => row.stage === "mastered")!;
    expect(comer.nextReviewAt).toBeNull();

    // ---- The summary counts both -------------------------------------------
    await page.getByRole("button", { name: "See summary" }).click();
    await expect(page.getByText("2 exercises finished.")).toBeVisible();
    await expect(
      page.getByText("Clean runs", { exact: true }).locator(".."),
    ).toContainText("1 of 2");
    // 5 + 6 right the first time, of 12.
    await expect(
      page.getByText("Right first time", { exact: true }).locator(".."),
    ).toContainText("92%");
    await expectReadable(page, "two-exercise summary");
  });
});
