import { describe, expect, it } from "vitest";

import {
  buildConjugationSetupHref,
  parseConjugationSetupParams,
} from "./conjugation-setup-params";
import type { ConjugationSetupParams } from "./conjugation-types";

const ID_A = "0b6f1c5e-1d3a-4f6b-9a39-2f2a7a1d9c11";
const ID_B = "5c2d9b7a-6e44-4c0e-8d52-3a9b1f0e7d22";

const DEFAULTS: ConjugationSetupParams = {
  mode: "new",
  tense: "all",
  type: "all",
  verbIds: [],
};

describe("parseConjugationSetupParams", () => {
  it("defaults an empty query to New items, every tense, every type, nothing ticked", () => {
    expect(parseConjugationSetupParams({})).toEqual(DEFAULTS);
  });

  it.each(["new", "review", "specific", "mixed", "mastered"])(
    "accepts the mode %s",
    (mode) => {
      expect(parseConjugationSetupParams({ mode }).mode).toBe(mode);
    },
  );

  it.each(["", "NEW", "all", "random", "specific ", "../admin"])(
    "falls back to New items for the mode %j",
    (mode) => {
      expect(parseConjugationSetupParams({ mode }).mode).toBe("new");
    },
  );

  it("accepts a well-formed tense code and drops a malformed one", () => {
    expect(
      parseConjugationSetupParams({ tense: "present_indicative" }).tense,
    ).toBe("present_indicative");
    for (const bad of ["", "Present", "1abc", "a-b", "a b", "x".repeat(65)]) {
      expect(parseConjugationSetupParams({ tense: bad }).tense).toBe("all");
    }
  });

  it("accepts only the three verb types", () => {
    expect(parseConjugationSetupParams({ type: "regular" }).type).toBe(
      "regular",
    );
    expect(parseConjugationSetupParams({ type: "irregular" }).type).toBe(
      "irregular",
    );
    expect(parseConjugationSetupParams({ type: "other" }).type).toBe("all");
  });

  it("uses the first value of a repeated single-value parameter", () => {
    expect(
      parseConjugationSetupParams({ mode: ["review", "mixed"] }).mode,
    ).toBe("review");
  });

  it("reads ticked verbs from one value or a repeated parameter, lower-cased and de-duplicated", () => {
    expect(parseConjugationSetupParams({ verb: ID_A }).verbIds).toEqual([ID_A]);
    expect(
      parseConjugationSetupParams({
        verb: [ID_A, ID_B.toUpperCase(), ID_A],
      }).verbIds,
    ).toEqual([ID_A, ID_B]);
  });

  it("drops anything that is not a UUID", () => {
    expect(
      parseConjugationSetupParams({
        verb: ["", "not-a-uuid", "1; DROP TABLE users", ID_A, "123"],
      }).verbIds,
    ).toEqual([ID_A]);
  });

  it("bounds how many verbs one URL can carry", () => {
    const many = Array.from(
      { length: 500 },
      (_, index) =>
        `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`,
    );

    expect(parseConjugationSetupParams({ verb: many }).verbIds).toHaveLength(
      200,
    );
  });
});

describe("buildConjugationSetupHref", () => {
  it("is the bare route for the defaults", () => {
    expect(buildConjugationSetupHref(DEFAULTS)).toBe("/practice/conjugation");
  });

  it("carries only what differs from the defaults", () => {
    expect(
      buildConjugationSetupHref({
        ...DEFAULTS,
        mode: "review",
        tense: "present_indicative",
        type: "irregular",
      }),
    ).toBe(
      "/practice/conjugation?mode=review&tense=present_indicative&type=irregular",
    );
  });

  it("carries ticked verbs only in Specific mode", () => {
    expect(
      buildConjugationSetupHref({
        ...DEFAULTS,
        mode: "specific",
        verbIds: [ID_A, ID_B],
      }),
    ).toBe(`/practice/conjugation?mode=specific&verb=${ID_A}&verb=${ID_B}`);
    expect(
      buildConjugationSetupHref({
        ...DEFAULTS,
        mode: "mixed",
        verbIds: [ID_A],
      }),
    ).toBe("/practice/conjugation?mode=mixed");
  });

  it("round-trips through the parser", () => {
    const params: ConjugationSetupParams = {
      mode: "specific",
      tense: "present_indicative",
      type: "regular",
      verbIds: [ID_A, ID_B],
    };
    const query = buildConjugationSetupHref(params).split("?")[1]!;
    const search = new URLSearchParams(query);

    expect(
      parseConjugationSetupParams({
        mode: search.get("mode") ?? undefined,
        tense: search.get("tense") ?? undefined,
        type: search.get("type") ?? undefined,
        verb: search.getAll("verb"),
      }),
    ).toEqual(params);
  });
});
