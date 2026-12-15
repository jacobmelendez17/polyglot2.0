import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ConjugationLessonSession } from "./conjugation-lesson-session";
import {
  COMPLETION,
  LESSON_TOKEN,
  SESSION_INITIAL,
  question,
  quizResult,
  stats,
} from "./conjugation-lesson-fixtures";

const SETUP_HREF = "/practice/conjugation?mode=new";
const SESSION_HREF = "/practice/conjugation/session?mode=new";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  startQuiz: vi.fn(),
  submitAnswer: vi.fn(),
  complete: vi.fn(),
  cancelSpeech: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("@/app/(focus)/practice/conjugation/session/actions", () => ({
  startConjugationLessonQuizAction: (...args: unknown[]) =>
    mocks.startQuiz(...args),
  submitConjugationLessonAnswerAction: (...args: unknown[]) =>
    mocks.submitAnswer(...args),
  completeConjugationLessonAction: (...args: unknown[]) =>
    mocks.complete(...args),
}));
vi.mock("@/providers/speech/speech-synthesis-provider", () => ({
  browserSpeechSynthesisProvider: {
    isSupported: () => true,
    speak: vi.fn(),
    cancel: (...args: unknown[]) => mocks.cancelSpeech(...args),
  },
}));

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
  vi.restoreAllMocks();
});

const ok = <T,>(data: T) => ({ ok: true as const, data });
const fail = (code: string, message: string) => ({
  ok: false as const,
  error: { code, message },
});

function renderSession() {
  return render(
    <ConjugationLessonSession
      initial={SESSION_INITIAL}
      setupHref={SETUP_HREF}
      sessionHref={SESSION_HREF}
    />,
  );
}

function answerBox(label: string) {
  return screen.findByRole("textbox", { name: `Conjugated form: ${label}` });
}

/** Reads the lesson, starts the quiz, and waits for its first form. */
async function startQuiz(user: ReturnType<typeof userEvent.setup>) {
  mocks.startQuiz.mockResolvedValue(ok(quizResult()));
  await user.click(screen.getByRole("button", { name: "Start quiz" }));
  return answerBox("hablar, yo");
}

/** What the server answers once the last form has been typed. */
const FINISHED = quizResult({
  token: "final-token",
  phase: "complete",
  currentQuestion: undefined,
  quizStats: stats({ satisfiedCount: 6, attempts: 6, correctAttempts: 6 }),
  feedback: { kind: "correct" },
});

describe("ConjugationLessonSession — reading the lesson", () => {
  it("opens on the lesson, with a way into the quiz and nothing asked of the server", () => {
    renderSession();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Regular -AR verbs · Present indicative",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start quiz" })).toBeEnabled();
    expect(mocks.startQuiz).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("starts the quiz with the token it was given and shows the first form to type", async () => {
    const user = userEvent.setup();
    renderSession();

    const input = await startQuiz(user);

    expect(mocks.startQuiz).toHaveBeenCalledTimes(1);
    expect(mocks.startQuiz).toHaveBeenCalledWith({ token: LESSON_TOKEN });
    expect(input).toHaveFocus();
    expect(screen.getByText("hablar · to speak")).toBeInTheDocument();
    expect(screen.getByText("Present indicative")).toBeInTheDocument();
    // Nothing answered yet: no accuracy to show.
    expect(screen.getByText("0 / 6 · —")).toBeInTheDocument();
    // The lesson is gone; the quiz is chromeless.
    expect(
      screen.queryByRole("button", { name: "Start quiz" }),
    ).not.toBeInTheDocument();
  });

  it("says plainly that nothing was saved when the quiz cannot start", async () => {
    mocks.startQuiz.mockResolvedValue(
      fail("LESSON_STATE_EXPIRED", "Your lesson session has expired."),
    );
    const user = userEvent.setup();
    renderSession();

    await user.click(screen.getByRole("button", { name: "Start quiz" }));

    expect(
      await screen.findByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your lesson session has expired."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/only recorded once its quiz is finished/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Start the lesson again" }),
    ).toHaveAttribute("href", SESSION_HREF);
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("offers a plain retry, not a restart, for a failure a retry may fix", async () => {
    mocks.startQuiz.mockResolvedValue(
      fail("RATE_LIMITED", "Please slow down and try again shortly."),
    );
    const user = userEvent.setup();
    renderSession();

    await user.click(screen.getByRole("button", { name: "Start quiz" }));

    expect(
      await screen.findByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Start the lesson again" }),
    ).not.toBeInTheDocument();
  });
});

