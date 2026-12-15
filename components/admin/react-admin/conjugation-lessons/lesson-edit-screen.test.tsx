import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CONJUGATION_LESSON_LIMITS } from "@/domains/curriculum/conjugation";

import { AdminApiError } from "../admin-api-error";
import { navigation } from "../test-support/next-navigation";
import {
  LANGUAGE_ID,
  TENER_ID,
  WRITTEN_SHARED,
  content,
  draftedSharedEditor,
  incompleteSharedEditor,
  newSharedEditor,
  pendingIrregularEditor,
  pendingSharedEditor,
  publishedSharedEditor,
} from "./lesson-fixtures";
import { STALE, renderLessonEditor } from "./lesson-test-harness";

// `vi.mock` is hoisted above the imports, so the factory loads the navigation
// stand-in itself; it resolves to the same instance the test imports above.
vi.mock("next/navigation", async () =>
  (await import("../test-support/next-navigation")).nextNavigationMock(),
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

beforeEach(() => {
  navigation.reset(
    `language=${LANGUAGE_ID}&tense=present_indicative`,
    "/admin/conjugations/lessons/ar",
  );
});

/* -------------------------------------------------------------------------- */
/* Finding things                                                             */
/* -------------------------------------------------------------------------- */

const editorForm = () => screen.findByRole("form", { name: "Lesson" });
const status = () => screen.getByRole("region", { name: "Status" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const dialog = (name: string) => screen.findByRole("dialog", { name });
const field = (label: string) => screen.getByRole("textbox", { name: label });
const example = (position: number) =>
  screen.getByRole("group", { name: `Example ${position}` });
const sentence = (position: number) =>
  within(example(position)).getByRole("textbox", { name: "Sentence" });
const translation = (position: number) =>
  within(example(position)).getByRole("textbox", {
    name: "English translation",
  });

const SAVE = () => button("Save");

async function replace(
  user: ReturnType<typeof userEvent.setup>,
  input: HTMLElement,
  text: string,
) {
  await user.clear(input);
  if (text) await user.type(input, text);
}

// Puts text in a field in one step. `user.type` sends every character through
// the whole editor (it re-checks the lesson on each), which is slow enough on a
// loaded machine to run past the test's time limit; a paste is one change, and
// leaves the same value.
async function enter(
  user: ReturnType<typeof userEvent.setup>,
  input: HTMLElement,
  text: string,
) {
  await user.click(input);
  await user.paste(text);
}

/* -------------------------------------------------------------------------- */

describe("LessonEditScreen — a lesson nobody has started", () => {
  it("shows the sections of a shared lesson, empty, with nothing to save yet", async () => {
    renderLessonEditor({ editor: newSharedEditor(), role: "writer" });
    await editorForm();

    expect(within(status()).getByText("Not started")).toBeInTheDocument();
    expect(field("When this tense is used")).toHaveValue("");
    expect(field("How the endings work")).toHaveValue("");
    // The four sections about irregularity belong to a verb's own lesson.
    expect(screen.queryByRole("textbox", { name: "Stem changes" })).toBeNull();
    expect(SAVE()).toBeDisabled();
    // Nothing has been saved, so there is nothing to publish, archive or discard.
    expect(screen.queryByRole("region", { name: "Publishing" })).toBeNull();
  });

  it("says what learners are shown beside the text, so no one writes it out", async () => {
    renderLessonEditor({ editor: newSharedEditor(), role: "writer" });
    await editorForm();

    const shown = screen.getByRole("region", {
      name: "Shown with this lesson",
    });
    expect(
      within(shown).getByText(/You don't write them\./),
    ).toBeInTheDocument();
    const endings = within(shown).getByLabelText("Endings");
    expect(within(endings).getByText("yo")).toBeInTheDocument();
    expect(within(endings).getByText("-o")).toBeInTheDocument();
    expect(within(endings).getByText("-amos")).toBeInTheDocument();
  });

  it("saves what is written as pending, with the lesson, tense and a key, and says so", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: newSharedEditor(),
      role: "writer",
    });
    await editorForm();

    await enter(user, field("When this tense is used"), "What is true now.");
    await enter(
      user,
      field("How the endings work"),
      "Drop -ar, add the ending.",
    );
    await user.click(button("Add example"));
    await enter(user, sentence(1), "Yo hablo.");
    await enter(user, translation(1), "I speak.");
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();

    await user.click(SAVE());

    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(view.commands).toHaveLength(1);
    expect(view.commands[0]).toEqual({
      path: "/conjugation-lessons/ar",
      method: "PATCH",
      body: {
        language: LANGUAGE_ID,
        tense: "present_indicative",
        expectedVersion: null,
        content: content({
          tenseUsage: "What is true now.",
          explanation: "Drop -ar, add the ending.",
          examples: [{ sentence: "Yo hablo.", translation: "I speak." }],
        }),
        idempotencyKey: expect.stringMatching(UUID),
      },
    });
    // The form was reloaded from the server: pending, version 1, nothing unsaved.
    expect(within(status()).getByText("Pending")).toBeInTheDocument();
    expect(within(status()).getByText("Ready to publish.")).toBeInTheDocument();
    expect(screen.queryByText("You have unsaved changes.")).toBeNull();
    expect(view.reads).toHaveLength(2);
  });

  it("lets a lesson be written a section at a time, and says what publishing still needs", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: newSharedEditor(),
      role: "writer",
    });
    await editorForm();

    await user.type(field("How the endings work"), "Drop -ar, add the ending.");
    await user.click(SAVE());

    await screen.findByText("Saved.");
    expect(view.commands).toHaveLength(1);
    expect(within(status()).getByText("To publish, fix:")).toBeInTheDocument();
    expect(
      within(status()).getByText(
        "When this tense is used: write it before publishing.",
      ),
    ).toBeInTheDocument();
    expect(
      within(status()).getByText(
        "Add at least one example sentence before publishing.",
      ),
    ).toBeInTheDocument();
  });

  it("does not send a save with a problem in it, and says where the problem is", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: newSharedEditor(),
      role: "writer",
    });
    await editorForm();

    await user.click(field("When this tense is used"));
    await user.paste("x".repeat(CONJUGATION_LESSON_LIMITS.tenseUsage + 1));
    const message = `When this tense is used can be at most ${CONJUGATION_LESSON_LIMITS.tenseUsage} characters.`;
    // Said as soon as it is true, beside the text.
    expect(await screen.findByText(message)).toBeInTheDocument();

    await user.click(SAVE());

    expect(view.commands).toHaveLength(0);
    expect(screen.getByText("Fix these before saving:")).toBeInTheDocument();
    // Both beside the section and in the list.
    expect(screen.getAllByText(message)).toHaveLength(2);
  });

  it("asks for both halves of an example, on the example", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: newSharedEditor(),
      role: "writer",
    });
    await editorForm();

    await user.click(button("Add example"));
    await user.type(sentence(1), "Yo hablo.");
    await user.click(SAVE());

    expect(
      await within(example(1)).findByText(
        "Example 1: write both the sentence and its English translation, or remove it.",
      ),
    ).toBeInTheDocument();
    expect(view.commands).toHaveLength(0);
  });
});

