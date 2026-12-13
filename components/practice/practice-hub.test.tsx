import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { PracticeHub } from "@/components/practice/practice-hub";
import { buildPracticeHubView } from "@/domains/practice";
import type {
  PracticeConjugationFeature,
  PracticeTypeActivity,
} from "@/domains/practice";

const NOW = new Date("2026-09-23T12:00:00.000Z");

function conjugationFeature(
  qualifyingVerbCount: number,
): PracticeConjugationFeature {
  return {
    status: "supported",
    tenseLabels: ["Present indicative"],
    unlock: {
      qualifyingVerbCount,
      requiredVerbCount: 7,
      isUnlocked: qualifyingVerbCount >= 7,
    },
  };
}

function renderHub(
  activity: PracticeTypeActivity[] = [],
  skillFilter: Parameters<typeof PracticeHub>[0]["skillFilter"] = "all",
  conjugation: PracticeConjugationFeature = conjugationFeature(0),
) {
  return render(
    <PracticeHub
      view={buildPracticeHubView(activity, NOW, conjugation)}
      skillFilter={skillFilter}
    />,
  );
}

describe("PracticeHub", () => {
  it("renders the station, all four groves, and both feature cards", () => {
    renderHub();

    expect(
      screen.getByRole("heading", { name: "Today's practice" }),
    ).toBeInTheDocument();
    for (const name of ["Listening", "Speaking", "Reading", "Writing"]) {
      expect(
        screen.getByRole("heading", { level: 2, name }),
      ).toBeInTheDocument();
    }
    expect(screen.getByRole("heading", { name: "Tests" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Grammar conjugations" }),
    ).toBeInTheDocument();
  });

  it("never links to a practice whose route does not exist yet", () => {
    renderHub();

    // Only the skill filter links exist; every unbuilt practice is "Coming soon",
    // and Grammar conjugations is "Locked" for a learner who has not earned it.
    const hubLinks = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(hubLinks.every((href) => href?.startsWith("/practice"))).toBe(true);
    expect(screen.getAllByText("Coming soon").length).toBeGreaterThanOrEqual(6);
  });

  it("states today's total, with an honest empty state", () => {
    const { unmount } = renderHub();

    expect(
      screen.getByText(/nothing practiced yet today/i),
    ).toBeInTheDocument();
    unmount();

    renderHub([
      {
        practiceType: "journal",
        recentSessionCount: 3,
        todaySessionCount: 2,
        lastCompletedAt: NOW,
      },
      {
        practiceType: "conjugation",
        recentSessionCount: 1,
        todaySessionCount: 1,
        lastCompletedAt: NOW,
      },
    ]);

    // Conjugation counts toward today's total, though it is in no grove.
    expect(screen.getByText("3 sessions so far today.")).toBeInTheDocument();
  });

  it("shows a learner's real history and an honest empty state", () => {
    renderHub([
      {
        practiceType: "sentences",
        recentSessionCount: 4,
        todaySessionCount: 0,
        lastCompletedAt: new Date("2026-09-21T12:00:00.000Z"),
      },
    ]);

    const writing = screen.getByRole("region", { name: "Writing" });
    expect(within(writing).getByText("2 days ago")).toBeInTheDocument();
    expect(
      within(writing).getByLabelText("4 sessions in the last 7 days"),
    ).toBeInTheDocument();
    // Journal was never practiced.
    expect(within(writing).getByText("Not tried yet")).toBeInTheDocument();
    const listening = screen.getByRole("region", { name: "Listening" });
    expect(
      within(listening).getByLabelText("0 sessions in the last 7 days"),
    ).toBeInTheDocument();
  });

  it("marks the active skill in the filter and shows only that grove", () => {
    renderHub([], "reading");

    const filter = screen.getByRole("navigation", { name: "Filter by skill" });
    expect(
      within(filter).getByRole("link", { name: /reading/i }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(filter).getByRole("link", { name: /^all/i }),
    ).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("region", { name: "Reading" })).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Writing" }),
    ).not.toBeInTheDocument();
  });

  it("labels each filter with how many practices it holds", () => {
    renderHub();

    const filter = screen.getByRole("navigation", { name: "Filter by skill" });
    expect(within(filter).getByLabelText("2 practices")).toBeInTheDocument();
  });
});

describe("PracticeHub — Grammar conjugations card (spec 28 §5.1)", () => {
  const card = () =>
    screen.getByRole("article", { name: /Grammar conjugations/ });

  it("says it is locked, what unlocks it, and how many verbs qualify", () => {
    renderHub([], "all", conjugationFeature(4));

    // The badge beside the title; the disabled button says it again.
    expect(
      within(card()).getByText("Locked", { selector: "span" }),
    ).toBeInTheDocument();
    expect(
      within(card()).getByText(
        "Reach Familiar 1 with seven verbs to unlock conjugation practice.",
      ),
    ).toBeInTheDocument();
    expect(within(card()).getByText("4 / 7 verbs")).toBeInTheDocument();
    expect(
      within(card()).getByRole("progressbar", { name: "4 of 7 verbs" }),
    ).toBeInTheDocument();
  });

  it("offers no way in while locked: a disabled control, not a link", () => {
    renderHub([], "all", conjugationFeature(4));

    const action = within(card()).getByRole("button", { name: "Locked" });
    expect(action).toBeDisabled();
    expect(within(card()).queryByRole("link")).not.toBeInTheDocument();
  });

  it("links to the setup page once unlocked, with no lock message", () => {
    renderHub([], "all", conjugationFeature(7));

    expect(
      within(card()).getByRole("link", { name: /Set up/ }),
    ).toHaveAttribute("href", "/practice/conjugation");
    expect(within(card()).queryByText("Locked")).not.toBeInTheDocument();
    expect(within(card()).queryByText(/\/ 7 verbs/)).not.toBeInTheDocument();
  });

  it("shows no unlock progress once unlocked", () => {
    renderHub([], "all", conjugationFeature(7));
    expect(within(card()).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("lists the language's tenses as tags", () => {
    renderHub([], "all", conjugationFeature(7));

    const tenses = within(card()).getByRole("list", { name: "Tenses covered" });
    expect(within(tenses).getAllByRole("listitem")).toHaveLength(1);
    expect(within(tenses).getByText("Present indicative")).toBeInTheDocument();
  });

  it("falls back to Coming soon, with no tags, for a language without conjugation", () => {
    renderHub([], "all", { status: "unsupported" });

    expect(
      within(card()).getByRole("button", { name: "Coming soon" }),
    ).toBeDisabled();
    expect(within(card()).queryByText("Locked")).not.toBeInTheDocument();
    expect(
      within(card()).queryByRole("list", { name: "Tenses covered" }),
    ).not.toBeInTheDocument();
  });
});
