import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ConjugationLessonFeedback } from "@/domains/practice/conjugation";

import { ConjugationLessonQuiz } from "./conjugation-lesson-quiz";
import {
  CHARACTER_HELPERS,
  question,
  stats,
} from "./conjugation-lesson-fixtures";

type Props = React.ComponentProps<typeof ConjugationLessonQuiz>;

function setup(overrides: Partial<Props> = {}) {
  const handlers = {
    onSubmit: vi.fn(),
    onAdvance: vi.fn(),
    onExit: vi.fn(),
  };
  const props: Props = {
    question: question("yo"),
    feedback: null,
    awaitingAdvance: false,
    quizStats: stats(),
    characterHelpers: CHARACTER_HELPERS,
    isPending: false,
    ...handlers,
    ...overrides,
  };
  const view = render(<ConjugationLessonQuiz {...props} />);
  return { ...handlers, props, view };
}

const INPUT = { name: "Conjugated form: hablar, yo" };

describe("ConjugationLessonQuiz", () => {
  it("shows one form to type: the subject, the verb and its meaning, and the tense", () => {
    setup();

    expect(screen.getByText("yo")).toBeInTheDocument();
    expect(screen.getByText("hablar · to speak")).toBeInTheDocument();
    expect(screen.getByText("Present indicative")).toBeInTheDocument();
    const input = screen.getByRole("textbox", INPUT);
    expect(input).toHaveFocus();
    expect(input).not.toHaveAttribute("readonly");
  });

  it("never shows the answer before one has been given", () => {
    setup();

    expect(screen.queryByText("Expected")).not.toBeInTheDocument();
    expect(screen.queryByText("hablo")).not.toBeInTheDocument();
  });

  it("shows the tally as done over required and the share right the first time", () => {
    setup({
      quizStats: stats({ satisfiedCount: 3, attempts: 4, correctAttempts: 3 }),
    });

    // 3 of 4 attempts were right: 75%.
    expect(screen.getByText("3 / 6 · 75%")).toBeInTheDocument();
  });

  it("shows a dash rather than an invented accuracy before any attempt", () => {
    setup();

    expect(screen.getByText("0 / 6 · —")).toBeInTheDocument();
  });

  it("shows no tally at all when there are no stats", () => {
    setup({ quizStats: null });

    expect(screen.queryByText(/\/ 6/)).not.toBeInTheDocument();
  });

  it("submits what was typed on Enter", async () => {
    const user = userEvent.setup();
    const { onSubmit, onAdvance } = setup();

    await user.type(screen.getByRole("textbox", INPUT), "hablo{Enter}");

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("hablo");
    expect(onAdvance).not.toHaveBeenCalled();
  });

  it("submits nothing for an empty or blank answer", async () => {
    const user = userEvent.setup();
    const { onSubmit } = setup();
    const input = screen.getByRole("textbox", INPUT);

    await user.type(input, "{Enter}");
    await user.type(input, "  {Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("inserts an accent where the cursor is, not at the end", async () => {
    const user = userEvent.setup();
    setup();
    const input = screen.getByRole("textbox", INPUT) as HTMLInputElement;
    await user.type(input, "hablo");
    input.setSelectionRange(2, 2);

    await user.click(
      within(
        screen.getByRole("group", { name: "Character helpers" }),
      ).getByRole("button", { name: "á" }),
    );

    expect(input).toHaveValue("haáblo");
  });

  it("shows no character helpers when the language has none", () => {
    setup({ characterHelpers: [] });

    expect(
      screen.queryByRole("group", { name: "Character helpers" }),
    ).not.toBeInTheDocument();
  });

  it("cannot be typed into while the answer is being graded", () => {
    setup({ isPending: true });

    expect(screen.getByRole("textbox", INPUT)).toHaveAttribute("readonly");
  });

  it("asks to leave through the exit control", async () => {
    const user = userEvent.setup();
    const { onExit } = setup();

    await user.click(screen.getByRole("button", { name: "Exit lesson" }));

    expect(onExit).toHaveBeenCalledTimes(1);
  });

  describe("feedback", () => {
    const CORRECT: ConjugationLessonFeedback = { kind: "correct" };
    const INCORRECT: ConjugationLessonFeedback = {
      kind: "incorrect",
      userAnswer: "hablé",
      expectedAnswer: "hablo",
    };

    it("says a right answer in words and an icon, not colour alone", () => {
      setup({ feedback: CORRECT, awaitingAdvance: true });

      const region = screen.getByText("Correct!").closest("[data-feedback]");
      expect(region).toHaveAttribute("data-feedback", "correct");
      expect(region).toHaveAttribute("role", "status");
      expect(region?.querySelector("svg")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
    });

    it("shows what was entered beside what was expected for a wrong answer, and that accents count", () => {
      setup({ feedback: INCORRECT, awaitingAdvance: true });

      const region = screen
        .getByText("Not quite")
        .closest("[data-feedback]") as HTMLElement;
      expect(region).toHaveAttribute("data-feedback", "incorrect");
      expect(region).toHaveAttribute("role", "status");
      expect(region.querySelector("svg")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      const entered = within(region).getByText("You entered").closest("div");
      expect(entered).toHaveTextContent("hablé");
      const expected = within(region).getByText("Expected").closest("div");
      expect(expected).toHaveTextContent("hablo");
      expect(
        within(region).getByText(
          "Accents count. This question will come back later.",
        ),
      ).toBeInTheDocument();
    });

    it("shows nothing for an empty submission, which is not an attempt", () => {
      setup({ feedback: { kind: "empty" }, awaitingAdvance: false });

      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Continue" }),
      ).not.toBeInTheDocument();
    });

    it("offers Continue only once the next thing is the learner's to ask for", async () => {
      const user = userEvent.setup();
      const first = setup({ feedback: CORRECT, awaitingAdvance: false });
      expect(
        screen.queryByRole("button", { name: "Continue" }),
      ).not.toBeInTheDocument();
      first.view.unmount();

      const { onAdvance } = setup({ feedback: CORRECT, awaitingAdvance: true });
      await user.click(screen.getByRole("button", { name: "Continue" }));

      expect(onAdvance).toHaveBeenCalledTimes(1);
    });

    it("advances, rather than submits, on Enter once the feedback is up", async () => {
      const user = userEvent.setup();
      const { onSubmit, onAdvance } = setup({
        feedback: INCORRECT,
        awaitingAdvance: true,
      });

      await user.type(screen.getByRole("textbox", INPUT), "{Enter}");

      expect(onAdvance).toHaveBeenCalledTimes(1);
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("cannot be edited while the feedback is up", () => {
      setup({ feedback: INCORRECT, awaitingAdvance: true });

      expect(screen.getByRole("textbox", INPUT)).toHaveAttribute("readonly");
    });
  });

  it("starts each question with an empty answer", async () => {
    const user = userEvent.setup();
    const { props, view } = setup();
    await user.type(screen.getByRole("textbox", INPUT), "hablo");
    expect(screen.getByRole("textbox", INPUT)).toHaveValue("hablo");

    view.rerender(
      <ConjugationLessonQuiz {...props} question={question("nosotros")} />,
    );

    expect(
      screen.getByRole("textbox", {
        name: "Conjugated form: hablar, nosotros / nosotras",
      }),
    ).toHaveValue("");
  });
});
