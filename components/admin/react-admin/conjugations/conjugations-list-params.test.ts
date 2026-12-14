import { describe, expect, it } from "vitest";

import { CONJUGATION_SEARCH_MAX } from "@/domains/admin";

import { COVERAGE_LABELS, COVERAGE_ORDER } from "./conjugation-labels";
import {
  applyConjugationFilterChange,
  conjugationListCodec,
  hasActiveConjugationFilters,
  parseConjugationListParams,
  serializeConjugationListParams,
  type ConjugationListLookups,
} from "./conjugations-list-params";
import { CONJUGATION_COVERAGE_STATUSES } from "@/domains/curriculum/conjugation";

const LOOKUPS: ConjugationListLookups = {
  languages: [
    {
      id: "lang-es",
      tenses: [{ code: "present_indicative" }, { code: "preterite" }],
    },
    { id: "lang-fr", tenses: [{ code: "present" }] },
  ],
  levels: [{ id: "level-1" }, { id: "level-2" }],
};

const parse = (search: string) =>
  parseConjugationListParams(new URLSearchParams(search), LOOKUPS);

describe("parseConjugationListParams", () => {
  it("reads every filter and the offset", () => {
    expect(
      parse(
        "language=lang-es&tense=preterite&level=level-1&coverage=changes_pending&search=hab&offset=50",
      ),
    ).toEqual({
      filters: {
        language: "lang-es",
        tense: "preterite",
        level: "level-1",
        coverage: "changes_pending",
        search: "hab",
      },
      offset: 50,
    });
  });

  it("falls back to the first language, and to that language's first tense", () => {
    expect(parse("").filters).toEqual({
      language: "lang-es",
      tense: "present_indicative",
    });
    expect(parse("language=lang-xx").filters.language).toBe("lang-es");
    expect(parse("language=lang-fr").filters.tense).toBe("present");
  });

  it("never forwards a tense the language does not offer", () => {
    expect(parse("language=lang-fr&tense=preterite").filters.tense).toBe(
      "present",
    );
  });

  it("drops what it cannot honour — another language's level, or an unknown state", () => {
    expect(
      parse("language=lang-es&level=other-level&coverage=draft").filters,
    ).toEqual({ language: "lang-es", tense: "present_indicative" });
  });

  it("trims a search, drops a blank one, and cuts a long one to what the endpoint takes", () => {
    expect(parse("search=%20%20hab%20").filters.search).toBe("hab");
    expect(parse("search=%20%20").filters.search).toBeUndefined();
    expect(parse(`search=${"x".repeat(300)}`).filters.search).toHaveLength(
      CONJUGATION_SEARCH_MAX,
    );
  });

  it("reads an offset as a whole page, never negative or not a number", () => {
    expect(parse("offset=0").offset).toBe(0);
    expect(parse("offset=25").offset).toBe(25);
    expect(parse("offset=30").offset).toBe(25);
    expect(parse("offset=-25").offset).toBe(0);
    expect(parse("offset=abc").offset).toBe(0);
  });

  it("copes with no languages at all", () => {
    expect(
      parseConjugationListParams(new URLSearchParams(""), {
        languages: [],
        levels: [],
      }),
    ).toEqual({
      filters: {
        language: "",
        tense: undefined,
        level: undefined,
        coverage: undefined,
        search: undefined,
      },
      offset: 0,
    });
  });
});

describe("serializeConjugationListParams", () => {
  it("writes the canonical order, omitting what is empty", () => {
    expect(
      serializeConjugationListParams(
        {
          search: "hab",
          coverage: "pending",
          level: "level-1",
          tense: "present_indicative",
          language: "lang-es",
        },
        25,
      ).toString(),
    ).toBe(
      "language=lang-es&tense=present_indicative&level=level-1&coverage=pending&search=hab&offset=25",
    );
    expect(
      serializeConjugationListParams({ language: "lang-es" }, 0).toString(),
    ).toBe("language=lang-es");
  });

  it("round-trips through the parser", () => {
    const state = parse(
      "language=lang-es&level=level-2&coverage=missing&search=ser&offset=25",
    );
    expect(
      parse(
        serializeConjugationListParams(state.filters, state.offset).toString(),
      ),
    ).toEqual(state);
  });
});

describe("applyConjugationFilterChange", () => {
  const previous = {
    language: "lang-es",
    tense: "preterite",
    level: "level-1",
    coverage: "pending" as const,
    search: "hab",
  };

  it("applies an edit to the filters it names", () => {
    expect(
      applyConjugationFilterChange(previous, {
        language: "lang-es",
        level: "level-2",
        coverage: "",
        search: "  ser ",
      }),
    ).toEqual({
      language: "lang-es",
      tense: "preterite",
      level: "level-2",
      coverage: undefined,
      search: "ser",
    });
  });

  it("clears the level and the tense with a language switch — they belong to the old one", () => {
    expect(
      applyConjugationFilterChange(previous, {
        language: "lang-fr",
        level: "level-1",
        tense: "preterite",
      }),
    ).toMatchObject({
      language: "lang-fr",
      tense: undefined,
      level: undefined,
    });
  });

  it("keeps the tense when the form does not offer it", () => {
    expect(
      applyConjugationFilterChange(previous, { language: "lang-es" }).tense,
    ).toBe("preterite");
  });
});

describe("hasActiveConjugationFilters", () => {
  it("counts the filters that narrow the list, and not the language or tense", () => {
    expect(hasActiveConjugationFilters({ language: "l", tense: "t" })).toBe(
      false,
    );
    expect(hasActiveConjugationFilters({ language: "l", level: "x" })).toBe(
      true,
    );
    expect(
      hasActiveConjugationFilters({ language: "l", coverage: "missing" }),
    ).toBe(true);
    expect(hasActiveConjugationFilters({ language: "l", search: "ser" })).toBe(
      true,
    );
  });
});

describe("conjugationListCodec", () => {
  it("is the three functions above, bound to the lookups", () => {
    const codec = conjugationListCodec(LOOKUPS);
    expect(
      codec.parse(new URLSearchParams("level=level-1")).filters.level,
    ).toBe("level-1");
    expect(codec.serialize({ language: "lang-es" }, 25).toString()).toBe(
      "language=lang-es&offset=25",
    );
    expect(
      codec.applyChange({ language: "lang-es" }, { coverage: "missing" })
        .coverage,
    ).toBe("missing");
  });
});

describe("the coverage labels", () => {
  it("name every state exactly once, in the order work comes first", () => {
    expect([...COVERAGE_ORDER].sort()).toEqual(
      [...CONJUGATION_COVERAGE_STATUSES].sort(),
    );
    expect(new Set(COVERAGE_ORDER).size).toBe(COVERAGE_ORDER.length);
    expect(Object.keys(COVERAGE_LABELS).sort()).toEqual(
      [...CONJUGATION_COVERAGE_STATUSES].sort(),
    );
    expect(COVERAGE_ORDER[0]).toBe("missing");
  });
});