describe("ConjugationLessonSession — the quiz", () => {
  it("sends exactly what was typed, with the signed token and question the server last gave", async () => {
    mocks.submitAnswer.mockResolvedValue(
      ok(
        quizResult({
          token: "after-first",
          currentQuestion: question("nosotros"),
          quizStats: stats({
            satisfiedCount: 1,
            attempts: 1,
            correctAttempts: 1,
          }),
          feedback: { kind: "correct" },
        }),
      ),
    );
    const user = userEvent.setup();
    renderSession();
    const input = await startQuiz(user);

    await user.type(input, "  hablo {Enter}");

    await screen.findByText("Correct!");
    // Grading, trimming and accents are the server's business: the screen
    // sends the raw text and the identifiers it was handed, nothing else.
    expect(mocks.submitAnswer).toHaveBeenCalledTimes(1);
    expect(mocks.submitAnswer).toHaveBeenCalledWith({
      token: "quiz-token",
      questionId: "hablar::yo",
      answer: "  hablo ",
    });
  });

  it("keeps the answered form and its tally on screen until the learner has seen the feedback", async () => {
    mocks.submitAnswer.mockResolvedValue(
      ok(
        quizResult({
          token: "after-first",
          currentQuestion: question("nosotros"),
          quizStats: stats({
            satisfiedCount: 1,
            attempts: 1,
            correctAttempts: 1,
          }),
          feedback: { kind: "correct" },
        }),
      ),
    );
    const user = userEvent.setup();
    renderSession();
    const input = await startQuiz(user);

    await user.type(input, "hablo{Enter}");
    await screen.findByText("Correct!");

    // The server has already moved on; the screen has not.
    expect(screen.getByText("0 / 6 · —")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Conjugated form: hablar, yo" }),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute("readonly");

    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await answerBox("hablar, nosotros / nosotras")).toBeInTheDocument();
    expect(screen.getByText("1 / 6 · 100%")).toBeInTheDocument();
    expect(screen.queryByText("Correct!")).not.toBeInTheDocument();
    // The next question is asked with the token the server returned.
    mocks.submitAnswer.mockResolvedValue(
      ok(
        quizResult({
          token: "after-second",
          currentQuestion: question("tu"),
          quizStats: stats({
            satisfiedCount: 2,
            attempts: 2,
            correctAttempts: 2,
          }),
          feedback: { kind: "correct" },
        }),
      ),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Conjugated form: hablar, nosotros / nosotras",
      }),
      "hablamos{Enter}",
    );
    await screen.findByText("Correct!");
    expect(mocks.submitAnswer).toHaveBeenLastCalledWith({
      token: "after-first",
      questionId: "hablar::nosotros",
      answer: "hablamos",
    });
  });

  it("lets the learner advance with Enter once they have seen the feedback", async () => {
    mocks.submitAnswer.mockResolvedValue(
      ok(
        quizResult({
          token: "after-first",
          currentQuestion: question("nosotros"),
          quizStats: stats({
            satisfiedCount: 1,
            attempts: 1,
            correctAttempts: 1,
          }),
          feedback: { kind: "correct" },
        }),
      ),
    );
    const user = userEvent.setup();
    renderSession();
    const input = await startQuiz(user);

    await user.type(input, "hablo{Enter}");
    await screen.findByText("Correct!");
    await user.keyboard("{Enter}");

    expect(await answerBox("hablar, nosotros / nosotras")).toBeInTheDocument();
  });

  it("tells a wrong answer by what was entered and what was expected, and says it will come back", async () => {
    mocks.submitAnswer.mockResolvedValue(
      ok(
        quizResult({
          token: "after-first",
          // A wrong answer is not satisfied: the same form is asked again later.
          currentQuestion: question("nosotros"),
          quizStats: stats({
            satisfiedCount: 0,
            attempts: 1,
            correctAttempts: 0,
          }),
          feedback: {
            kind: "incorrect",
            userAnswer: "hablé",
            expectedAnswer: "hablo",
          },
        }),
      ),
    );
    const user = userEvent.setup();
    renderSession();
    const input = await startQuiz(user);

    await user.type(input, "hablé{Enter}");

    const feedback = await screen.findByText("Not quite");
    expect(feedback).toBeInTheDocument();
    const region = feedback.closest("[data-feedback]") as HTMLElement;
    expect(region).toHaveAttribute("data-feedback", "incorrect");
    expect(within(region).getByText("hablé")).toBeInTheDocument();
    expect(within(region).getByText("hablo")).toBeInTheDocument();
    expect(
      within(region).getByText(
        "Accents count. This question will come back later.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Continue" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    await answerBox("hablar, nosotros / nosotras");
    expect(screen.getByText("0 / 6 · 0%")).toBeInTheDocument();
  });

  it("does nothing for an empty or blank answer", async () => {
    const user = userEvent.setup();
    renderSession();
    const input = await startQuiz(user);

    await user.type(input, "{Enter}");
    await user.type(input, "   {Enter}");

    expect(mocks.submitAnswer).not.toHaveBeenCalled();
    expect(screen.queryByText("Not quite")).not.toBeInTheDocument();
  });

  it("shows no feedback and changes nothing when the server too calls an answer empty", async () => {
    mocks.submitAnswer.mockResolvedValue(
      ok(
        quizResult({
          token: "ignored",
          currentQuestion: question("nosotros"),
          feedback: { kind: "empty" },
        }),
      ),
    );
    const user = userEvent.setup();
    renderSession();
    const input = await startQuiz(user);

    await user.type(input, "x{Enter}");
    await waitFor(() => expect(mocks.submitAnswer).toHaveBeenCalledTimes(1));

    // Still on the same form, with the same tally, and nothing to continue from.
    expect(
      await screen.findByRole("textbox", {
        name: "Conjugated form: hablar, yo",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("0 / 6 · —")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Continue" }),
    ).not.toBeInTheDocument();
  });

  it("offers the accent helpers it was given and puts a chosen letter in the answer", async () => {
    const user = userEvent.setup();
    renderSession();
    const input = await startQuiz(user);

    const helpers = screen.getByRole("group", { name: "Character helpers" });
    await user.type(input, "habl");
    await user.click(within(helpers).getByRole("button", { name: "é" }));

    expect(input).toHaveValue("habl" + "é");
  });

  it("shows a failed answer as a failure, not as a wrong answer", async () => {
    mocks.submitAnswer.mockResolvedValue(
      fail("LESSON_STATE_INVALID", "Your lesson session is no longer valid."),
    );
    const user = userEvent.setup();
    renderSession();
    const input = await startQuiz(user);

    await user.type(input, "hablo{Enter}");

    expect(
      await screen.findByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Not quite")).not.toBeInTheDocument();
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});

describe("ConjugationLessonSession — finishing", () => {
  async function answerLastForm(user: ReturnType<typeof userEvent.setup>) {
    mocks.submitAnswer.mockResolvedValue(ok(FINISHED));
    const input = await startQuiz(user);
    await user.type(input, "hablo{Enter}");
    await screen.findByText("Correct!");
  }

  it("records nothing while the last feedback is still on screen", async () => {
    const user = userEvent.setup();
    renderSession();

    await answerLastForm(user);

    expect(
      screen.getByRole("button", { name: "Continue" }),
    ).toBeInTheDocument();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("asks for the lesson to be recorded once the last feedback has been seen — with one key made for the lesson", async () => {
    const randomUUID = vi.spyOn(crypto, "randomUUID");
    mocks.complete.mockResolvedValue(ok(COMPLETION));
    const user = userEvent.setup();
    renderSession();
    await answerLastForm(user);

    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByRole("heading", { name: "Lesson complete" }),
    ).toBeInTheDocument();
    expect(mocks.complete).toHaveBeenCalledTimes(1);
    const [request] = mocks.complete.mock.calls[0] as [
      { token: string; idempotencyKey: string },
    ];
    // The token the server returned with the last answer, never the first.
    expect(request.token).toBe("final-token");
    expect(request.idempotencyKey).toMatch(UUID);
    // One key per logical completion, made once for the life of the lesson:
    // a key made per render or per attempt would make every retry look new.
    expect(randomUUID).toHaveBeenCalledTimes(1);
    expect(request.idempotencyKey).toBe(randomUUID.mock.results[0].value);
  });

  it("says it is saving while the completion is in flight, and asks only once", async () => {
    let resolveCompletion!: (value: ReturnType<typeof ok>) => void;
    mocks.complete.mockReturnValue(
      new Promise((resolve) => {
        resolveCompletion = resolve;
      }),
    );
    const user = userEvent.setup();
    const view = renderSession();
    await answerLastForm(user);

    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saving your lesson…",
    );
    // Re-rendering the lesson must not file a second completion.
    view.rerender(
      <ConjugationLessonSession
        initial={SESSION_INITIAL}
        setupHref={SETUP_HREF}
        sessionHref={SESSION_HREF}
      />,
    );
    expect(mocks.complete).toHaveBeenCalledTimes(1);

    resolveCompletion(ok(COMPLETION));
    expect(
      await screen.findByRole("heading", { name: "Lesson complete" }),
    ).toBeInTheDocument();
    expect(mocks.complete).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Saving your lesson…")).not.toBeInTheDocument();
  });

  it("shows the result the server recorded", async () => {
    mocks.complete.mockResolvedValue(
      ok({
        ...COMPLETION,
        accuracy: 67,
        remainingLessonCount: 2,
        nextHref: SESSION_HREF,
      }),
    );
    const user = userEvent.setup();
    renderSession();
    await answerLastForm(user);

    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("67%")).toBeInTheDocument();
    expect(
      screen.getByText("2 more lessons are waiting in this session."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next lesson" })).toHaveAttribute(
      "href",
      SESSION_HREF,
    );
  });

  it("does not claim the lesson was recorded when the server could not record it", async () => {
    mocks.complete.mockResolvedValue(
      fail("LESSON_STATE_EXPIRED", "Your lesson session has expired."),
    );
    const user = userEvent.setup();
    renderSession();
    await answerLastForm(user);

    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Lesson complete" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Start the lesson again" }),
    ).toHaveAttribute("href", SESSION_HREF);
    expect(mocks.complete).toHaveBeenCalledTimes(1);
  });
});

describe("ConjugationLessonSession — leaving", () => {
  it("asks before leaving the lesson and goes to the setup page only when the learner confirms", async () => {
    const user = userEvent.setup();
    renderSession();

    await user.click(screen.getByRole("button", { name: "Exit lesson" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Exit this lesson?",
    });
    expect(mocks.push).not.toHaveBeenCalled();

    await user.click(
      within(dialog).getByRole("button", { name: "Keep studying" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(mocks.push).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Exit lesson" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Exit lesson",
      }),
    );

    expect(mocks.push).toHaveBeenCalledTimes(1);
    expect(mocks.push).toHaveBeenCalledWith(SETUP_HREF);
    // Leaving records nothing.
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("can also be left from the quiz", async () => {
    const user = userEvent.setup();
    renderSession();
    await startQuiz(user);

    await user.click(screen.getByRole("button", { name: "Exit lesson" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Exit lesson",
      }),
    );

    expect(mocks.push).toHaveBeenCalledWith(SETUP_HREF);
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("stops any pronunciation still playing when the lesson goes away", () => {
    const view = renderSession();
    mocks.cancelSpeech.mockClear();

    view.unmount();

    expect(mocks.cancelSpeech).toHaveBeenCalled();
  });
});
