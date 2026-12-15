import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const requireUser = vi.hoisted(() => vi.fn());
const getConjugationLessonReplay = vi.hoisted(() => vi.fn());
const notFound = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/domains/users/server", () => ({ requireUser }));
vi.mock("@/domains/practice/conjugation/server", () => ({
  getConjugationLessonReplay,
}));
vi.mock(
  "@/components/practice/conjugation/lesson/conjugation-lesson-replay",
  () => ({
    ConjugationLessonReplayView: (props: {
      replay: { study: { title: string } };
      setupHref: string;
    }) => (
      <div
        data-testid="replay"
        data-title={props.replay.study.title}
        data-setup={props.setupHref}
      />
    ),
  }),
);

import ConjugationLessonPage, { metadata } from "./page";

const REPLAY = {
  study: { title: "Regular -AR verbs · Present indicative" },
  languageCode: "es-MX",
};

beforeEach(() => {
  for (const fn of [requireUser, getConjugationLessonReplay, notFound]) {
    fn.mockReset();
  }
  requireUser.mockResolvedValue({ id: "user-1", activeLanguageId: "lang-1" });
  getConjugationLessonReplay.mockResolvedValue(REPLAY);
  // Like Next's, `notFound` never returns.
  notFound.mockImplementation(() => {
    throw new Error("NEXT_NOT_FOUND");
  });
});

async function pageFor(
  lessonKey: string,
  searchParams: { tense?: string | string[] } = {},
) {
  return ConjugationLessonPage({
    params: Promise.resolve({ lessonKey }),
    searchParams: Promise.resolve(searchParams),
  });
}

describe("Completed lesson page", () => {
  it("asks for the lesson in the signed-in learner's own record, in the language they are learning", async () => {
    render(await pageFor("ar", { tense: "present_indicative" }));

    expect(getConjugationLessonReplay).toHaveBeenCalledTimes(1);
    expect(getConjugationLessonReplay).toHaveBeenCalledWith({
      userId: "user-1",
      languageId: "lang-1",
      lessonKey: "ar",
      tenseCode: "present_indicative",
    });
    expect(screen.getByTestId("replay")).toHaveAttribute(
      "data-title",
      "Regular -AR verbs · Present indicative",
    );
    expect(screen.getByTestId("replay")).toHaveAttribute(
      "data-setup",
      "/practice/conjugation",
    );
  });

  it("takes the first when the tense is given more than once", async () => {
    render(await pageFor("ar", { tense: ["present_indicative", "preterite"] }));

    expect(getConjugationLessonReplay).toHaveBeenCalledWith(
      expect.objectContaining({ tenseCode: "present_indicative" }),
    );
  });

  it("passes an absent tense as nothing, for the server to refuse", async () => {
    render(await pageFor("ar"));

    expect(getConjugationLessonReplay).toHaveBeenCalledWith(
      expect.objectContaining({ tenseCode: "" }),
    );
  });

  it("is a 404 when there is nothing to show — not completed, withdrawn, unknown, or the wrong tense alike", async () => {
    getConjugationLessonReplay.mockResolvedValue(null);

    await expect(
      pageFor("ar", { tense: "present_indicative" }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("replay")).not.toBeInTheDocument();
  });

  it("reads nothing for someone who is not signed in", async () => {
    requireUser.mockRejectedValue(new Error("Not signed in"));

    await expect(pageFor("ar")).rejects.toThrow("Not signed in");
    expect(getConjugationLessonReplay).not.toHaveBeenCalled();
  });

  it("has its own title", () => {
    expect(metadata.title).toBe("Grammar lesson — Polyglot");
  });
});
