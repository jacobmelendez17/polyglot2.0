import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const requireUser = vi.hoisted(() => vi.fn());
const getConjugationSetup = vi.hoisted(() => vi.fn());

vi.mock("@/domains/users/server", () => ({ requireUser }));
vi.mock("@/domains/practice/conjugation/server", () => ({
  getConjugationSetup,
}));

import ConjugationSetupPage, { metadata } from "./page";

const VERB_A = "00000000-0000-4000-8000-00000000000a";
const VERB_B = "00000000-0000-4000-8000-00000000000b";
const LOCKED = {
  status: "locked",
  unlock: { qualifyingVerbCount: 4, requiredVerbCount: 7, isUnlocked: false },
};

beforeEach(() => {
  requireUser.mockReset();
  getConjugationSetup.mockReset();
  requireUser.mockResolvedValue({ id: "user-1", activeLanguageId: "lang-1" });
  getConjugationSetup.mockResolvedValue(LOCKED);
});

async function renderPage(
  searchParams: Record<string, string | string[]> = {},
) {
  render(
    await ConjugationSetupPage({ searchParams: Promise.resolve(searchParams) }),
  );
}

describe("Grammar conjugations page", () => {
  it("asks for the signed-in learner's own verbs, in the language they are learning", async () => {
    await renderPage();

    expect(getConjugationSetup).toHaveBeenCalledTimes(1);
    expect(getConjugationSetup).toHaveBeenCalledWith({
      userId: "user-1",
      languageId: "lang-1",
      params: { mode: "new", tense: "all", type: "all", verbIds: [] },
    });
  });

  it("takes the mode, filters and ticked verbs from the address", async () => {
    await renderPage({
      mode: "specific",
      type: "irregular",
      verb: [VERB_A, VERB_B],
    });

    expect(getConjugationSetup).toHaveBeenCalledWith(
      expect.objectContaining({
        params: {
          mode: "specific",
          tense: "all",
          type: "irregular",
          verbIds: [VERB_A, VERB_B],
        },
      }),
    );
  });

  it("reads nonsense in the address as the defaults rather than failing", async () => {
    await renderPage({
      mode: "bogus",
      tense: "Not A Tense!",
      type: "weird",
      verb: "not-a-verb",
    });

    expect(getConjugationSetup).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { mode: "new", tense: "all", type: "all", verbIds: [] },
      }),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Grammar conjugations" }),
    ).toBeInTheDocument();
  });

  it("reads nothing for someone who is not signed in", async () => {
    requireUser.mockRejectedValue(new Error("Not signed in"));

    await expect(renderPage()).rejects.toThrow("Not signed in");
    expect(getConjugationSetup).not.toHaveBeenCalled();
  });

  it("shows only the locked state when the learner has not unlocked it, however they got here", async () => {
    await renderPage({ mode: "specific", verb: VERB_A });

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Grammar conjugations — Locked",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Where you stand" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Your verbs" }),
    ).not.toBeInTheDocument();
  });

  it("says so, instead of failing, for a language without conjugation", async () => {
    getConjugationSetup.mockResolvedValue({ status: "unsupported_language" });
    await renderPage();

    expect(
      screen.getByRole("heading", {
        name: "Not available for this language yet",
      }),
    ).toBeInTheDocument();
  });

  it("has its own title", () => {
    expect(metadata.title).toBe("Grammar conjugations — Polyglot");
  });
});
