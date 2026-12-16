import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  getConjugationConfig,
  type ConjugationLessonIdentity,
} from "@/domains/curriculum/conjugation";
import type {
  ConjugationSetupParams,
  ConjugationSetupView,
} from "@/domains/practice/conjugation";
import {
  buildConjugationSetupView,
  type ConjugationSetupInput,
} from "@/domains/practice/conjugation/conjugation-setup-view";
import type { SrsStage } from "@/domains/srs";

import { ConjugationSetup } from "./conjugation-setup";

const NOW = new Date("2026-10-20T12:00:00.000Z");
const PAST = new Date("2026-10-19T12:00:00.000Z");
const IN_THREE_DAYS = new Date("2026-10-23T12:00:00.000Z");
const PRESENT = "present_indicative";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const DEFAULT_PARAMS: ConjugationSetupParams = {
  mode: "new",
  tense: "all",
  type: "all",
  verbIds: [],
};

/** hablar new, comer due, vivir scheduled, beber mastered (irregular), caminar no content, escribir locked, correr never learned. */
const VERBS: readonly (readonly [string, SrsStage | null])[] = [
  ["hablar", "familiar_1"],
  ["comer", "familiar_2"],
  ["vivir", "master"],
  ["beber", "intermediate"],
  ["caminar", "familiar_1"],
  ["escribir", "beginner_2"],
  ["correr", null],
];

const sharedLesson = (groupCode: string): ConjugationLessonIdentity => ({
  lessonId: `lesson-shared-${groupCode}`,
  kind: "shared",
  tenseCode: PRESENT,
  groupCode,
  learningItemId: null,
});

/** Every lesson these verbs need, published; beber is irregular and has its own. */
const PUBLISHED_LESSONS: ConjugationLessonIdentity[] = [
  sharedLesson("ar"),
  sharedLesson("er"),
  sharedLesson("ir"),
  {
    lessonId: "lesson-irregular-beber",
    kind: "irregular",
    tenseCode: PRESENT,
    groupCode: null,
    learningItemId: id(4),
  },
];

function view(
  params: Partial<ConjugationSetupParams> = {},
  overrides: Partial<ConjugationSetupInput> = {},
): ConjugationSetupView {
  return buildConjugationSetupView({
    config: getConjugationConfig("es-MX")!,
    unlock: { qualifyingVerbCount: 7, requiredVerbCount: 7, isUnlocked: true },
    isVerbListTruncated: false,
    now: NOW,
    verbs: VERBS.map(([infinitive, stage], index) => ({
      learningItemId: id(index + 1),
      infinitive,
      meaning: `to ${infinitive}`,
      levelNumber: 1,
      highestSrsStageReached: stage,
    })),
    content: [
      { learningItemId: id(1), tenseCode: PRESENT, classification: "regular" },
      { learningItemId: id(2), tenseCode: PRESENT, classification: "regular" },
      { learningItemId: id(3), tenseCode: PRESENT, classification: "regular" },
      {
        learningItemId: id(4),
        tenseCode: PRESENT,
        classification: "irregular",
      },
    ],
    progress: [
      {
        learningItemId: id(2),
        tenseCode: PRESENT,
        stage: "stage_2",
        nextReviewAt: PAST,
      },
      {
        learningItemId: id(3),
        tenseCode: PRESENT,
        stage: "stage_1",
        nextReviewAt: IN_THREE_DAYS,
      },
      {
        learningItemId: id(4),
        tenseCode: PRESENT,
        stage: "mastered",
        nextReviewAt: null,
      },
    ],
    lessons: { published: PUBLISHED_LESSONS, completed: [] },
    // Stage 2 is practiced with simple sentences; without a published set the
    // due item would wait instead of being reviewable.
    sentenceSets: [
      { learningItemId: id(2), tenseCode: PRESENT, kind: "simple" },
    ],
    params: { ...DEFAULT_PARAMS, ...params },
    ...overrides,
  });
}

function renderSetup(
  params: Partial<ConjugationSetupParams> = {},
  overrides: Partial<ConjugationSetupInput> = {},
) {
  return render(<ConjugationSetup view={view(params, overrides)} />);
}

const row = (infinitive: string) =>
  screen
    .getByRole("list", { name: `${infinitive} conjugations` })
    .closest("li")!;