describe("LessonEditScreen — rows", () => {
  it("moves focus into a new example, and back to Add example after removing one", async () => {
    const user = userEvent.setup();
    renderLessonEditor({ editor: newSharedEditor(), role: "writer" });
    await editorForm();

    await user.click(button("Add example"));
    await waitFor(() => expect(sentence(1)).toHaveFocus());
    await user.click(button("Add example"));
    await waitFor(() => expect(sentence(2)).toHaveFocus());

    await user.click(button("Remove example 1"));

    await waitFor(() => expect(button("Add example")).toHaveFocus());
    expect(screen.queryByRole("group", { name: "Example 2" })).toBeNull();
  });

  it("stops offering new examples at the most a lesson may hold", async () => {
    const examples = Array.from(
      { length: CONJUGATION_LESSON_LIMITS.exampleCount },
      (_, index) => ({
        sentence: `Frase ${index + 1}`,
        translation: `Phrase ${index + 1}`,
      }),
    );
    renderLessonEditor({
      editor: pendingSharedEditor({
        content: content({ ...WRITTEN_SHARED, examples }),
      }),
      role: "writer",
    });
    await editorForm();

    expect(button("Add example")).toBeDisabled();
  });

  it("saves common mistakes and usage notes as lists, dropping a blank one", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: pendingSharedEditor({
        content: content({
          ...WRITTEN_SHARED,
          commonMistakes: [],
          usageNotes: [],
        }),
      }),
      role: "writer",
    });
    await editorForm();

    await user.click(button("Add common mistake"));
    await enter(user, field("Common mistake 1"), "Forgetting the -s.");
    await user.click(button("Add common mistake"));
    // The second is left blank.
    await user.click(button("Add usage note"));
    await enter(user, field("Usage note 1"), "The pronoun is often dropped.");
    await user.click(SAVE());

    await screen.findByText("Saved.");
    const sent = view.commands[0]!.body.content as ReturnType<typeof content>;
    expect(sent.commonMistakes).toEqual(["Forgetting the -s."]);
    expect(sent.usageNotes).toEqual(["The pronoun is often dropped."]);
  });

  it("numbers a problem with a note as the person sees the rows", async () => {
    const user = userEvent.setup();
    renderLessonEditor({
      editor: pendingSharedEditor({
        content: content({ ...WRITTEN_SHARED, commonMistakes: [] }),
      }),
      role: "writer",
    });
    await editorForm();

    await user.click(button("Add common mistake"));
    await user.click(button("Add common mistake"));
    await enter(
      user,
      field("Common mistake 2"),
      "x".repeat(CONJUGATION_LESSON_LIMITS.listItem + 1),
    );

    expect(
      await screen.findByText(
        `Common mistakes, item 2: at most ${CONJUGATION_LESSON_LIMITS.listItem} characters.`,
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
  });
});

