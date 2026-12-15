import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ConjugationLessonStudyView } from "@/domains/practice/conjugation";

import { ConjugationLessonStudy } from "./conjugation-lesson-study";
import { IRREGULAR_STUDY, SHARED_STUDY } from "./conjugation-lesson-fixtures";

vi.mock("@/providers/speech/speech-synthesis-provider", () => ({
  browserSpeechSynthesisProvider: {
    isSupported: () => true,
    speak: vi.fn(),
    cancel: vi.fn(),
  },
}));

function setup(
  study: ConjugationLessonStudyView = SHARED_STUDY,
  isPending = false,
) {
  const onStartQuiz = vi.fn();
  const onExit = vi.fn();
  render(
    <ConjugationLessonStudy
      study={study}
      languageCode="es-MX"
      isPending={isPending}
      onStartQuiz={onStartQuiz}
      onExit={onExit}
    />,
  );
  return { onStartQuiz, onExit };
}

describe("ConjugationLessonStudy", () => {
  it("names the lesson and its tense, and the lesson is the page's one h1", () => {
    setup();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Regular -AR verbs · Present indicative",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Present indicative").length).toBeGreaterThan(0);
    expect(screen.getByText("Grammar lesson")).toBeInTheDocument();
  });

  it("shows the lesson's body", () => {
    setup();

    expect(
      screen.getByRole("heading", { level: 2, name: "How the endings work" }),
    ).toBeInTheDocument();
  });

  it("is always one tap from the quiz, with nothing to confirm first", async () => {
    const user = userEvent.setup();
    const { onStartQuiz } = setup();

    await user.click(screen.getByRole("button", { name: "Start quiz" }));

    expect(onStartQuiz).toHaveBeenCalledTimes(1);
  });

  it("tells the learner what the quiz asks: each form of the verb, with accents mattering", () => {
    setup();

    expect(
      screen.getByText("You'll type each form of hablar. Accents matter."),
    ).toBeInTheDocument();
  });

  it("names the verb of an irregular lesson", () => {
    setup(IRREGULAR_STUDY);

    expect(
      screen.getByText("You'll type each form of tener. Accents matter."),
    ).toBeInTheDocument();
  });

  it("does not name a verb it does not have", () => {
    setup({ ...SHARED_STUDY, verb: null, chart: null });

    expect(
      screen.getByText("You'll type each form of the verb. Accents matter."),
    ).toBeInTheDocument();
  });

  it("cannot start the quiz twice while the first request is in flight", () => {
    setup(SHARED_STUDY, true);

    expect(screen.getByRole("button", { name: "Start quiz" })).toBeDisabled();
  });

  it("asks to leave through the exit control", async () => {
    const user = userEvent.setup();
    const { onExit } = setup();

    await user.click(screen.getByRole("button", { name: "Exit lesson" }));

    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
