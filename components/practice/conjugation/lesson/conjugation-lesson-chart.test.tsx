import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ConjugationLessonChartRow } from "@/domains/practice/conjugation";

import { ConjugationLessonChart } from "./conjugation-lesson-chart";
import { HABLAR_CHART, TENER_CHART } from "./conjugation-lesson-fixtures";

const speak = vi.hoisted(() => vi.fn());
vi.mock("@/providers/speech/speech-synthesis-provider", () => ({
  browserSpeechSynthesisProvider: {
    isSupported: () => true,
    speak: (...args: unknown[]) => speak(...args),
    cancel: vi.fn(),
  },
}));

beforeEach(() => speak.mockReset());

function renderChart(rows: ConjugationLessonChartRow[], label = "hablar") {
  render(
    <ConjugationLessonChart label={label} rows={rows} languageCode="es-MX" />,
  );
}

function row(subject: string) {
  return document.querySelector(`li[data-subject="${subject}"]`) as HTMLElement;
}

describe("ConjugationLessonChart", () => {
  it("lists every form under the chart's own name, one item per subject", () => {
    renderChart(HABLAR_CHART, "hablar, Present indicative");

    const list = screen.getByRole("list", {
      name: "hablar, Present indicative",
    });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(items[0]).toHaveTextContent("yo");
    expect(items[0]).toHaveTextContent("hablo");
    expect(
      within(row("el")).getByText("él / ella / usted"),
    ).toBeInTheDocument();
  });

  it("splits a form at its ending, which is set apart by more than colour", () => {
    renderChart(HABLAR_CHART);

    const yo = row("yo");
    const stem = yo.querySelector("[data-part=stem]");
    const ending = yo.querySelector("[data-part=ending]");
    expect(stem).toHaveTextContent("habl");
    expect(ending).toHaveTextContent("o");
    expect(ending).toHaveAttribute("data-regular", "true");
    // Bold and underlined, so it reads in greyscale and to anyone who cannot
    // tell the colours apart.
    expect(ending).toHaveClass("font-bold", "underline", "decoration-solid");
    expect(ending).not.toHaveClass("decoration-wavy");
  });

  it("marks a departure from the pattern with a wavy underline and says so in words", () => {
    renderChart(TENER_CHART, "tener");

    const yo = row("yo");
    const ending = yo.querySelector("[data-part=ending]");
    expect(yo.querySelector("[data-part=stem]")).toHaveTextContent("t");
    expect(ending).toHaveTextContent("engo");
    expect(ending).toHaveAttribute("data-regular", "false");
    expect(ending).toHaveClass("decoration-wavy");
    expect(ending).not.toHaveClass("decoration-solid");
    expect(
      within(yo).getByText("Differs from the regular pattern"),
    ).toBeInTheDocument();
    // A form that follows the pattern says no such thing.
    expect(
      within(row("nosotros")).queryByText("Differs from the regular pattern"),
    ).not.toBeInTheDocument();
  });

  it("shows a form no pattern applies to whole, never split by a guess", () => {
    renderChart(TENER_CHART, "tener");

    const tu = row("tu");
    expect(tu).toHaveTextContent("tienes");
    expect(tu.querySelector("[data-part]")).toBeNull();
    expect(
      within(tu).queryByText("Differs from the regular pattern"),
    ).not.toBeInTheDocument();
  });

  it("puts a reflexive pronoun before the stem, outside the split", () => {
    renderChart([
      {
        subjectCode: "yo",
        subjectLabel: "yo",
        form: "me lavo",
        breakdown: {
          lead: "me ",
          stem: "lav",
          ending: "o",
          followsRegularPattern: true,
        },
      },
    ]);

    const yo = row("yo");
    expect(yo).toHaveTextContent("me lavo");
    expect(yo.querySelector("[data-part=stem]")).toHaveTextContent("lav");
    expect(yo.querySelector("[data-part=ending]")).toHaveTextContent("o");
  });

  it("gives a screen reader the split in words as well", () => {
    renderChart(TENER_CHART, "tener");

    expect(
      within(row("nosotros")).getByText("Stem ten, ending emos."),
    ).toHaveClass("sr-only");
    expect(
      within(row("yo")).getByText(
        "Differs from the regular pattern from engo.",
      ),
    ).toHaveClass("sr-only");
  });

  it("explains the underline once, and the wavy underline only when a form departs", () => {
    renderChart(HABLAR_CHART);
    expect(screen.getByText(/part is the ending\./)).toBeInTheDocument();
    expect(screen.queryByText(/wavy underline marks/)).not.toBeInTheDocument();
  });

  it("explains the wavy underline when one form departs from the pattern", () => {
    renderChart(TENER_CHART, "tener");

    expect(
      screen.getByText(/A wavy underline marks where a form differs/),
    ).toBeInTheDocument();
  });

  it("explains nothing when no form is split", () => {
    renderChart(
      TENER_CHART.map((entry) => ({ ...entry, breakdown: null })),
      "tener",
    );

    expect(screen.queryByText(/part is the ending/)).not.toBeInTheDocument();
  });

  it("speaks a form, in the lesson's language, when its control is pressed", async () => {
    const user = userEvent.setup();
    renderChart(HABLAR_CHART);

    await user.click(
      within(row("tu")).getByRole("button", {
        name: "Play pronunciation of tú hablas",
      }),
    );

    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledWith(
      expect.objectContaining({ text: "hablas", languageCode: "es-MX" }),
    );
  });
});
