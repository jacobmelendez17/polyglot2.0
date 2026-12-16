import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { ConjugationLessonEmpty } from "./conjugation-lesson-empty";

describe("ConjugationLessonEmpty", () => {
  it("says there is nothing to practice, and leads back to the settings that chose it", () => {
    render(
      <ConjugationLessonEmpty setupHref="/practice/conjugation?mode=new" />,
    );

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Nothing to practice right now",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Nothing is new or due for these settings, or no content is ready yet/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Grammar Practice" }),
    ).toHaveAttribute("href", "/practice/conjugation?mode=new");
  });
});
