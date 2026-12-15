import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import type { ConjugationLessonCompletionResult } from "@/domains/practice/conjugation";

import { ConjugationLessonComplete } from "./conjugation-lesson-complete";
import { COMPLETION } from "./conjugation-lesson-fixtures";

const SETUP_HREF = "/practice/conjugation?mode=new";
const NEXT_HREF = "/practice/conjugation/session?mode=new";

function renderComplete(
  overrides: Partial<ConjugationLessonCompletionResult> = {},
) {
  render(
    <ConjugationLessonComplete
      completion={{ ...COMPLETION, ...overrides }}
      setupHref={SETUP_HREF}
    />,
  );
}

describe("ConjugationLessonComplete", () => {
  it("says the lesson is complete, which lesson it was, and how the quiz went", () => {
    renderComplete();

    expect(
      screen.getByRole("heading", { level: 1, name: "Lesson complete" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Regular -AR verbs · Present indicative"),
    ).toBeInTheDocument();
    expect(screen.getByText("Quiz accuracy")).toBeInTheDocument();
    expect(screen.getByText("83%")).toBeInTheDocument();
  });

  it("shows a perfect quiz as 100%", () => {
    renderComplete({ accuracy: 100 });

    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("says nothing changed when the learner had already completed the lesson", () => {
    renderComplete({ alreadyCompleted: true });

    expect(
      screen.getByText(
        "You had already completed this lesson, so nothing changed.",
      ),
    ).toBeInTheDocument();
  });

  it("says nothing of the sort for a lesson completed just now", () => {
    renderComplete({ alreadyCompleted: false });

    expect(screen.queryByText(/already completed/)).not.toBeInTheDocument();
  });

  describe("when no lesson is left", () => {
    it("says so and leads back, or to the dashboard", () => {
      renderComplete({ remainingLessonCount: 0, nextHref: null });

      expect(
        screen.getByText("That was the last lesson in this session."),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Back to Grammar Practice" }),
      ).toHaveAttribute("href", SETUP_HREF);
      expect(
        screen.getByRole("link", { name: "Return to Dashboard" }),
      ).toHaveAttribute("href", "/dashboard");
      expect(
        screen.queryByRole("link", { name: "Next lesson" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("when another lesson is waiting", () => {
    it("counts one lesson in the singular", () => {
      renderComplete({ remainingLessonCount: 1, nextHref: NEXT_HREF });

      expect(
        screen.getByText("1 more lesson is waiting in this session."),
      ).toBeInTheDocument();
    });

    it("counts several in the plural", () => {
      renderComplete({ remainingLessonCount: 3, nextHref: NEXT_HREF });

      expect(
        screen.getByText("3 more lessons are waiting in this session."),
      ).toBeInTheDocument();
    });

    it("leads to the next lesson first, and still offers the way back", () => {
      renderComplete({ remainingLessonCount: 2, nextHref: NEXT_HREF });

      expect(screen.getByRole("link", { name: "Next lesson" })).toHaveAttribute(
        "href",
        NEXT_HREF,
      );
      expect(
        screen.getByRole("link", { name: "Back to Grammar Practice" }),
      ).toHaveAttribute("href", SETUP_HREF);
      expect(
        screen.queryByRole("link", { name: "Return to Dashboard" }),
      ).not.toBeInTheDocument();
    });
  });
});
