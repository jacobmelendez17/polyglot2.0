import { expect, test, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";

import {
  userConjugationLessonCompletions,
  userConjugationProgress,
} from "@/db/schema";
import type { ConjugationLessonContent } from "@/domains/curriculum/conjugation";
import {
  HABLAR_FORMS,
  TENER_FORMS,
  createConjugation,
  createIrregularLesson,
  createLearnedVerb,
  createLevel,
  deleteLevelFixture,
} from "@/domains/practice/conjugation/conjugation-test-fixtures";

import { withE2EDb } from "../support/e2e-db";
import { removeLessons, seedSharedLessons } from "../support/e2e-lessons";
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
 * Spec 28 Unit 4 — taking a Grammar Practice lesson, against the real signed-in
 * app and the isolated E2E database.
 *
 * What these tests are for: a learner is taught the lessons their new verbs need
 * (one shared lesson per regular ending, one of its own for an irregular verb)
 * and quizzed by typing each form; a wrong answer is told plainly and the form
 * comes back until it is right; **nothing is recorded until the quiz is finished**
 * — leaving, or reloading, leaves no trace — and a finished lesson is recorded
 * exactly once, moves the setup page on, and can be read again, lesson only. A
 * lesson the learner has not taken, or cannot reach, is a 404 and not a
 * different answer. Every screen reads clearly in both themes and fits a phone.
 *
 * The learner's verbs, their conjugations and the lessons are staged directly
 * (the admin screens have their own specs), in a level of their own that is
 * removed afterwards.
 */

const AUTH = "playwright/.auth/learner.json";
const SETUP = "/practice/conjugation";
const SESSION = `${SETUP}/session`;
const TENSE = "present_indicative";
/** For the first visit to a route, which a dev server compiles on demand (observed up to a minute). */
const SLOW = { timeout: 60_000 };
/**
 * What the quiz's contrast check leaves out, and why — nothing else. The accent
 * helpers are the app's shared `AccentHelpers` (the reviews and the vocabulary
 * lessons use it too, unchanged): their glyphs are `--text-muted`, which is
 * 2.7:1 on the light page, a palette token the owner has been asked about
 * (progress-tracker.md, Open Questions). This unit does not choose that color
 * and a check on it here would fail for a reason outside the unit, so it is
 * reported on its own rather than worked around — and the rest of the screen is
 * still measured. Drop this once the token is fixed.
 */
const SHARED_ACCENT_HELPERS = {
  selector: '[role="group"][aria-label="Character helpers"]',
};

test.use({ storageState: AUTH });
// Several screens, a lesson each, against a database over the network.
test.describe.configure({ mode: "serial", timeout: 240_000 });

const AR_LESSON = "Regular -AR verbs · Present indicative";
const TENER_LESSON = "tener (irregular) · Present indicative";

const AR_CONTENT: ConjugationLessonContent = {
  tenseUsage: "Use the present for what is true now, and for habits.",
  explanation:
    "Drop -ar from the infinitive, then add the ending that matches the subject.",
  examples: [
    {
      sentence: "Yo hablo con mi madre.",
      translation: "I talk with my mother.",
    },
  ],
  commonMistakes: ["Keeping the -ar before the ending."],
  usageNotes: ["Spanish often drops the subject pronoun."],
  stemChanges: null,
  spellingChanges: null,
  irregularEndings: null,
  similarPatterns: null,
};

const TENER_CONTENT: ConjugationLessonContent = {
  tenseUsage: "Use the present for what is true now, and for habits.",
  explanation:
    "Tener is irregular in the yo form and changes its stem in four.",
  examples: [{ sentence: "Tengo un perro.", translation: "I have a dog." }],
  commonMistakes: [],
  usageNotes: [],
  stemChanges: "The e becomes ie in the tú, él, ustedes and ellos forms.",
  spellingChanges: null,
  irregularEndings: "The yo form takes -go: tengo.",
  similarPatterns: "Venir changes the same way.",
};

/** Each form by the subject the quiz shows for it. */
const HABLAR_BY_SUBJECT: Record<string, string> = {
  yo: HABLAR_FORMS.yo,
  tú: HABLAR_FORMS.tu,
  "él / ella / usted": HABLAR_FORMS.el,
  "nosotros / nosotras": HABLAR_FORMS.nosotros,
  ustedes: HABLAR_FORMS.ustedes,
  "ellos / ellas": HABLAR_FORMS.ellos,
};
const TENER_BY_SUBJECT: Record<string, string> = {
  yo: TENER_FORMS.yo,
  tú: TENER_FORMS.tu,
  "él / ella / usted": TENER_FORMS.el,
  "nosotros / nosotras": TENER_FORMS.nosotros,
  ustedes: TENER_FORMS.ustedes,
  "ellos / ellas": TENER_FORMS.ellos,
};

/** In curriculum order: the two with lessons first, then the five that make seven. */
const TERMS = [
  "hablar",
  "tener",
  "comer",
  "vivir",
  "beber",
  "correr",
  "caminar",
] as const;

let seededLevelId: string | null = null;
let sharedLessonIds: string[] = [];
/** The verbs the seed made, by word: an irregular lesson is addressed by its verb's id. */
let verbIds: Record<string, string> = {};

async function removeSeed(): Promise<void> {
  const lessonIds = sharedLessonIds;
  sharedLessonIds = [];
  if (seededLevelId) {
    const levelId = seededLevelId;
    seededLevelId = null;
    // Takes the verb's own lesson, and every completion of it, with the level.
    await withE2EDb((db) => deleteLevelFixture(db, levelId));
  }
  await removeLessons(lessonIds);
}

/**
 * A learner with one fresh level they have unlocked and `verbCount` verbs at
 * Familiar 1 — seven opens Grammar Practice, fewer leaves it locked. `hablar`
 * (regular) and `tener` (irregular) have published conjugations and the lessons
 * they are taught with; the rest have nothing to practice.
 */
async function seed(verbCount: number = TERMS.length): Promise<void> {
  await removeSeed();
  await resetLearnerItemProgress();
  const userId = await getLearnerId();
  const { languageId } = await getFixtureIds();
  sharedLessonIds = await seedSharedLessons(languageId, ["ar"], {
    content: AR_CONTENT,
  });

  verbIds = await withE2EDb(async (db) => {
    const level = await createLevel(db, { languageId, unlockedFor: [userId] });
    seededLevelId = level.levelId;
    const ids: Record<string, string> = {};
    for (const term of TERMS.slice(0, verbCount)) {
      ids[term] = await createLearnedVerb(db, {
        userId,
        languageId,
        levelId: level.levelId,
        groupId: level.groupId,
        term,
        stage: "familiar_1",
      });
    }
    if (ids.hablar) {
      await createConjugation(db, {
        languageId,
        learningItemId: ids.hablar,
        classification: "regular",
        forms: HABLAR_FORMS,
      });
    }
    if (ids.tener) {
      const tener = await createConjugation(db, {
        languageId,
        learningItemId: ids.tener,
        classification: "irregular",
        forms: TENER_FORMS,
      });
      await createIrregularLesson(db, {
        languageId,
        conjugationId: tener,
        content: TENER_CONTENT,
      });
    }
    return ids;
  });
}

/** What the learner has completed, as the database holds it. */
async function readCompletions() {
  const userId = await getLearnerId();
  return withE2EDb((db) =>
    db
      .select()
      .from(userConjugationLessonCompletions)
      .where(eq(userConjugationLessonCompletions.userId, userId)),
  );
}

async function readConjugationProgress() {
  const userId = await getLearnerId();
  return withE2EDb((db) =>
    db
      .select()
      .from(userConjugationProgress)
      .where(eq(userConjugationProgress.userId, userId)),
  );
}

/* -------------------------------------------------------------------------- */
/* Page helpers                                                               */
/* -------------------------------------------------------------------------- */

const preview = (page: Page) =>
  page.getByRole("region", { name: "Session preview" });
const verbRow = (page: Page, term: string) =>
  page.locator('ul[aria-label="Your verbs"] > li').filter({ hasText: term });
const lessonHeading = (page: Page, title: string) =>
  page.getByRole("heading", { level: 1, name: title });
const complete = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Lesson complete" });
const startQuiz = (page: Page) =>
  page.getByRole("button", { name: "Start quiz" });
/** The form the quiz is asking for. */
const answerBox = (page: Page) =>
  page.getByRole("textbox", { name: /^Conjugated form: / });
const feedback = (page: Page) => page.locator("[data-feedback]");

async function openLesson(page: Page, title: string): Promise<void> {
  await expect(lessonHeading(page, title)).toBeVisible(SLOW);
  await expect(startQuiz(page)).toBeEnabled();
}

/** The subject the quiz is asking about, as the learner reads it. */
async function askedSubject(page: Page): Promise<string> {
  const label = await answerBox(page).getAttribute("aria-label");
  return label!.replace(/^Conjugated form: [^,]+, /, "");
}

/** Types an answer and presses Enter; the feedback is up when this returns. */
async function submit(
  page: Page,
  answer: string,
  kind: "correct" | "incorrect",
): Promise<void> {
  await answerBox(page).fill(answer);
  await answerBox(page).press("Enter");
  await expect(feedback(page)).toHaveAttribute("data-feedback", kind);
}

/** Moves past the feedback from the keyboard, as a learner would. */
async function carryOn(page: Page): Promise<void> {
  await answerBox(page).press("Enter");
  await expect(feedback(page)).toHaveCount(0);
}

/**
 * Takes the quiz to the end, typing the right form for each subject it asks
 * about, and answers the subjects in the order they were asked.
 */
async function takeQuiz(
  page: Page,
  forms: Record<string, string>,
): Promise<string[]> {
  const asked: string[] = [];
  // Six forms, plus one more for each that is missed; a bound so a quiz that
  // never ends fails here instead of at the test's time limit.
  for (let turn = 0; turn < 12; turn++) {
    await expect(answerBox(page).or(complete(page))).toBeVisible(SLOW);
    if (await complete(page).isVisible()) break;

    const subject = await askedSubject(page);
    asked.push(subject);
    await submit(page, forms[subject]!, "correct");
    await carryOn(page);
  }
  return asked;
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

test.describe("Grammar conjugation lessons", () => {
  test("leaving a lesson, or reloading it, records nothing — however far the quiz had got", async ({
    page,
  }) => {
    await seed();

    await page.goto(SETUP);
    await expect(
      preview(page).getByText(
        "You'll begin with 2 short lessons, each ending with a quiz.",
      ),
    ).toBeVisible(SLOW);
    await expect(verbRow(page, "hablar")).toContainText("Lesson first");
    await expect(verbRow(page, "tener")).toContainText("Lesson first");
    await preview(page).getByRole("link", { name: "Start session" }).click();

    // The first lesson is the shared one, taught with the earliest verb.
    await openLesson(page, AR_LESSON);
    await startQuiz(page).click();
    await expect(answerBox(page)).toBeVisible();
    await submit(page, HABLAR_BY_SUBJECT[await askedSubject(page)]!, "correct");
    await carryOn(page);

    // Leaving asks first; "Keep studying" stays exactly where it was.
    await page.getByRole("button", { name: "Exit lesson" }).click();
    const dialog = page.getByRole("dialog", { name: "Exit this lesson?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep studying" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(answerBox(page)).toBeVisible();

    await page.getByRole("button", { name: "Exit lesson" }).click();
    await page
      .getByRole("dialog", { name: "Exit this lesson?" })
      .getByRole("button", { name: "Exit lesson" })
      .click();
    await expect(page).toHaveURL(new RegExp(`${SETUP}$`));
    await expect(
      preview(page).getByText(
        "You'll begin with 2 short lessons, each ending with a quiz.",
      ),
    ).toBeVisible();
    expect(await readCompletions()).toHaveLength(0);

    // A reload mid-quiz discards the unfinished lesson: it starts again, from
    // the reading, and nothing was kept.
    await page.goto(SESSION);
    await openLesson(page, AR_LESSON);
    await startQuiz(page).click();
    await submit(page, HABLAR_BY_SUBJECT[await askedSubject(page)]!, "correct");
    await carryOn(page);
    await page.reload();
    await openLesson(page, AR_LESSON);
    await expect(answerBox(page)).toHaveCount(0);
    expect(await readCompletions()).toHaveLength(0);
    expect(await readConjugationProgress()).toHaveLength(0);
  });

  test("teaches both lessons in turn, quizzes each form until it is right, records each lesson once, and lets the learner read them again", async ({
    page,
  }) => {
    await seed();

    // ---- The setup page leads in ------------------------------------------
    await page.goto(SETUP);
    await preview(page).getByRole("link", { name: "Start session" }).click();
    await expect(page).toHaveURL(new RegExp(`${SESSION}$`));

    // ---- Lesson 1: the shared -AR lesson, taught with hablar --------------
    await openLesson(page, AR_LESSON);
    for (const heading of [
      "When this tense is used",
      "How the endings work",
      "The -AR endings",
      "Example: hablar",
      "Examples",
      "Common mistakes",
      "Usage notes and exceptions",
    ]) {
      await expect(
        page.getByRole("heading", { level: 2, name: heading, exact: true }),
      ).toBeVisible();
    }
    await expect(
      page.getByText("Drop -ar from the infinitive", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "-AR endings" }).getByRole("listitem"),
    ).toHaveCount(6);
    const chart = page.getByRole("list", {
      name: "hablar, Present indicative",
    });
    await expect(chart.getByRole("listitem")).toHaveCount(6);
    await expect(chart).toContainText("hablamos");
    await expect(
      page.getByRole("button", { name: "Start quiz" }),
    ).toBeEnabled();
    // Reading it recorded nothing.
    expect(await readCompletions()).toHaveLength(0);
    await shot(page, "conjugation-lesson-study");

    // Readable in both themes, and on a phone.
    const main = page.locator("main");
    for (const scheme of ["dark", "light"] as const) {
      await expectScheme(page, scheme);
      expect(
        await textBelowAA(page, [["lesson", main]]),
        `lesson, ${scheme}`,
      ).toEqual([]);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await noSidewaysScroll(page);
    await shot(page, "conjugation-lesson-study-mobile");

    // ---- The quiz: every form typed, a wrong one asked again --------------
    await startQuiz(page).click();
    await expect(answerBox(page)).toBeFocused();
    await expect(page.getByText("hablar ·")).toBeVisible();
    await expect(page.getByText("0 / 6 · —")).toBeVisible();
    await noSidewaysScroll(page);

    // The first form is answered wrongly, with a form that is a different tense.
    const slipped = await askedSubject(page);
    await submit(page, "hablé", "incorrect");
    await expect(feedback(page)).toContainText("Not quite");
    await expect(feedback(page)).toContainText("hablé");
    await expect(feedback(page)).toContainText(HABLAR_BY_SUBJECT[slipped]!);
    await shot(page, "conjugation-lesson-wrong");
    for (const scheme of ["dark", "light"] as const) {
      await expectScheme(page, scheme);
      expect(
        await textBelowAA(
          page,
          [["quiz feedback", main]],
          SHARED_ACCENT_HELPERS,
        ),
        `quiz feedback, ${scheme}`,
      ).toEqual([]);
    }
    await noSidewaysScroll(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await carryOn(page);

    // The rest, right. The form that was missed is asked again before the end.
    const rest = await takeQuiz(page, HABLAR_BY_SUBJECT);
    const asked = [slipped, ...rest];
    expect(asked, "six forms and the one asked again").toHaveLength(7);
    expect(asked.filter((subject) => subject === slipped)).toHaveLength(2);
    expect(new Set(asked).size).toBe(6);

    // ---- Recorded once, with what the quiz showed -------------------------
    await expect(complete(page)).toBeVisible(SLOW);
    await expect(page.getByText(AR_LESSON)).toBeVisible();
    // Six right answers in seven.
    await expect(page.getByText("86%")).toBeVisible();
    await expect(
      page.getByText("1 more lesson is waiting in this session."),
    ).toBeVisible();
    await shot(page, "conjugation-lesson-complete");
    expect(
      await textBelowAA(page, [["complete", page.locator("main")]]),
      "complete",
    ).toEqual([]);
    const afterFirst = await readCompletions();
    expect(afterFirst).toHaveLength(1);
    // A lesson is a lesson: it creates no practice progress.
    expect(await readConjugationProgress()).toHaveLength(0);

    // ---- Lesson 2: tener's own lesson, reached by "Next lesson" ------------
    await page.getByRole("link", { name: "Next lesson" }).click();
    await openLesson(page, TENER_LESSON);
    for (const heading of [
      "What makes it irregular",
      "Stem changes",
      "Irregular endings",
      "Similar patterns you already know",
    ]) {
      await expect(
        page.getByRole("heading", { level: 2, name: heading, exact: true }),
      ).toBeVisible();
    }
    // The chart is headed with the verb and its meaning (whatever the fixture's is).
    await expect(
      page.getByRole("heading", { level: 2, name: /^tener — \S/ }),
    ).toBeVisible();
    await expect(
      page.getByText("Differs from the regular pattern").first(),
    ).toBeVisible();
    // The shared lesson's sections do not leak into the verb's own.
    await expect(
      page.getByRole("heading", { level: 2, name: "How the endings work" }),
    ).toHaveCount(0);
    await shot(page, "conjugation-lesson-irregular");

    await startQuiz(page).click();
    const tener = await takeQuiz(page, TENER_BY_SUBJECT);
    expect(tener, "six forms, all right first time").toHaveLength(6);

    await expect(complete(page)).toBeVisible(SLOW);
    await expect(page.getByText(TENER_LESSON)).toBeVisible();
    await expect(page.getByText("100%")).toBeVisible();
    await expect(
      page.getByText("That was the last lesson in this session."),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Next lesson" })).toHaveCount(
      0,
    );
    // What follows the last lesson is the practice it was for.
    await expect(
      page.getByRole("link", { name: "Start practice" }),
    ).toHaveCount(1);
    expect(await readCompletions()).toHaveLength(2);

    // ---- The setup page has moved on ---------------------------------------
    await page.getByRole("link", { name: "Back to Grammar Practice" }).click();
    await expect(page).toHaveURL(new RegExp(`${SETUP}$`));
    // No lesson is left, so what is ahead is each new verb's first chart.
    await expect(
      preview(page).getByText("Practice 2 new conjugations from 2 verbs."),
    ).toBeVisible(SLOW);
    await expect(preview(page).getByText(/short lessons?/)).toHaveCount(0);
    await expect(
      preview(page).getByRole("link", { name: "Start session" }),
    ).toHaveAttribute("href", SESSION);
    await expect(verbRow(page, "hablar")).toContainText("Lesson done");
    await expect(verbRow(page, "tener")).toContainText("Lesson done");

    const lessons = page.getByRole("region", { name: "Your lessons" });
    await expect(lessons.getByRole("link")).toHaveCount(2);

    // ---- A session with no lesson left begins with the practice ------------
    await page.goto(SESSION);
    await expect(page.getByText("Exercise 1 of 2")).toBeVisible(SLOW);
    await expect(
      page.getByRole("heading", { level: 1, name: "hablar" }),
    ).toBeVisible();
    await page.goto(SETUP);
    await expect(page).toHaveURL(new RegExp(`${SETUP}$`));

    // ---- Reading a lesson again: the lesson only, nothing recorded ---------
    await page
      .getByRole("region", { name: "Your lessons" })
      .getByRole("link", { name: AR_LESSON })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`${SETUP}/lessons/ar\\?tense=${TENSE}$`),
    );
    await expect(lessonHeading(page, AR_LESSON)).toBeVisible(SLOW);
    await expect(page.getByText("Lesson you've completed")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "How the endings work" }),
    ).toBeVisible();
    await expect(startQuiz(page)).toHaveCount(0);
    await expect(answerBox(page)).toHaveCount(0);
    await shot(page, "conjugation-lesson-replay");
    for (const scheme of ["dark", "light"] as const) {
      await expectScheme(page, scheme);
      expect(
        await textBelowAA(page, [["replay", page.locator("main")]]),
        `replay, ${scheme}`,
      ).toEqual([]);
    }

    await page.goto(`${SETUP}/lessons/${verbIds.tener}?tense=${TENSE}`);
    await expect(lessonHeading(page, TENER_LESSON)).toBeVisible(SLOW);

    // Reading again changed nothing the learner has earned.
    expect(await readCompletions()).toHaveLength(2);
    expect(await readConjugationProgress()).toHaveLength(0);
  });

  test("a lesson that was not taken, or is not there, is not found — and a locked learner is sent to the page that says why", async ({
    page,
  }) => {
    await seed();

    // Not completed yet: the same answer as a lesson that does not exist, a
    // tense the language lacks, and an address that names nothing. (The page
    // streams, so the status is already 200 when it is found missing; what the
    // learner is shown, and what is not, is the answer.)
    for (const path of [
      `${SETUP}/lessons/ar?tense=${TENSE}`,
      `${SETUP}/lessons/${verbIds.tener}?tense=${TENSE}`,
      `${SETUP}/lessons/er?tense=${TENSE}`,
      `${SETUP}/lessons/ar?tense=not_a_tense`,
      `${SETUP}/lessons/ar`,
      `${SETUP}/lessons/${crypto.randomUUID()}?tense=${TENSE}`,
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { level: 1, name: "Uh oh! Page not found." }),
        path,
      ).toBeVisible(SLOW);
      await expect(startQuiz(page), path).toHaveCount(0);
      await expect(
        page.getByRole("heading", { level: 2, name: "How the endings work" }),
        path,
      ).toHaveCount(0);
    }

    // Six verbs at Familiar 1 is one short: the session is not open, however
    // the learner got to its address.
    await seed(6);
    await page.goto(SESSION);
    await expect(page).toHaveURL(new RegExp(`${SETUP}$`), SLOW);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Grammar conjugations — Locked",
      }),
    ).toBeVisible();
    expect(await readCompletions()).toHaveLength(0);
  });
});
