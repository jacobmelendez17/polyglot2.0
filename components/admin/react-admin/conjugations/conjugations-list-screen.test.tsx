import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminApiError } from "../admin-api-error";
import { navigation } from "../test-support/next-navigation";
import { COUNTS, TENSE, VERB_ID } from "./conjugation-fixtures";
import {
  TWO_LANGUAGES,
  coveragePage,
  renderConjugationsList,
  verbRow,
} from "./conjugation-test-harness";

// `vi.mock` is hoisted above the imports, so the factory loads the navigation
// stand-in itself; it resolves to the same instance the test imports above.
vi.mock("next/navigation", async () =>
  (await import("../test-support/next-navigation")).nextNavigationMock(),
);

const PATH = "/admin/conjugations";
const FIRST_PAGE_QUERY =
  "/conjugations?language=lang-es&tense=present_indicative&limit=25";

beforeEach(() => {
  navigation.reset("language=lang-es", PATH);
});

const table = () =>
  screen.findByRole("table", { name: "Conjugation coverage" });
const rowOf = (term: string) =>
  screen.getByRole("link", { name: `Edit ${term}` }).closest("tr")!;

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  label: RegExp,
  option: string,
) {
  await user.click(await screen.findByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
}

const DEBOUNCED = { timeout: 3000 };

describe("ConjugationsListScreen — what is shown", () => {
  it("shows where every verb stands, and the way into its editor", async () => {
    renderConjugationsList({
      pages: {
        "0": coveragePage([
          verbRow(1),
          verbRow(2, {
            term: "ser",
            meaning: "to be",
            coverage: "missing",
            classification: null,
            formCount: 0,
          }),
          verbRow(3, {
            coverage: "changes_pending",
            classification: "irregular",
            formCount: 6,
          }),
          verbRow(4, { coverage: "pending", formCount: 0 }),
          verbRow(5, { coverage: "archived", formCount: 0 }),
        ]),
      },
    });
    await table();

    const first = rowOf("verbo 1");
    expect(within(first).getByText("Published")).toBeInTheDocument();
    expect(within(first).getByText("Regular")).toBeInTheDocument();
    expect(within(first).getByText("6 of 6")).toBeInTheDocument();
    expect(within(first).getByText("to verb 1 · Level 1")).toBeInTheDocument();

    // The verb is the way in, carrying the tense the list is about.
    expect(screen.getByRole("link", { name: "Edit verbo 1" })).toHaveAttribute(
      "href",
      `/admin/conjugations/${verbRow(1).id}?tense=${TENSE.code}`,
    );

    const missing = rowOf("ser");
    expect(within(missing).getByText("Not started")).toBeInTheDocument();
    expect(within(missing).getByText("—")).toBeInTheDocument();
    expect(within(missing).getByText("0 of 6")).toBeInTheDocument();

    expect(
      within(rowOf("verbo 3")).getByText("Changes waiting"),
    ).toBeInTheDocument();
    expect(within(rowOf("verbo 3")).getByText("Irregular")).toBeInTheDocument();
    expect(within(rowOf("verbo 4")).getByText("Pending")).toBeInTheDocument();
    expect(within(rowOf("verbo 5")).getByText("Archived")).toBeInTheDocument();
  });

  it("says how much of the language is covered, whatever the filters", async () => {
    renderConjugationsList();
    await table();
    const counts = screen.getByLabelText("Coverage counts");
    const read = (name: string) =>
      within(counts).getByText(name).nextElementSibling?.textContent;
    expect(read("Not started")).toBe(String(COUNTS.missing));
    expect(read("Pending")).toBe(String(COUNTS.pending));
    expect(read("Changes waiting")).toBe(String(COUNTS.changes_pending));
    expect(read("Published")).toBe(String(COUNTS.published));
    expect(read("Archived")).toBe(String(COUNTS.archived));
  });

  it("is read-only: there is nothing to select and nothing that changes a verb", async () => {
    renderConjugationsList();
    await table();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(
      screen.queryByRole("button", { name: /publish|archive|save/i }),
    ).toBeNull();
  });

  it("asks for the first page of the first tense when the address names none", async () => {
    const { listRequests } = renderConjugationsList();
    await table();
    expect(listRequests).toEqual([FIRST_PAGE_QUERY]);
  });

  it("shows a skeleton while the first page loads", async () => {
    let release!: () => void;
    renderConjugationsList({
      pageGates: { "0": new Promise<void>((resolve) => (release = resolve)) },
    });
    expect(
      await screen.findByText("Loading conjugations…"),
    ).toBeInTheDocument();
    release();
    await table();
    expect(screen.queryByText("Loading conjugations…")).toBeNull();
  });
});

describe("ConjugationsListScreen — paging", () => {
  const FIRST = Array.from({ length: 25 }, (_, i) => verbRow(i + 1));
  const SECOND = Array.from({ length: 16 }, (_, i) => verbRow(i + 26));
  const pages = {
    "0": coveragePage(FIRST, { total: 41 }),
    "25": coveragePage(SECOND, { total: 41 }),
  };

  it("pages by offset with a real total, and goes back", async () => {
    const user = userEvent.setup();
    const { listRequests } = renderConjugationsList({ pages });
    await table();
    expect(screen.getByText("1–25 of 41")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(navigation.push).toHaveBeenLastCalledWith(
      `${PATH}?language=lang-es&tense=present_indicative&offset=25`,
      { scroll: true },
    );
    expect(await screen.findByText("26–41 of 41")).toBeInTheDocument();
    expect(listRequests.at(-1)).toBe(`${FIRST_PAGE_QUERY}&offset=25`);
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(await screen.findByText("1–25 of 41")).toBeInTheDocument();
  });

  it("reads the page from the address, so a bookmarked page is the same page", async () => {
    navigation.reset("language=lang-es&offset=25", PATH);
    const { listRequests } = renderConjugationsList({ pages });
    expect(await screen.findByText("26–41 of 41")).toBeInTheDocument();
    expect(listRequests).toEqual([`${FIRST_PAGE_QUERY}&offset=25`]);
  });
});

describe("ConjugationsListScreen — filters", () => {
  it("filters by where the conjugation stands, starting again at the first page", async () => {
    navigation.reset("language=lang-es&offset=25", PATH);
    const user = userEvent.setup();
    const { listRequests } = renderConjugationsList({
      pages: {
        "0": coveragePage([verbRow(1, { coverage: "pending" })]),
        "25": coveragePage([verbRow(26)], { total: 40 }),
      },
    });
    await screen.findByRole("table");

    await choose(user, /Status/, "Pending");

    await waitFor(
      () =>
        expect(navigation.push).toHaveBeenLastCalledWith(
          `${PATH}?language=lang-es&tense=present_indicative&coverage=pending`,
          { scroll: true },
        ),
      DEBOUNCED,
    );
    await waitFor(() =>
      expect(listRequests.at(-1)).toBe(
        "/conjugations?language=lang-es&tense=present_indicative&coverage=pending&limit=25",
      ),
    );
  });

  it("filters by level", async () => {
    const user = userEvent.setup();
    const { listRequests } = renderConjugationsList();
    await table();
    await choose(user, /Level/, "Level 2");
    await waitFor(() =>
      expect(listRequests.at(-1)).toBe(
        `${FIRST_PAGE_QUERY.replace("&limit", "&level=level-2&limit")}`,
      ),
    );
  });

  it("searches by verb, after the typing settles", async () => {
    const user = userEvent.setup();
    const { listRequests } = renderConjugationsList();
    await table();
    await user.type(
      screen.getByRole("searchbox", { name: "Search verbs" }),
      "hab",
    );
    await waitFor(
      () => expect(listRequests.at(-1)).toContain("search=hab"),
      DEBOUNCED,
    );
  });

  it("offers a language switch only when there is more than one, and a tense switch only for a language with several", async () => {
    renderConjugationsList();
    await table();
    expect(screen.queryByRole("combobox", { name: /Language/ })).toBeNull();
    expect(screen.queryByRole("combobox", { name: /Tense/ })).toBeNull();
  });

  it("switches language, dropping the level and tense that belonged to the old one", async () => {
    navigation.reset(
      "language=lang-es&tense=present_indicative&level=level-1",
      PATH,
    );
    const user = userEvent.setup();
    renderConjugationsList({
      languages: TWO_LANGUAGES,
      pages: { "0": coveragePage([verbRow(1)]) },
    });
    await table();
    await choose(user, /Language/, "French");
    await waitFor(
      () =>
        expect(navigation.push).toHaveBeenLastCalledWith(
          `${PATH}?language=lang-fr`,
          { scroll: true },
        ),
      DEBOUNCED,
    );
  });

  it("offers the tenses a language has, when it has several", async () => {
    renderConjugationsList({
      languages: [
        {
          id: "lang-es",
          name: "Spanish",
          tenses: [TENSE, { code: "preterite", label: "Preterite" }],
        },
      ],
    });
    await table();
    expect(screen.getByRole("combobox", { name: /Tense/ })).toBeInTheDocument();
  });
});

describe("ConjugationsListScreen — empty and failed", () => {
  it("says there are no verbs yet, when there are none and nothing is filtered", async () => {
    renderConjugationsList({ pages: { "0": coveragePage([]) } });
    expect(
      await screen.findByText("No verbs in this language yet"),
    ).toBeInTheDocument();
  });

  it("says nothing matches, when a filter is why", async () => {
    navigation.reset("language=lang-es&coverage=pending", PATH);
    renderConjugationsList({ pages: { "0": coveragePage([]) } });
    expect(
      await screen.findByText("No verbs match these filters"),
    ).toBeInTheDocument();
  });

  it("tells a page past the end from an empty list, and offers the way back", async () => {
    navigation.reset("language=lang-es&offset=25", PATH);
    renderConjugationsList({
      pages: { "25": coveragePage([], { total: 25 }) },
    });
    expect(
      await screen.findByText("There is nothing more on this page"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
  });

  it("answers a denial in place — never an empty list — and offers no retry", async () => {
    renderConjugationsList({
      failList: () => new AdminApiError("FORBIDDEN", 403),
    });
    expect(
      await screen.findByText(
        "You don't have access to this part of the admin console.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("answers an outage in place, with a retry that brings the list back", async () => {
    const user = userEvent.setup();
    let failing = true;
    renderConjugationsList({
      failList: () => (failing ? new AdminApiError("SERVER_ERROR", 500) : null),
    });
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    // Still failing: still the error, still the retry.
    expect(
      await screen.findByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await table();
  });
});

// Keeps `VERB_ID` in the fixtures used by the editor's tests from looking unused here.
void VERB_ID;