describe("ConjugationSetup — locked (spec 28 §5.1)", () => {
  const renderLocked = (qualifyingVerbCount: number) =>
    render(
      <ConjugationSetup
        view={{
          status: "locked",
          unlock: {
            qualifyingVerbCount,
            requiredVerbCount: 7,
            isUnlocked: false,
          },
        }}
      />,
    );

  it("says it is locked, what unlocks it, and the progress toward it", () => {
    renderLocked(4);

    expect(
      screen.getByRole("heading", { name: "Grammar conjugations — Locked" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Reach Familiar 1 with seven verbs to unlock conjugation practice.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("4 / 7 verbs")).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: "4 of 7 verbs" }),
    ).toBeInTheDocument();
  });

  it("offers ways to make progress and a way back, and nothing to practice", () => {
    renderLocked(0);

    expect(screen.getByRole("link", { name: "Start lessons" })).toHaveAttribute(
      "href",
      "/lessons",
    );
    expect(screen.getByRole("link", { name: "Do reviews" })).toHaveAttribute(
      "href",
      "/reviews",
    );
    expect(
      screen.getByRole("link", { name: "Back to Practice" }),
    ).toHaveAttribute("href", "/practice");
    expect(
      screen.queryByRole("list", { name: "Your verbs" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Session preview")).not.toBeInTheDocument();
  });

  it("promises persistence only for what the rule guarantees: later reviews", () => {
    renderLocked(2);

    expect(
      screen.getByText(/stays open even if a later review moves a verb back/),
    ).toBeInTheDocument();
  });
});

describe("ConjugationSetup — language without conjugation", () => {
  it("says so plainly and links back", () => {
    render(<ConjugationSetup view={{ status: "unsupported_language" }} />);

    expect(
      screen.getByRole("heading", {
        name: "Not available for this language yet",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Practice" }),
    ).toBeInTheDocument();
  });
});

describe("ConjugationSetup — overview (spec 28 §7.1)", () => {
  it("keeps vocabulary eligibility apart from conjugation progress", () => {
    renderSetup();

    expect(screen.getByText("Vocabulary eligibility")).toBeInTheDocument();
    expect(screen.getByText("5 of 7 verbs")).toBeInTheDocument();
    expect(screen.getByText("Conjugation progress")).toBeInTheDocument();
  });

  it("counts new, review, scheduled, mastered and locked items", () => {
    renderSetup();

    const overview = screen.getByRole("region", { name: "Where you stand" });
    const stat = (label: string) =>
      within(overview).getByText(label, { selector: "span" }).closest("div")!;

    expect(within(stat("New")).getByText("1")).toBeInTheDocument();
    expect(within(stat("Review due")).getByText("1")).toBeInTheDocument();
    expect(within(stat("Scheduled")).getByText("1")).toBeInTheDocument();
    expect(within(stat("Mastered")).getByText("1")).toBeInTheDocument();
    expect(within(stat("Locked")).getByText("2")).toBeInTheDocument();
  });

  it("shows overall progress and the available tenses", () => {
    renderSetup();

    expect(
      screen.getByRole("progressbar", { name: "1 of 4 conjugations mastered" }),
    ).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Available tenses" })).getByText(
        "Present indicative",
      ),
    ).toBeInTheDocument();
  });

  it("says there is nothing to measure yet, instead of a 0% bar, when no content exists", () => {
    renderSetup({}, { content: [], progress: [] });

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      screen.getByText(/No conjugation practice is available yet/),
    ).toBeInTheDocument();
  });

  it("is honest when the verb list was cut short", () => {
    renderSetup({}, { isVerbListTruncated: true });

    expect(
      screen.getByText(/You have more verbs than are listed here/),
    ).toBeInTheDocument();
  });
});

describe("ConjugationSetup — verbs and states", () => {
  it("gives every state its own words, never color alone (spec 28 §20)", () => {
    renderSetup();

    const labelIn = (infinitive: string, label: string) =>
      expect(within(row(infinitive)).getByText(label)).toBeInTheDocument();

    labelIn("hablar", "New");
    labelIn("comer", "Review due");
    labelIn("vivir", "Scheduled");
    labelIn("beber", "Mastered");
    labelIn("caminar", "No content yet");
    labelIn("escribir", "Locked");
    labelIn("correr", "Locked");
  });

  it("shows regular or irregular, the stage, and the next review where they apply", () => {
    renderSetup();

    expect(within(row("beber")).getByText("Irregular")).toBeInTheDocument();
    expect(within(row("hablar")).getByText("Regular")).toBeInTheDocument();
    expect(
      within(row("comer")).getByText("Stage 2 · Simple sentences"),
    ).toBeInTheDocument();
    expect(
      within(row("vivir")).getByText("Next review in 3 days"),
    ).toBeInTheDocument();
    // No classification is claimed where there is no content.
    expect(
      within(row("caminar")).queryByText("Regular"),
    ).not.toBeInTheDocument();
  });

  it("says what unlocks a locked verb", () => {
    renderSetup();

    expect(
      within(row("escribir")).getByText(
        "Reach Familiar 1 to unlock it. Highest so far: Beginner 2.",
      ),
    ).toBeInTheDocument();
    expect(
      within(row("correr")).getByText(
        "Learn this word, then reach Familiar 1 to unlock it.",
      ),
    ).toBeInTheDocument();
  });

  it("shows no checkboxes outside Specific mode", () => {
    renderSetup({ mode: "mixed" });

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Update selection" }),
    ).not.toBeInTheDocument();
  });
});

