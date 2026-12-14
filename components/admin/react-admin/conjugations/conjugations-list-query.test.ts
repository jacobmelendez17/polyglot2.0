import { describe, expect, it } from "vitest";

import { AdminApiError } from "../admin-api-error";
import { buildConjugationsListQuery } from "./conjugations-list-query";

const SORT = { field: "level_position", order: "ASC" };

describe("buildConjugationsListQuery", () => {
  it("writes the filters in the endpoint's order and turns the page into an offset", () => {
    expect(
      buildConjugationsListQuery({
        filter: {
          search: "hab",
          coverage: "pending",
          level: "level-1",
          tense: "present_indicative",
          language: "lang-es",
        },
        sort: SORT,
        pagination: { page: 3, perPage: 25 },
      }),
    ).toBe(
      "language=lang-es&tense=present_indicative&level=level-1&coverage=pending&search=hab&limit=25&offset=50",
    );
  });

  it("sends no offset for the first page, and drops empty filters", () => {
    expect(
      buildConjugationsListQuery({
        filter: { language: "lang-es", level: "", search: undefined },
        pagination: { page: 1, perPage: 25 },
      }),
    ).toBe("language=lang-es&limit=25");
  });

  it.each([
    [
      "a sort it does not offer",
      { filter: { language: "l" }, sort: { field: "term", order: "ASC" } },
    ],
    [
      "the other direction",
      {
        filter: { language: "l" },
        sort: { field: "level_position", order: "DESC" },
      },
    ],
    [
      "a filter it does not have",
      { filter: { language: "l", status: "draft" } },
    ],
    ["no language", { filter: {} }],
    ["an empty language", { filter: { language: "" } }],
    [
      "page zero",
      { filter: { language: "l" }, pagination: { page: 0, perPage: 25 } },
    ],
  ])("refuses %s, as unsupported — never as a denial", (_name, params) => {
    let error: unknown;
    try {
      buildConjugationsListQuery(params);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(AdminApiError);
    expect((error as AdminApiError).kind).toBe("unsupported");
    expect((error as AdminApiError).status).toBe(405);
  });
});
