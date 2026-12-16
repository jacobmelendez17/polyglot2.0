import { useEffect, useRef } from "react";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const requireUser = vi.hoisted(() => vi.fn());
const startConjugationSession = vi.hoisted(() => vi.fn());
const redirect = vi.hoisted(() => vi.fn());
const mounted = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/domains/users/server", () => ({ requireUser }));
vi.mock("@/domains/practice/conjugation/server", () => ({
  startConjugationSession,
}));
// The session and the empty state have their own tests; here they only have to
// show what they were handed.
vi.mock(
  "@/components/practice/conjugation/lesson/conjugation-lesson-session",
  () => ({
    ConjugationLessonSession: (props: {
      initial: { sessionId: string };
      setupHref: string;
      sessionHref: string;
    }) => {
      // Counts mounts, so a test can tell a new session from the same one
      // shown again: a changed `key` remounts, an unchanged one does not.
      const firstSession = useRef(props.initial.sessionId);
      useEffect(() => mounted(firstSession.current), []);
      return (
        <div
          data-testid="session"
          data-session={props.initial.sessionId}
          data-setup={props.setupHref}
          data-address={props.sessionHref}
        />
      );
    },
  }),
);
vi.mock(
  "@/components/practice/conjugation/exercise/conjugation-exercise-session",
  () => ({
    ConjugationExerciseSession: (props: {
      initial: { sessionId: string };
      setupHref: string;
      sessionHref: string;
    }) => {
      const firstSession = useRef(props.initial.sessionId);
      useEffect(() => mounted(firstSession.current), []);
      return (
        <div
          data-testid="exercises"
          data-session={props.initial.sessionId}
          data-setup={props.setupHref}
          data-address={props.sessionHref}
        />
      );
    },
  }),
);
vi.mock(
  "@/components/practice/conjugation/lesson/conjugation-lesson-empty",
  () => ({
    ConjugationLessonEmpty: (props: { setupHref: string }) => (
      <div data-testid="empty" data-setup={props.setupHref} />
    ),
  }),
);

import ConjugationSessionPage, { metadata } from "./page";

const VERB_A = "00000000-0000-4000-8000-00000000000a";
const SESSION = {
  kind: "session",
  token: "t",
  sessionId: "session-1",
  study: {},
  characterHelpers: [],
  languageCode: "es-MX",
};
const EXERCISES = {
  kind: "exercises",
  sessionId: "exercises-1",
  steps: [],
  characterHelpers: [],
};

beforeEach(() => {
  for (const fn of [requireUser, startConjugationSession, redirect, mounted]) {
    fn.mockReset();
  }
  requireUser.mockResolvedValue({ id: "user-1", activeLanguageId: "lang-1" });
  startConjugationSession.mockResolvedValue(SESSION);
  // Like Next's, `redirect` never returns.
  redirect.mockImplementation((href: string) => {
    throw new Error(`NEXT_REDIRECT ${href}`);
  });
});

async function pageFor(searchParams: Record<string, string | string[]> = {}) {
  return ConjugationSessionPage({
    searchParams: Promise.resolve(searchParams),
  });
}