describe("LessonEditScreen — a lesson that is saved", () => {
  it("publishes after a confirmation that says what it does", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: pendingSharedEditor(),
      role: "admin",
    });
    await editorForm();
    expect(within(status()).getByText("Ready to publish.")).toBeInTheDocument();

    await user.click(button("Publish"));
    const confirm = await dialog("Publish this lesson?");
    expect(
      within(confirm).getByText(/before they practice regular -AR verbs/),
    ).toBeInTheDocument();
    await user.click(within(confirm).getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Published.")).toBeInTheDocument();
    expect(view.commands).toEqual([
      {
        path: "/conjugation-lessons/ar/publish",
        method: "POST",
        body: {
          language: LANGUAGE_ID,
          tense: "present_indicative",
          expectedVersion: 1,
          idempotencyKey: expect.stringMatching(UUID),
        },
      },
    ]);
    expect(within(status()).getByText("Published")).toBeInTheDocument();
  });

  it("will not publish what is not ready, and lists what stands in the way", async () => {
    renderLessonEditor({ editor: incompleteSharedEditor(), role: "admin" });
    await editorForm();

    expect(button("Publish")).toBeDisabled();
    expect(within(status()).getByText("To publish, fix:")).toBeInTheDocument();
    expect(
      within(status()).getByText(
        "How the endings work: write it before publishing.",
      ),
    ).toBeInTheDocument();
  });

  it("switches off publishing and archiving while there are unsaved edits, and says why", async () => {
    const user = userEvent.setup();
    renderLessonEditor({ editor: pendingSharedEditor(), role: "admin" });
    await editorForm();

    await user.type(field("When this tense is used"), " More.");

    expect(button("Publish")).toBeDisabled();
    expect(button("Archive")).toBeDisabled();
    expect(
      screen.getByText("Save or revert your edits to publish or archive."),
    ).toBeInTheDocument();

    await user.click(button("Revert edits"));

    expect(field("When this tense is used")).toHaveValue(
      WRITTEN_SHARED.tenseUsage,
    );
    expect(button("Publish")).toBeEnabled();
  });

  it("archives a live lesson with a reason, after saying what it means for learners", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: publishedSharedEditor(),
      role: "admin",
    });
    await editorForm();

    await user.click(button("Archive"));
    const confirm = await dialog("Archive this lesson?");
    expect(
      within(confirm).getByText(
        "Learners who haven't taken it can't start regular -AR verbs until it is published again.",
      ),
    ).toBeInTheDocument();
    expect(
      within(confirm).getByText(
        "Learners who already took it keep that, but can't read it again until it is published again.",
      ),
    ).toBeInTheDocument();
    await user.type(
      within(confirm).getByRole("textbox", { name: "Reason (optional)" }),
      "Needs a rewrite",
    );
    await user.click(within(confirm).getByRole("button", { name: "Archive" }));

    expect(
      await screen.findByText("Archived. Learners no longer see it."),
    ).toBeInTheDocument();
    expect(view.commands[0]).toMatchObject({
      path: "/conjugation-lessons/ar/archive",
      body: { expectedVersion: 3, reason: "Needs a rewrite" },
    });
  });

  it("sends no reason when none was given", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: publishedSharedEditor(),
      role: "admin",
    });
    await editorForm();

    await user.click(button("Archive"));
    await user.click(
      within(await dialog("Archive this lesson?")).getByRole("button", {
        name: "Archive",
      }),
    );

    await screen.findByText("Archived. Learners no longer see it.");
    expect(view.commands[0]!.body).not.toHaveProperty("reason");
  });
});

