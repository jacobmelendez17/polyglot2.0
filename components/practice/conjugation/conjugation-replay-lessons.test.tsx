import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { ConjugationReplayLessons } from "./conjugation-replay-lessons";

const AR = {
  key: "ar",
  tenseCode: "present_indicative",
  title: "Regular -AR verbs · Present indicative",
  href: "/practice/conjugation/lessons/ar?tense=present_indicative",
};
const TENER_ID = "0d6c6fb8-2d7c-4a08-9d3b-7b2bd2a3f0a1";
const TENER = {
  key: TENER_ID,
  tenseCode: "present_indicative",
  title: "tener (irregular) · Present indicative",
  href: `/practice/conjugation/lessons/${TENER_ID}?tense=present_indicative`,
};

describe("ConjugationReplayLessons", () => {
  it("shows nothing at all until there is a lesson to link to", () => {
    const { container } = render(<ConjugationReplayLessons lessons={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("links each completed lesson, under a named region", () => {
    render(<ConjugationReplayLessons lessons={[AR, TENER]} />);

    const region = screen.getByRole("region", { name: "Your lessons" });
    const links = within(region).getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAccessibleName(AR.title);
    expect(links[0]).toHaveAttribute("href", AR.href);
    expect(links[1]).toHaveAccessibleName(TENER.title);
    expect(links[1]).toHaveAttribute("href", TENER.href);
  });

  it("tells the learner what the links do", () => {
    render(<ConjugationReplayLessons lessons={[AR]} />);

    expect(
      screen.getByText("Read a lesson again whenever you like."),
    ).toBeInTheDocument();
  });
});