describe("ConjugationSetup — Specific mode", () => {
  const specific = (verbIds: string[] = []) =>
    renderSetup({ mode: "specific", verbIds });

  const checkbox = (infinitive: string) =>
    screen.getByRole("checkbox", { name: new RegExp(`^${infinitive}\\b`) });

  it("lets only verbs with something to practice be ticked; locked and unavailable ones are disabled", () => {
    specific();

    for (const enabled of ["hablar", "comer", "beber"]) {
      expect(checkbox(enabled)).toBeEnabled();
    }
    for (const disabled of ["vivir", "caminar", "escribir", "correr"]) {
      expect(checkbox(disabled)).toBeDisabled();
    }
  });

  it("reflects the ticked verbs from the URL", () => {
    specific([id(1), id(3), id(6)]);

    expect(checkbox("hablar")).toBeChecked();
    expect(checkbox("comer")).not.toBeChecked();
    // Scheduled and locked verbs cannot be ticked, so a stale tick is not shown.
    expect(checkbox("vivir")).not.toBeChecked();
    expect(checkbox("escribir")).not.toBeChecked();
  });

  it("submits ticked verbs by GET to the setup route, keeping mode and filters", () => {
    renderSetup({ mode: "specific", type: "regular" });

    const form = screen
      .getByRole("button", { name: "Update selection" })
      .closest("form")!;
    expect(form).toHaveAttribute("action", "/practice/conjugation");
    expect(form.querySelector('input[name="mode"]')).toHaveAttribute(
      "value",
      "specific",
    );
    expect(form.querySelector('input[name="type"]')).toHaveAttribute(
      "value",
      "regular",
    );
    expect(form.querySelector('input[name="tense"]')).toBeNull();
    for (const box of within(form).getAllByRole("checkbox")) {
      expect(box).toHaveAttribute("name", "verb");
    }
  });

  it("keeps the boxes telling the same story as the preview when the address changes under them (Back, Forward)", async () => {
    // A checkbox the learner has touched keeps what they did to it, not the
    // new `defaultChecked`. Going Back to an address with no ticked verbs left
    // `hablar` ticked beside a preview that said nothing was selected.
    const user = userEvent.setup();
    const { rerender } = render(
      <ConjugationSetup view={view({ mode: "specific", verbIds: [] })} />,
    );
    const hablar = () => screen.getByRole("checkbox", { name: /^hablar\b/ });
    const beber = () => screen.getByRole("checkbox", { name: /^beber\b/ });

    await user.click(hablar());
    expect(hablar()).toBeChecked();

    // "Update selection": the server's answer is the ticked verbs.
    rerender(
      <ConjugationSetup
        view={view({ mode: "specific", verbIds: [id(1), id(4)] })}
      />,
    );
    expect(hablar()).toBeChecked();
    expect(beber()).toBeChecked();

    // Back: the address no longer carries them.
    rerender(
      <ConjugationSetup view={view({ mode: "specific", verbIds: [] })} />,
    );
    expect(hablar()).not.toBeChecked();
    expect(beber()).not.toBeChecked();
    expect(
      within(screen.getByRole("region", { name: "Session preview" })).getByText(
        "Tick the verbs you want to practice, then update the selection.",
      ),
    ).toBeInTheDocument();

    // Forward again.
    rerender(
      <ConjugationSetup
        view={view({ mode: "specific", verbIds: [id(1), id(4)] })}
      />,
    );
    expect(hablar()).toBeChecked();
    expect(beber()).toBeChecked();
  });

  it("previews only the ticked verbs", () => {
    specific([id(1), id(2)]);

    const preview = screen.getByRole("region", { name: "Session preview" });
    expect(
      within(preview).getByText(
        /^Practice 1 new conjugation and 1 review from 2 verbs\./,
      ),
    ).toBeInTheDocument();
  });
});

