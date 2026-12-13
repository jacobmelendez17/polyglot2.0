import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const reportClientError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logging/client-error", () => ({ reportClientError }));

import ConjugationSetupError from "./error";

beforeEach(() => {
  reportClientError.mockReset();
});

describe("Grammar conjugations error boundary", () => {
  it("records the failure once, against this route", () => {
    const error = new Error("database unavailable");
    render(<ConjugationSetupError error={error} retry={vi.fn()} />);

    expect(reportClientError).toHaveBeenCalledTimes(1);
    expect(reportClientError).toHaveBeenCalledWith(error, {
      route: "/practice/conjugation",
    });
  });

  it("says what happened, that nothing was changed, and does not show the cause", () => {
    render(
      <ConjugationSetupError
        error={new Error("connection string with a secret")}
        retry={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", {
        name: "Couldn't load Grammar conjugations",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Your progress is safe/)).toBeInTheDocument();
    expect(screen.queryByText(/secret/)).not.toBeInTheDocument();
  });

  it("tries again with `retry`, which re-fetches from the server", async () => {
    const retry = vi.fn();
    render(<ConjugationSetupError error={new Error("x")} retry={retry} />);

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Try again" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("offers a way back to Practice", () => {
    render(<ConjugationSetupError error={new Error("x")} retry={vi.fn()} />);

    expect(
      screen.getByRole("link", { name: "Back to Practice" }),
    ).toHaveAttribute("href", "/practice");
  });
});