describe("LessonEditScreen — a live lesson with an unpublished edit", () => {
  it("lists what is waiting, and offers to publish or discard it", async () => {
    renderLessonEditor({ editor: draftedSharedEditor(), role: "admin" });
    await editorForm();

    expect(within(status()).getByText("Changes waiting")).toBeInTheDocument();
    const waiting = within(status()).getByRole("list", {
      name: "Unpublished changes",
    });
    expect(
      within(waiting).getByText("How the endings work: changed"),
    ).toBeInTheDocument();
    expect(button("Publish changes")).toBeEnabled();
    expect(button("Discard unpublished changes")).toBeEnabled();
  });

  it("names the changes in the publish confirmation", async () => {
    const user = userEvent.setup();
    renderLessonEditor({ editor: draftedSharedEditor(), role: "admin" });
    await editorForm();

    await user.click(button("Publish changes"));

    const confirm = await dialog("Publish these changes?");
    expect(
      within(confirm).getByText("How the endings work: changed"),
    ).toBeInTheDocument();
  });

  it("discards the edit and leaves what learners read alone", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: draftedSharedEditor(),
      role: "writer",
    });
    await editorForm();

    await user.click(button("Discard unpublished changes"));
    await user.click(
      within(await dialog("Discard unpublished changes?")).getByRole("button", {
        name: "Discard changes",
      }),
    );

    expect(
      await screen.findByText("Unpublished changes discarded."),
    ).toBeInTheDocument();
    expect(view.commands[0]).toMatchObject({
      path: "/conjugation-lessons/ar/discard-draft",
      body: { expectedVersion: 4 },
    });
    expect(within(status()).getByText("Published")).toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Unpublished changes" }),
    ).toBeNull();
    expect(field("How the endings work")).toHaveValue(
      WRITTEN_SHARED.explanation,
    );
  });

  it("turns a save into a draft: the lesson stays live, with changes waiting", async () => {
    const user = userEvent.setup();
    renderLessonEditor({ editor: publishedSharedEditor(), role: "writer" });
    await editorForm();
    expect(within(status()).getByText("Published")).toBeInTheDocument();

    await replace(user, field("How the endings work"), "A new explanation.");
    await user.click(SAVE());

    await screen.findByText("Saved.");
    expect(within(status()).getByText("Changes waiting")).toBeInTheDocument();
    expect(
      within(status()).getByText("How the endings work: changed"),
    ).toBeInTheDocument();
  });
});

