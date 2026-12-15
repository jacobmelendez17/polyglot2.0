import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { EMPTY_CONJUGATION_LESSON_CONTENT } from "@/domains/curriculum/conjugation";
import type { ConjugationLessonStudyView } from "@/domains/practice/conjugation";

import { ConjugationLessonBody } from "./conjugation-lesson-body";
import { IRREGULAR_STUDY, SHARED_STUDY } from "./conjugation-lesson-fixtures";

const speak = vi.hoisted(() => vi.fn());
vi.mock("@/providers/speech/speech-synthesis-provider", () => ({
  browserSpeechSynthesisProvider: {
    isSupported: () => true,
    speak: (...args: unknown[]) => speak(...args),
    cancel: vi.fn(),
  },
}));

beforeEach(() => speak.mockReset());

function renderBody(study: ConjugationLessonStudyView) {
  return render(<ConjugationLessonBody study={study} languageCode="es-MX" />);
}

function headings() {
  return screen
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent);
}

describe("ConjugationLessonBody — a shared lesson", () => {
  it("teaches in the order the spec lists: use, how it works, the endings, a worked example, examples, mistakes, notes", () => {
    renderBody(SHARED_STUDY);

    expect(headings()).toEqual([
      "When this tense is used",
      "How the endings work",
      "The -AR endings",
      "Example: hablar",
      "Examples",
      "Common mistakes",
      "Usage notes and exceptions",
    ]);
  });

  it("names the explanation for what it is for a regular verb", () => {
    renderBody(SHARED_STUDY);

    expect(
      screen.queryByText("What makes it irregular"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("How the endings work")).toBeInTheDocument();
  });

  it("lists the ending of every subject", () => {
    renderBody(SHARED_STUDY);

    const endings = screen.getByRole("list", { name: "-AR endings" });
    expect(within(endings).getAllByRole("listitem")).toHaveLength(6);
    expect(within(endings).getByText("-amos")).toBeInTheDocument();
    expect(
      within(endings).getByText("nosotros / nosotras"),
    ).toBeInTheDocument();
  });

  it("introduces its worked example as an example of every regular verb of the pattern", () => {
    renderBody(SHARED_STUDY);

    const example = screen
      .getByRole("heading", { name: "Example: hablar" })
      .closest("section") as HTMLElement;
    expect(example).toHaveTextContent("hablar means “to speak”.");
    expect(example).toHaveTextContent(
      "Every regular -AR verb follows this pattern.",
    );
    expect(
      within(example).getByRole("list", { name: "hablar, Present indicative" }),
    ).toBeInTheDocument();
  });

  it("keeps a blank line as a paragraph break", () => {
    renderBody(SHARED_STUDY);

    const section = screen
      .getByRole("heading", { name: "When this tense is used" })
      .closest("section") as HTMLElement;
    const paragraphs = section.querySelectorAll("p");
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]).toHaveTextContent(
      "Use the present for what is true now.",
    );
    expect(paragraphs[1]).toHaveTextContent("Also for habits.");
  });

  it("shows each example with its translation and a way to hear it", async () => {
    const user = userEvent.setup();
    renderBody(SHARED_STUDY);

    const examples = screen
      .getByRole("heading", { name: "Examples" })
      .closest("section") as HTMLElement;
    expect(within(examples).getAllByRole("listitem")).toHaveLength(2);
    expect(within(examples).getByText("Yo hablo español.")).toBeInTheDocument();
    expect(within(examples).getByText("I speak Spanish.")).toBeInTheDocument();

    await user.click(
      within(examples).getByRole("button", {
        name: "Play pronunciation of Yo hablo español.",
      }),
    );
    expect(speak).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Yo hablo español.",
        languageCode: "es-MX",
      }),
    );
  });

  it("lists mistakes and notes as bullets", () => {
    renderBody(SHARED_STUDY);

    const mistakes = screen
      .getByRole("heading", { name: "Common mistakes" })
      .closest("section") as HTMLElement;
    expect(within(mistakes).getAllByRole("listitem")).toHaveLength(1);
    expect(mistakes).toHaveTextContent("Keeping the -ar before the ending.");
    const notes = screen
      .getByRole("heading", { name: "Usage notes and exceptions" })
      .closest("section") as HTMLElement;
    expect(notes).toHaveTextContent("Subject pronouns are often dropped.");
  });

  it("shows no irregular section a shared lesson cannot have", () => {
    renderBody(SHARED_STUDY);

    for (const heading of [
      "Stem changes",
      "Spelling changes",
      "Irregular endings",
      "Similar patterns you already know",
    ]) {
      expect(screen.queryByText(heading)).not.toBeInTheDocument();
    }
  });
});

describe("ConjugationLessonBody — an irregular lesson", () => {
  it("shows the verb's own chart and the irregular detail, and no shared endings", () => {
    renderBody(IRREGULAR_STUDY);

    expect(headings()).toEqual([
      "What makes it irregular",
      "tener — to have",
      "Stem changes",
      "Irregular endings",
      "Similar patterns you already know",
    ]);
    // "Irregular endings" is the lesson's own detail; the regular pattern's
    // endings belong to a shared lesson.
    expect(
      screen.queryByRole("heading", { name: /^The .*endings$/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Every regular .* verb follows this pattern/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Tener changes its stem in some forms."),
    ).toBeInTheDocument();
    expect(screen.getByText("e → ie in the tú form.")).toBeInTheDocument();
  });

  it("leaves out a section nobody wrote, rather than a heading with nothing under it", () => {
    renderBody(IRREGULAR_STUDY);

    expect(screen.queryByText("Spelling changes")).not.toBeInTheDocument();
    expect(screen.queryByText("Examples")).not.toBeInTheDocument();
    expect(screen.queryByText("Common mistakes")).not.toBeInTheDocument();
  });
});

describe("ConjugationLessonBody — a lesson with little in it", () => {
  it("shows no headings at all when nothing was written and there is nothing to chart", () => {
    renderBody({
      ...SHARED_STUDY,
      chart: null,
      endings: null,
      verb: null,
      content: EMPTY_CONJUGATION_LESSON_CONTENT,
    });

    expect(screen.queryAllByRole("heading")).toHaveLength(0);
  });

  it("calls the endings just that when the pattern has no name", () => {
    renderBody({ ...SHARED_STUDY, groupLabel: null });

    expect(
      screen.getByRole("heading", { name: "The endings" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Endings" })).toBeInTheDocument();
  });

  it("shows the chart only when there is a verb to show it for", () => {
    renderBody({ ...SHARED_STUDY, verb: null });

    expect(
      screen.queryByRole("heading", { name: /Example:/ }),
    ).not.toBeInTheDocument();
  });
});
