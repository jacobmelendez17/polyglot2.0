import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ConjugationLessonError } from "./conjugation-lesson-error";

const SETUP_HREF = "/practice/conjugation?mode=new";
const SESSION_HREF = "/practice/conjugation/session?mode=new";

function renderError(code: string, message = "Something specific happened.") {
  render(
    <ConjugationLessonError
      error={{ code, message }}
      setupHref={SETUP_HREF}
      sessionHref={SESSION_HREF}
    />,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("ConjugationLessonError", () => {
  it("says what went wrong, and that nothing was saved by it", () => {
    renderError("LESSON_STATE_EXPIRED", "Your lesson session has expired.");

    expect(
      screen.getByRole("heading", { level: 1, name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your lesson session has expired."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "The lesson is only recorded once its quiz is finished, so nothing was saved by this.",
      ),
    ).toBeInTheDocument();
  });

  it.each(["LESSON_STATE_INVALID", "LESSON_STATE_EXPIRED", "FORBIDDEN"])(
    "sends a learner whose lesson cannot go on (%s) back to the start of it",
    (code) => {
      renderError(code);

      expect(
        screen.getByRole("link", { name: "Start the lesson again" }),
      ).toHaveAttribute("href", SESSION_HREF);
      expect(
        screen.queryByRole("button", { name: "Try again" }),
      ).not.toBeInTheDocument();
    },
  );

  it.each(["RATE_LIMITED", "UNKNOWN", "IDEMPOTENCY_OPERATION_IN_PROGRESS"])(
    "offers a plain retry for a failure a retry may fix (%s)",
    (code) => {
      renderError(code);

      expect(
        screen.getByRole("button", { name: "Try again" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Start the lesson again" }),
      ).not.toBeInTheDocument();
    },
  );

  it("reloads the page when the learner tries again", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const user = userEvent.setup();
    renderError("RATE_LIMITED");

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("always offers the way back to Grammar Practice", () => {
    renderError("LESSON_STATE_INVALID");

    expect(
      screen.getByRole("link", { name: "Back to Grammar Practice" }),
    ).toHaveAttribute("href", SETUP_HREF);
  });
});