describe("LessonEditScreen — who may do what", () => {
  it("lets a writer save, and tells them publishing is an Admin's", async () => {
    const user = userEvent.setup();
    renderLessonEditor({ editor: pendingSharedEditor(), role: "writer" });
    await editorForm();

    expect(
      screen.getByText(
        "Only an Admin can publish, archive or restore a lesson.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Archive" })).toBeNull();

    await user.type(field("When this tense is used"), " More.");
    expect(SAVE()).toBeEnabled();
  });

  it("shows a developer the lesson and lets them change nothing", async () => {
    renderLessonEditor({ editor: pendingSharedEditor(), role: "developer" });
    await editorForm();

    expect(
      screen.getByText("You can view this lesson but not change it."),
    ).toBeInTheDocument();
    expect(field("When this tense is used")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add example" })).toBeNull();
  });

  it("locks an archived lesson, and lets an Admin restore it as pending", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: pendingSharedEditor({
        record: { status: "archived", version: 5, hasDraft: false },
        readiness: { ready: false, issues: [] },
      }),
      role: "admin",
    });
    await editorForm();

    expect(
      screen.getByText(/This lesson is archived, so it can't be edited\./),
    ).toBeInTheDocument();
    expect(field("When this tense is used")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();

    await user.click(button("Restore"));
    await user.click(
      within(await dialog("Restore this lesson?")).getByRole("button", {
        name: "Restore",
      }),
    );

    expect(
      await screen.findByText(
        "Restored as pending. Publish it to make it live again.",
      ),
    ).toBeInTheDocument();
    expect(view.commands[0]).toMatchObject({
      path: "/conjugation-lessons/ar/restore",
      body: { expectedVersion: 5 },
    });
    expect(within(status()).getByText("Pending")).toBeInTheDocument();
  });
});

