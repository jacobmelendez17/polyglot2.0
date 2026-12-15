import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { ConjugationLessonEmpty } from "./conjugation-lesson-empty";

describe("ConjugationLessonEmpty", () => {
  it("says there is no lesson to start, and leads back to the settings that chose it", () => {
    render(
      <ConjugationLessonEmpty setupHref="/practice/conjugation?mode=new" />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "No lessons waiting" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /taken every lesson these settings reach, or none is ready/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Grammar Practice" }),
    ).toHaveAttribute("href", "/practice/conjugation?mode=new");
  });
});