describe("Grammar Practice session page", () => {
  it("builds the session from the signed-in learner's own account, in the language they are learning", async () => {
    render(await pageFor());

    expect(startConjugationSession).toHaveBeenCalledTimes(1);
    expect(startConjugationSession).toHaveBeenCalledWith({
      userId: "user-1",
      languageId: "lang-1",
      params: { mode: "new", tense: "all", type: "all", verbIds: [] },
    });
  });

  it("takes only the choice from the address: mode, filters and ticked verbs", async () => {
    render(
      await pageFor({ mode: "specific", type: "irregular", verb: VERB_A }),
    );

    expect(startConjugationSession).toHaveBeenCalledWith(
      expect.objectContaining({
        params: {
          mode: "specific",
          tense: "all",
          type: "irregular",
          verbIds: [VERB_A],
        },
      }),
    );
  });

  it("reads nonsense in the address as the defaults rather than failing", async () => {
    render(
      await pageFor({ mode: "bogus", tense: "Not A Tense!", verb: "nope" }),
    );

    expect(startConjugationSession).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { mode: "new", tense: "all", type: "all", verbIds: [] },
      }),
    );
  });

  it("reads nothing for someone who is not signed in", async () => {
    requireUser.mockRejectedValue(new Error("Not signed in"));

    await expect(pageFor()).rejects.toThrow("Not signed in");
    expect(startConjugationSession).not.toHaveBeenCalled();
  });

  it("shows the lesson first, with the way back and the way to start again for the same choice", async () => {
    render(await pageFor({ type: "irregular" }));

    const session = screen.getByTestId("session");
    expect(session).toHaveAttribute("data-session", "session-1");
    expect(session).toHaveAttribute(
      "data-setup",
      "/practice/conjugation?type=irregular",
    );
    expect(session).toHaveAttribute(
      "data-address",
      "/practice/conjugation/session?type=irregular",
    );
    expect(redirect).not.toHaveBeenCalled();
  });

  it("treats a new lesson as a new session, so a finished one's state is not kept", async () => {
    const view = render(await pageFor());
    expect(mounted).toHaveBeenCalledTimes(1);

    // The same address, visited again after the lesson was finished.
    startConjugationSession.mockResolvedValue({
      ...SESSION,
      sessionId: "session-2",
    });
    view.rerender(await pageFor());

    expect(mounted).toHaveBeenCalledTimes(2);
    expect(mounted).toHaveBeenLastCalledWith("session-2");
    expect(screen.getByTestId("session")).toHaveAttribute(
      "data-session",
      "session-2",
    );
  });

  it("runs the session's exercises once no lesson is ahead, with the same way back and way to start again", async () => {
    startConjugationSession.mockResolvedValue(EXERCISES);

    render(await pageFor({ mode: "review" }));

    const exercises = screen.getByTestId("exercises");
    expect(exercises).toHaveAttribute("data-session", "exercises-1");
    expect(exercises).toHaveAttribute(
      "data-setup",
      "/practice/conjugation?mode=review",
    );
    expect(exercises).toHaveAttribute(
      "data-address",
      "/practice/conjugation/session?mode=review",
    );
    expect(screen.queryByTestId("session")).not.toBeInTheDocument();
  });

  it("treats practicing again as a new session, so a finished one's answers are not kept", async () => {
    startConjugationSession.mockResolvedValue(EXERCISES);
    const view = render(await pageFor());
    expect(mounted).toHaveBeenCalledTimes(1);

    startConjugationSession.mockResolvedValue({
      ...EXERCISES,
      sessionId: "exercises-2",
    });
    view.rerender(await pageFor());

    expect(mounted).toHaveBeenCalledTimes(2);
    expect(mounted).toHaveBeenLastCalledWith("exercises-2");
  });

  it("says there is nothing to practice, and leads back to the same choice", async () => {
    startConjugationSession.mockResolvedValue({ kind: "empty" });

    render(await pageFor({ mode: "specific", verb: VERB_A }));

    expect(screen.getByTestId("empty")).toHaveAttribute(
      "data-setup",
      `/practice/conjugation?mode=specific&verb=${VERB_A}`,
    );
    expect(screen.queryByTestId("session")).not.toBeInTheDocument();
  });

  it.each(["locked", "unsupported_language"])(
    "sends a learner Grammar Practice is closed to (%s) to the setup page, which says why",
    async (reason) => {
      startConjugationSession.mockResolvedValue({
        kind: "unavailable",
        reason,
      });

      await expect(pageFor({ mode: "specific", verb: VERB_A })).rejects.toThrow(
        "NEXT_REDIRECT /practice/conjugation",
      );
      // Nothing of the address is carried: the setup page shows the lock itself.
      expect(redirect).toHaveBeenCalledWith("/practice/conjugation");
    },
  );

  it("has its own title", () => {
    expect(metadata.title).toBe("Grammar Practice session — Polyglot");
  });
});
