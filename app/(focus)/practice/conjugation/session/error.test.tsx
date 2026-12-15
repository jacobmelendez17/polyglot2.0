import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const reportClientError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logging/client-error", () => ({ reportClientError }));

import ConjugationSessionError from "./error";

beforeEach(() => {
  reportClientError.mockReset();
});

describe("Grammar lesson error boundary", () => {
  it("records the failure once, against this route", () => {
    const error = new Error("database unavailable");
    render(<ConjugationSessionError error={error} retry={vi.fn()} />);

    expect(reportClientError).toHaveBeenCalledTimes(1);
    expect(reportClientError).toHaveBeenCalledWith(error, {
      route: "/practice/conjugation/session",
    });
  });

  it("says what happened and that nothing was recorded, and does not show the cause", () => {
    render(
      <ConjugationSessionError
        error={new Error("connection string with a secret")}
        retry={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Couldn't load this lesson" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Your progress is safe — nothing was recorded/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret/)).not.toBeInTheDocument();
  });

  it("tries again with `retry`, which re-fetches from the server", async () => {
    const retry = vi.fn();
    render(<ConjugationSessionError error={new Error("x")} retry={retry} />);

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Try again" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("offers a way back to Grammar Practice", () => {
    render(<ConjugationSessionError error={new Error("x")} retry={vi.fn()} />);

    expect(
      screen.getByRole("link", { name: "Back to Grammar Practice" }),
    ).toHaveAttribute("href", "/practice/conjugation");
  });
});