describe("LessonEditScreen — when the server says no", () => {
  it("refuses a save on a version someone else has since changed, and lets the person choose to reload", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: pendingSharedEditor(),
      role: "writer",
    });
    await editorForm();
    await replace(user, field("How the endings work"), "My version.");

    view.changeServer((current) => ({
      ...current,
      record: { ...current.record!, version: 5 },
      content: { ...current.content, explanation: "Someone else's." },
    }));
    await user.click(SAVE());

    expect(
      await screen.findByText(/This lesson changed after you opened it/),
    ).toBeInTheDocument();
    // What was typed is still there, to copy out before reloading.
    expect(field("How the endings work")).toHaveValue("My version.");
    expect(screen.queryByText("Saved.")).toBeNull();

    await user.click(button("Reload latest"));
    await waitFor(() =>
      expect(field("How the endings work")).toHaveValue("Someone else's."),
    );
    expect(
      screen.queryByText(/This lesson changed after you opened it/),
    ).toBeNull();
  });

  it("offers only a reload — never a retry on an old version — when a publish is stale", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: pendingSharedEditor(),
      role: "admin",
    });
    await editorForm();
    view.changeServer((current) => ({
      ...current,
      record: { ...current.record!, version: 4 },
    }));

    await user.click(button("Publish"));
    const confirm = await dialog("Publish this lesson?");
    await user.click(within(confirm).getByRole("button", { name: "Publish" }));

    expect(
      await within(confirm).findByText(/changed after you opened it/),
    ).toBeInTheDocument();
    expect(
      within(confirm).queryByRole("button", { name: "Try again" }),
    ).toBeNull();
    const readsBefore = view.reads.length;
    await user.click(
      within(confirm).getByRole("button", { name: "Reload this page" }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(view.reads.length).toBeGreaterThan(readsBefore));
    // The editor now holds the new version: publishing again is a fresh, correct request.
    await user.click(button("Publish"));
    await user.click(
      within(await dialog("Publish this lesson?")).getByRole("button", {
        name: "Publish",
      }),
    );
    await screen.findByText("Published.");
    expect(view.commands.at(-1)!.body.expectedVersion).toBe(4);
  });

  it("keeps what was typed after a failure, retries it under the same key, and a changed save under a new one", async () => {
    const user = userEvent.setup();
    let failures = 2;
    const view = renderLessonEditor({
      editor: pendingSharedEditor(),
      role: "writer",
      refuse: () => {
        if (failures-- > 0) throw new AdminApiError("NETWORK_ERROR", 0);
      },
    });
    await editorForm();
    await replace(user, field("How the endings work"), "First try.");

    await user.click(SAVE());
    expect(
      await screen.findByText(/Couldn't reach the server/),
    ).toBeInTheDocument();
    expect(field("How the endings work")).toHaveValue("First try.");
    // Nothing is reported as saved, and the failure does not hide what is unsaved.
    expect(screen.queryByText("Saved.")).toBeNull();
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();

    // The identical request again: the same intent, so the same key.
    await user.click(SAVE());
    await waitFor(() => expect(view.commands).toHaveLength(2));
    expect(view.commands[1]!.body.idempotencyKey).toBe(
      view.commands[0]!.body.idempotencyKey,
    );

    // A different request: a new intent, so a new key.
    await user.type(field("How the endings work"), " Edited.");
    await user.click(SAVE());
    await waitFor(() => expect(view.commands).toHaveLength(3));
    expect(view.commands[2]!.body.idempotencyKey).not.toBe(
      view.commands[0]!.body.idempotencyKey,
    );
    // Three saves and two rounds of typing in the full form: ~1 s alone, but
    // more than the 5 s default when the whole suite is running in parallel (it
    // timed out there once in a full run, and passed on its own).
  }, 15_000);

  it("gives a refusal of a save its own words when the server explains it", async () => {
    const user = userEvent.setup();
    renderLessonEditor({
      editor: pendingSharedEditor(),
      role: "writer",
      refuse: () => {
        throw STALE();
      },
    });
    await editorForm();
    await user.type(field("When this tense is used"), " More.");

    await user.click(SAVE());

    expect(
      await screen.findByText(/This lesson changed after you opened it/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Reloading replaces what you typed\./),
    ).toBeInTheDocument();
  });

  it.each([
    [
      "a lesson that does not exist",
      new AdminApiError("NOT_FOUND", 404),
      "That record could not be found.",
    ],
    [
      "a denial",
      new AdminApiError("FORBIDDEN", 403),
      "You don't have access to this part of the admin console.",
    ],
  ])(
    "answers %s in place, with no form and nothing to retry",
    async (_name, error, message) => {
      renderLessonEditor({ failRead: () => error });

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByRole("form", { name: "Lesson" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    },
  );

  it("shows what it is waiting for while the lesson loads", async () => {
    let release!: () => void;
    const readGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderLessonEditor({ readGate });

    expect(await screen.findByText("Loading the lesson…")).toBeInTheDocument();
    release();
    await editorForm();
    expect(screen.queryByText("Loading the lesson…")).toBeNull();
  });
});

describe("LessonEditScreen — a verb's own lesson", () => {
  it("offers the sections about irregularity, and names the explanation for what it is", async () => {
    renderLessonEditor({ editor: pendingIrregularEditor(), role: "writer" });
    await editorForm();

    for (const label of [
      "What makes it irregular",
      "Stem changes",
      "Spelling changes",
      "Irregular endings",
      "Similar patterns you already know",
    ]) {
      expect(field(label)).toBeInTheDocument();
    }
    expect(
      screen.queryByRole("textbox", { name: "How the endings work" }),
    ).toBeNull();
    expect(field("Stem changes")).toHaveValue("e → ie in tú, él and ustedes.");
  });

  it("shows the verb's forms, marks what differs from the regular pattern, and links to the forms", async () => {
    renderLessonEditor({ editor: pendingIrregularEditor(), role: "writer" });
    await editorForm();

    const forms = screen.getByLabelText("Forms");
    expect(within(forms).getByText("nosotros / nosotras")).toBeInTheDocument();
    // The irregular form says so in words, the regular one does not.
    expect(
      within(forms).getAllByText(/differs from the regular pattern/),
    ).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: "Edit the forms of “tener”" }),
    ).toHaveAttribute(
      "href",
      `/admin/conjugations/${TENER_ID}?tense=present_indicative`,
    );
  });

  it("says when the verb has no forms to show yet", async () => {
    renderLessonEditor({
      editor: pendingIrregularEditor({ reference: null }),
      role: "writer",
    });
    await editorForm();

    expect(
      screen.getByText(/No forms are saved for “tener” yet/),
    ).toBeInTheDocument();
  });

  it("saves under the verb's own key", async () => {
    const user = userEvent.setup();
    const view = renderLessonEditor({
      editor: pendingIrregularEditor(),
      role: "writer",
    });
    await editorForm();

    await user.type(field("Spelling changes"), "g before o.");
    await user.click(SAVE());

    await screen.findByText("Saved.");
    expect(view.commands[0]!.path).toBe(`/conjugation-lessons/${TENER_ID}`);
  });
});
