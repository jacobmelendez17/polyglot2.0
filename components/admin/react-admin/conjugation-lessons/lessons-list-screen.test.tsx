import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminApiError } from "../admin-api-error";
import { navigation } from "../test-support/next-navigation";
import { LANGUAGE_ID, TENSE, lessonList } from "./lesson-fixtures";
import { TWO_LANGUAGES, renderLessonsList } from "./lesson-test-harness";

vi.mock("next/navigation", async () =>
  (await import("../test-support/next-navigation")).nextNavigationMock(),
);

beforeEach(() => {
  navigation.reset(`language=${LANGUAGE_ID}`, "/admin/conjugations/lessons");
});

const table = () => screen.findByRole("table", { name: "Shared lessons" });

describe("LessonsListScreen", () => {
  it("lists every shared lesson with where it stands, whether or not anyone has started it", async () => {
    renderLessonsList();

    const rows = within(await table())
      .getAllByRole("row")
      .slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText("Published")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("Pending")).toBeInTheDocument();
    // The lesson nobody has started is a row like any other: that is how a gap shows.
    expect(within(rows[2]!).getByText("Not started")).toBeInTheDocument();
  });

  it("counts the lessons in each state, so a missing one is seen at once", async () => {
    renderLessonsList();
    await table();

    const counts = screen.getByLabelText("Coverage counts");
    for (const [label, count] of [
      ["Not started", "1"],
      ["Pending", "1"],
      ["Changes waiting", "0"],
      ["Published", "1"],
      ["Archived", "0"],
    ] as const) {
      const term = within(counts).getByText(label);
      expect(term.nextElementSibling).toHaveTextContent(count);
    }
  });

  it("links each lesson to its own editor, for this language and tense", async () => {
    renderLessonsList({ tenseCode: TENSE.code });
    await table();

    expect(
      screen.getByRole("link", {
        name: "Edit Regular -ER verbs · Present indicative",
      }),
    ).toHaveAttribute(
      "href",
      `/admin/conjugations/lessons/er?language=${LANGUAGE_ID}&tense=present_indicative`,
    );
  });

  it("asks for the language and the tense it was given", async () => {
    const view = renderLessonsList({ tenseCode: TENSE.code });
    await table();

    expect(view.requests).toEqual([
      `/conjugation-lessons?language=${LANGUAGE_ID}&tense=present_indicative`,
    ]);
  });

  it("points to the verb's own lesson for an irregular verb, which is edited from the verb", async () => {
    renderLessonsList();
    await table();

    expect(screen.getByRole("link", { name: "Conjugations" })).toHaveAttribute(
      "href",
      `/admin/conjugations?language=${LANGUAGE_ID}&tense=present_indicative`,
    );
  });

  it("offers no language or tense choice when there is nothing to choose between", async () => {
    renderLessonsList();
    await table();

    expect(screen.queryByRole("navigation", { name: "Language" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Tense" })).toBeNull();
  });

  it("offers a choice of language and of tense when there is one", async () => {
    const second = { code: "preterite", label: "Preterite" };
    renderLessonsList({
      list: lessonList({ tenses: [TENSE, second] }),
      languages: TWO_LANGUAGES,
      tenseCode: TENSE.code,
    });
    await table();

    const languages = screen.getByRole("navigation", { name: "Language" });
    expect(
      within(languages).getByRole("link", { name: "Spanish" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(languages).getByRole("link", { name: "French" }),
    ).not.toHaveAttribute("aria-current");

    const tenses = screen.getByRole("navigation", { name: "Tense" });
    expect(
      within(tenses).getByRole("link", { name: "Present indicative" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(tenses).getByRole("link", { name: "Preterite" }),
    ).toHaveAttribute(
      "href",
      `/admin/conjugations/lessons?language=${LANGUAGE_ID}&tense=preterite`,
    );
  });

  it("says so, in words, when a language has no regular groups", async () => {
    renderLessonsList({ list: lessonList({ items: [] }) });

    expect(
      await screen.findByText(
        /has no regular verb groups, so it has no shared lessons/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows what it is waiting for while the list loads", async () => {
    let release!: () => void;
    const listGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderLessonsList({ listGate });

    expect(await screen.findByText("Loading lessons…")).toBeInTheDocument();
    release();
    await table();
    expect(screen.queryByText("Loading lessons…")).toBeNull();
  });

  it.each([
    [
      "a denial",
      new AdminApiError("FORBIDDEN", 403),
      "You don't have access to this part of the admin console.",
    ],
    [
      "a language that does not exist",
      new AdminApiError("NOT_FOUND", 404),
      "That record could not be found.",
    ],
  ])("answers %s in place, with no table", async (_name, error, message) => {
    renderLessonsList({ failList: () => error });

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("answers an outage in place, with a retry that brings the list back", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    const user = userEvent.setup();
    let failing = true;
    renderLessonsList({
      failList: () => (failing ? new AdminApiError("SERVER_ERROR", 500) : null),
    });

    const retry = await screen.findByRole("button", { name: "Try again" });
    failing = false;
    await user.click(retry);

    await table();
  });
});
