import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { ConjugationLessonReplayView } from "./conjugation-lesson-replay";
import { IRREGULAR_STUDY, REPLAY } from "./conjugation-lesson-fixtures";

vi.mock("@/providers/speech/speech-synthesis-provider", () => ({
  browserSpeechSynthesisProvider: {
    isSupported: () => true,
    speak: vi.fn(),
    cancel: vi.fn(),
  },
}));

const SETUP_HREF = "/practice/conjugation";

describe("ConjugationLessonReplayView", () => {
  it("names the lesson, as one the learner has completed, with its tense", () => {
    render(
      <ConjugationLessonReplayView replay={REPLAY} setupHref={SETUP_HREF} />,
    );

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Regular -AR verbs · Present indicative",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Lesson you've completed · Present indicative"),
    ).toBeInTheDocument();
  });

  it("shows the same body the lesson was taught with", () => {
    render(
      <ConjugationLessonReplayView replay={REPLAY} setupHref={SETUP_HREF} />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "How the endings work" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "hablar, Present indicative" }),
    ).toBeInTheDocument();
  });

  it("shows an irregular lesson the way it was taught", () => {
    render(
      <ConjugationLessonReplayView
        replay={{ study: IRREGULAR_STUDY, languageCode: "es-MX" }}
        setupHref={SETUP_HREF}
      />,
    );

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "What makes it irregular",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Stem changes" }),
    ).toBeInTheDocument();
  });

  it("asks nothing and records nothing: no quiz, no way to start one", () => {
    render(
      <ConjugationLessonReplayView replay={REPLAY} setupHref={SETUP_HREF} />,
    );

    expect(
      screen.queryByRole("button", { name: "Start quiz" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("leads back to Grammar Practice", () => {
    render(
      <ConjugationLessonReplayView replay={REPLAY} setupHref={SETUP_HREF} />,
    );

    expect(
      screen.getByRole("link", { name: "Grammar Practice" }),
    ).toHaveAttribute("href", SETUP_HREF);
  });
});