describe("ConjugationSetup — controls", () => {
  it("marks the active mode and gives each a count and a link", () => {
    renderSetup({ mode: "mixed" });

    const nav = screen.getByRole("navigation", { name: "Session mode" });
    expect(
      within(nav).getByRole("link", { name: /Mixed practice/ }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: /New items/ }),
    ).not.toHaveAttribute("aria-current");
    expect(
      within(nav).getByRole("link", { name: /Mixed practice/ }),
    ).toHaveAttribute("href", "/practice/conjugation?mode=mixed");
    expect(within(nav).getAllByLabelText(/available$/)).toHaveLength(4);
    expect(
      screen.getByText("New items and reviews together."),
    ).toBeInTheDocument();
  });

  it("offers the three verb types, marking the active one", () => {
    renderSetup({ type: "irregular" });

    const nav = screen.getByRole("navigation", { name: "Verb type" });
    expect(
      within(nav).getByRole("link", { name: "Irregular verbs" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: "All verb types" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("offers no tense filter while there is only one tense", () => {
    renderSetup();

    expect(
      screen.queryByRole("navigation", { name: "Tense" }),
    ).not.toBeInTheDocument();
  });
});

describe("ConjugationSetup — session preview", () => {
  it("states what the session would contain and links Start to the session when a lesson is ahead", () => {
    renderSetup({ mode: "mixed" });

    const preview = screen.getByRole("region", { name: "Session preview" });
    expect(
      within(preview).getByText(
        "Practice 1 new conjugation and 1 review from 2 verbs. You'll begin with a short lesson that ends with a quiz.",
      ),
    ).toBeInTheDocument();
    const start = within(preview).getByRole("link", { name: "Start session" });
    expect(start).toHaveAttribute(
      "href",
      "/practice/conjugation/session?mode=mixed",
    );
    expect(
      within(preview).queryByRole("button", { name: "Start session" }),
    ).not.toBeInTheDocument();
  });

  it("keeps Start open once every lesson is done, leading on to the practice", () => {
    renderSetup(
      { mode: "mixed" },
      {
        lessons: {
          published: PUBLISHED_LESSONS,
          completed: [sharedLesson("ar")],
        },
      },
    );

    const preview = screen.getByRole("region", { name: "Session preview" });
    expect(
      within(preview).getByText(
        "Practice 1 new conjugation and 1 review from 2 verbs.",
      ),
    ).toBeInTheDocument();
    expect(within(preview).queryByText(/lesson/)).not.toBeInTheDocument();
    expect(
      within(preview).getByRole("link", { name: "Start session" }),
    ).toHaveAttribute("href", "/practice/conjugation/session?mode=mixed");
  });

  it("opens Start for reviews, which have their exercise but no lesson", () => {
    renderSetup({ mode: "review" });

    const preview = screen.getByRole("region", { name: "Session preview" });
    expect(
      within(preview).getByRole("link", { name: "Start session" }),
    ).toHaveAttribute("href", "/practice/conjugation/session?mode=review");
    expect(
      within(preview).queryByRole("button", { name: "Start session" }),
    ).not.toBeInTheDocument();
  });

  it("disables Start with the reason when the pool has nothing to practice with", () => {
    // Mastered items, practiced with sentences nobody has written yet.
    renderSetup({ mode: "mastered", exercise: "complex" });

    const preview = screen.getByRole("region", { name: "Session preview" });
    const start = within(preview).getByRole("button", {
      name: "Start session",
    });
    expect(start).toBeDisabled();
    expect(
      within(preview).getByText(
        "There is nothing to practice with these settings yet.",
      ),
    ).toBeInTheDocument();
    expect(start).toHaveAttribute(
      "aria-describedby",
      "conjugation-start-reason",
    );
    expect(
      within(preview).queryByRole("link", { name: "Start session" }),
    ).not.toBeInTheDocument();
  });

  it("tells a new item's lesson apart in the verb list", () => {
    renderSetup(
      {},
      {
        lessons: {
          published: PUBLISHED_LESSONS,
          completed: [sharedLesson("er")],
        },
      },
    );

    expect(within(row("hablar")).getByText("Lesson first")).toBeInTheDocument();
    // Comer is a review (in the progression): its lesson is not its story.
    expect(within(row("comer")).queryByText(/^Lesson/)).not.toBeInTheDocument();
  });

  it("lists completed lessons to read again, and nothing when there are none", () => {
    const { unmount } = renderSetup();
    expect(
      screen.queryByRole("region", { name: "Your lessons" }),
    ).not.toBeInTheDocument();
    unmount();

    renderSetup(
      {},
      {
        lessons: {
          published: PUBLISHED_LESSONS,
          completed: [sharedLesson("ar")],
        },
      },
    );
    const lessons = screen.getByRole("region", { name: "Your lessons" });
    expect(
      within(lessons).getByRole("link", {
        name: "Regular -AR verbs · Present indicative",
      }),
    ).toHaveAttribute(
      "href",
      "/practice/conjugation/lessons/ar?tense=present_indicative",
    );
  });

  it("explains an empty preview", () => {
    renderSetup({ mode: "review", type: "irregular" });

    const preview = screen.getByRole("region", { name: "Session preview" });
    expect(
      within(preview).getByText(/No conjugation reviews are due right now/),
    ).toBeInTheDocument();
    expect(
      within(preview).getByText(
        "There is nothing to practice with these settings.",
      ),
    ).toBeInTheDocument();
  });
});

describe("ConjugationSetup — empty states", () => {
  it("says no verbs match, with a way to clear the filters", () => {
    renderSetup(
      { type: "irregular" },
      {
        content: [
          {
            learningItemId: id(1),
            tenseCode: PRESENT,
            classification: "regular",
          },
        ],
        progress: [],
      },
    );

    expect(
      screen.getByText("No verbs match these filters."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/practice/conjugation",
    );
  });

  it("says there are no verbs at all, rather than that none match", () => {
    renderSetup({}, { verbs: [], content: [], progress: [] });

    expect(
      screen.getByText("No verbs found in your unlocked levels yet."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("No verbs match these filters."),
    ).not.toBeInTheDocument();
  });
});

describe("ConjugationSetup — practice sessions (spec 28 Unit 5)", () => {
  it("tells an item waiting for content apart in words — never as locked — and keeps its stage", () => {
    renderSetup({ mode: "review" }, { sentenceSets: [] });

    const waiting = within(row("comer"));
    expect(waiting.getByText("Content not available yet")).toBeInTheDocument();
    expect(waiting.queryByText("Locked")).not.toBeInTheDocument();
    expect(waiting.getByText("Stage 2 · Simple sentences")).toBeInTheDocument();

    const overview = screen.getByRole("region", { name: "Where you stand" });
    expect(
      within(overview).getByText("Content not available yet"),
    ).toBeInTheDocument();
  });

  it("shows no waiting count when nothing is waiting", () => {
    renderSetup();

    const overview = screen.getByRole("region", { name: "Where you stand" });
    expect(
      within(overview).queryByText("Content not available yet"),
    ).not.toBeInTheDocument();
  });

  it("offers the session sizes, and what Mastered items are practiced with where they can be chosen", () => {
    renderSetup({ mode: "mastered" });

    const size = screen.getByRole("navigation", { name: "Session size" });
    expect(
      within(size).getByRole("link", { name: "10 items" }),
    ).toHaveAttribute("aria-current", "page");
    expect(within(size).getByRole("link", { name: "5 items" })).toHaveAttribute(
      "href",
      "/practice/conjugation?mode=mastered&size=5",
    );
    const exercise = screen.getByRole("navigation", {
      name: "Practice mastered items with",
    });
    expect(
      within(exercise).getByRole("link", { name: "Chart" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(exercise).getByRole("link", { name: "All three" }),
    ).toHaveAttribute(
      "href",
      "/practice/conjugation?mode=mastered&exercise=all",
    );
  });

  it("leaves out the Mastered choice where no Mastered item can be practiced", () => {
    renderSetup({ mode: "new" });

    expect(
      screen.getByRole("navigation", { name: "Session size" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", {
        name: "Practice mastered items with",
      }),
    ).not.toBeInTheDocument();
  });

  it("carries the chosen size and exercise through Specific mode's form", () => {
    renderSetup({ mode: "specific", size: 20, exercise: "all" });

    const form = screen
      .getByRole("button", { name: "Update selection" })
      .closest("form")!;
    expect(form.querySelector('input[name="size"]')).toHaveAttribute(
      "value",
      "20",
    );
    expect(form.querySelector('input[name="exercise"]')).toHaveAttribute(
      "value",
      "all",
    );
  });
});
