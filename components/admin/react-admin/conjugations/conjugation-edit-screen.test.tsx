import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminConjugationEditor } from "@/domains/admin";

import { AdminApiError } from "../admin-api-error";
import { navigation } from "../test-support/next-navigation";
import {
  HABLAR_RULES,
  LANGUAGE_ID,
  SUBJECTS,
  VERB_ID,
  archivedEditor,
  draftEditor,
  formsOf,
  liveEditor,
  newEditor,
  pendingEditor,
} from "./conjugation-fixtures";
import { renderConjugationEditor } from "./conjugation-test-harness";

// `vi.mock` is hoisted above the imports, so the factory loads the navigation
// stand-in itself; it resolves to the same instance the test imports above.
vi.mock("next/navigation", async () =>
  (await import("../test-support/next-navigation")).nextNavigationMock(),
);

const PATH = `/admin/conjugations/${VERB_ID}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

beforeEach(() => {
  navigation.reset("tense=present_indicative", PATH);
});

/* -------------------------------------------------------------------------- */
/* Finding things                                                             */
/* -------------------------------------------------------------------------- */

const editorForm = () => screen.findByRole("form", { name: "Conjugation" });
const row = (subject: string) => screen.getByRole("group", { name: subject });
const formInput = (subject: string) =>
  within(row(subject)).getByRole("textbox", { name: "Form" });
const variationsInput = (subject: string) =>
  within(row(subject)).getByRole("textbox", { name: "Other accepted answers" });
const status = () => screen.getByRole("region", { name: "Status" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const dialog = (name: string) => screen.findByRole("dialog", { name });

const SAVE = () => button("Save");

async function replace(
  user: ReturnType<typeof userEvent.setup>,
  input: HTMLElement,
  text: string,
) {
  await user.clear(input);
  if (text) await user.type(input, text);
}

/** The forms of a content, as the save command sends them. */
const sentForms = (forms: Record<string, string>) =>
  SUBJECTS.filter((subject) => forms[subject.code] !== undefined).map(
    (subject) => ({
      subjectCode: subject.code,
      form: forms[subject.code],
      acceptedVariations: [],
    }),
  );

/* -------------------------------------------------------------------------- */

describe("ConjugationEditScreen — a verb with nothing saved", () => {
  it("shows an empty chart, no classification chosen, and nothing to save yet", async () => {
    renderConjugationEditor({ editor: newEditor(), role: "writer" });
    await editorForm();

    expect(within(status()).getByText("Not started")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Regular" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Irregular" })).not.toBeChecked();
    for (const subject of SUBJECTS) {
      expect(formInput(subject.label)).toHaveValue("");
      expect(variationsInput(subject.label)).toHaveValue("");
    }
    expect(SAVE()).toBeDisabled();
    // Nothing has been saved, so there is nothing to publish, archive or discard.
    expect(screen.queryByRole("region", { name: "Publishing" })).toBeNull();
  });

  it("asks for the regular rules' forms on request, saves them as pending, and says so", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: newEditor(),
      role: "writer",
    });
    await editorForm();

    await user.click(screen.getByRole("radio", { name: "Regular" }));
    await user.click(button("Fill empty forms from the regular rules"));
    for (const subject of SUBJECTS) {
      expect(formInput(subject.label)).toHaveValue(HABLAR_RULES[subject.code]);
    }
    // Rules' output, and typed by no one: each says where it came from.
    expect(screen.getAllByText("Generated")).toHaveLength(6);
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();

    await user.click(SAVE());

    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(view.commands).toHaveLength(1);
    expect(view.commands[0]).toEqual({
      path: `/conjugations/${VERB_ID}`,
      method: "PATCH",
      body: {
        tense: "present_indicative",
        expectedVersion: null,
        classification: "regular",
        explanation: null,
        forms: sentForms(HABLAR_RULES),
        idempotencyKey: expect.stringMatching(UUID),
      },
    });
    // The form was reloaded from the server: pending, version 1, nothing unsaved.
    expect(within(status()).getByText("Pending")).toBeInTheDocument();
    expect(screen.queryByText("You have unsaved changes.")).toBeNull();
    expect(view.reads).toHaveLength(2);
  });

  it("never saves a classification nobody chose", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: newEditor(),
      role: "writer",
    });
    await editorForm();

    await user.type(formInput("yo"), "hablo");
    await user.click(SAVE());

    expect(
      await screen.findAllByText(
        "Choose whether this verb is regular or irregular.",
      ),
    ).not.toHaveLength(0);
    expect(screen.getByText("Fix these before saving:")).toBeInTheDocument();
    expect(view.commands).toHaveLength(0);
  });

  it("flags text that is not a verb form as it is typed, and sends nothing", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: newEditor(),
      role: "writer",
    });
    await editorForm();

    await user.click(screen.getByRole("radio", { name: "Irregular" }));
    await user.type(formInput("yo"), "hab1o");
    expect(
      within(row("yo")).getByText(/^use letters only/),
    ).toBeInTheDocument();

    await user.click(SAVE());
    expect(view.commands).toHaveLength(0);
    expect(screen.getByText("Fix these before saving:")).toBeInTheDocument();
  });

  it("shows where each form comes from as it is typed: typing over a generated form makes it authored", async () => {
    const user = userEvent.setup();
    renderConjugationEditor({ editor: newEditor(), role: "writer" });
    await editorForm();

    await user.click(screen.getByRole("radio", { name: "Regular" }));
    await user.click(button("Fill empty forms from the regular rules"));
    expect(screen.getAllByText("Generated")).toHaveLength(6);

    await replace(user, formInput("yo"), "hablé");
    expect(within(row("yo")).getByText("Authored")).toBeInTheDocument();
    expect(screen.getAllByText("Generated")).toHaveLength(5);

    // An irregular verb's forms are all authored, even ones the rules would produce.
    await user.click(screen.getByRole("radio", { name: "Irregular" }));
    expect(screen.queryByText("Generated")).toBeNull();
    expect(screen.getAllByText("Authored")).toHaveLength(6);
  });

  it("fills only what is empty, and offers the rule's form beside a different one", async () => {
    const user = userEvent.setup();
    renderConjugationEditor({ editor: newEditor(), role: "writer" });
    await editorForm();

    await user.click(screen.getByRole("radio", { name: "Regular" }));
    await user.type(formInput("yo"), "hablé");
    await user.click(button("Fill empty forms from the regular rules"));
    // What was typed is not replaced…
    expect(formInput("yo")).toHaveValue("hablé");
    expect(formInput("tú")).toHaveValue("hablas");
    // …and with nothing left to fill, the fill is not offered as an action.
    expect(button("Fill empty forms from the regular rules")).toBeDisabled();

    // The rule's form is one click away, for that row only.
    await user.click(
      within(row("yo")).getByRole("button", { name: "Use “hablo”" }),
    );
    expect(formInput("yo")).toHaveValue("hablo");
    expect(
      within(row("yo")).queryByRole("button", { name: /^Use/ }),
    ).toBeNull();
  });

  it("reads other accepted answers apart, and sends them with the form", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: newEditor(),
      role: "writer",
    });
    await editorForm();

    await user.click(screen.getByRole("radio", { name: "Irregular" }));
    await user.type(formInput("tú"), "hablás");
    await user.type(variationsInput("tú"), "hablas; vos hablás,");
    await user.type(
      screen.getByRole("textbox", { name: "Explanation" }),
      "Voseo.",
    );
    await user.click(SAVE());

    await screen.findByText("Saved.");
    expect(view.commands[0]!.body).toMatchObject({
      classification: "irregular",
      explanation: "Voseo.",
      forms: [
        {
          subjectCode: "tu",
          form: "hablás",
          acceptedVariations: ["hablas", "vos hablás"],
        },
      ],
    });
  });

  it("says when other accepted answers are typed with no form to go with them", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: newEditor(),
      role: "writer",
    });
    await editorForm();

    await user.click(screen.getByRole("radio", { name: "Irregular" }));
    await user.type(variationsInput("yo"), "hablo");
    await user.click(SAVE());
    expect(
      within(row("yo")).getByText(
        "Enter the form before other accepted answers.",
      ),
    ).toBeInTheDocument();
    expect(view.commands).toHaveLength(0);
  });
});

describe("ConjugationEditScreen — a verb the regular rules decline", () => {
  const TENER = newEditor({
    verb: {
      languageId: LANGUAGE_ID,
      languageCode: "es-MX",
      term: "tener",
      meaning: "to have",
      levelNumber: 2,
      status: "published",
    },
    generation: {
      status: "unavailable",
      reason: "known_irregular",
      message:
        "“tener” is a known irregular verb, so its forms can't be generated. Enter each form.",
    },
  });

  it("says why there is no suggestion, and offers none", async () => {
    renderConjugationEditor({ editor: TENER, role: "writer" });
    await editorForm();
    expect(
      screen.getByText(/“tener” is a known irregular verb/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Fill empty forms/ }),
    ).toBeNull();
  });

  it("will not call a known irregular verb regular, and saves it as irregular", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({ editor: TENER, role: "writer" });
    await editorForm();

    await user.click(screen.getByRole("radio", { name: "Regular" }));
    await user.type(formInput("yo"), "tengo");
    await user.click(SAVE());
    expect(
      (await screen.findAllByText(/irregular in this tense/)).length,
    ).toBeGreaterThan(0);
    expect(view.commands).toHaveLength(0);

    await user.click(screen.getByRole("radio", { name: "Irregular" }));
    expect(screen.queryByText(/irregular in this tense/)).toBeNull();
    await user.click(SAVE());
    await screen.findByText("Saved.");
    expect(view.commands[0]!.body).toMatchObject({
      classification: "irregular",
      forms: sentForms({ yo: "tengo" }),
    });
  });
});

describe("ConjugationEditScreen — who may do what", () => {
  it("lets a writer author, but offers no way to publish, archive or restore", async () => {
    renderConjugationEditor({ editor: pendingEditor(), role: "writer" });
    await editorForm();

    expect(SAVE()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Archive" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    expect(
      screen.getByText(
        "Only an Admin can publish, archive or restore a conjugation.",
      ),
    ).toBeInTheDocument();
  });

  it("turns an edit to a live conjugation into a waiting draft, and keeps showing what learners see", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: liveEditor(),
      role: "writer",
    });
    await editorForm();
    expect(within(status()).getByText("Published")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Live forms" })).toBeNull();

    await replace(user, formInput("yo"), "hablé");
    await user.click(SAVE());
    await screen.findByText("Saved.");

    // The save names the version the editor saw.
    expect(view.commands[0]!.body.expectedVersion).toBe(2);
    expect(within(status()).getByText("Changes waiting")).toBeInTheDocument();
    // The editor shows the draft; the panel still says what is live.
    expect(formInput("yo")).toHaveValue("hablé");
    const live = within(status()).getByLabelText("Live forms");
    expect(within(live).getByText("hablo")).toBeInTheDocument();
    expect(within(live).queryByText("hablé")).toBeNull();
    // A writer can throw their draft away, but not publish it.
    expect(button("Discard unpublished changes")).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^Publish/ })).toBeNull();
  });

  it("shows a role with no edit permission everything, and lets it change nothing", async () => {
    renderConjugationEditor({ editor: pendingEditor(), role: "developer" });
    await editorForm();
    expect(
      screen.getByText("You can view this conjugation but not change it."),
    ).toBeInTheDocument();
    expect(formInput("yo")).toBeDisabled();
    expect(variationsInput("yo")).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Regular" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
  });

  it("locks everything for a verb that is itself archived in the curriculum — Admin included", async () => {
    const base = pendingEditor();
    renderConjugationEditor({
      editor: pendingEditor({ verb: { ...base.verb, status: "archived" } }),
      role: "admin",
    });
    await editorForm();
    expect(
      screen.getByText(/This verb is archived in the curriculum/),
    ).toBeInTheDocument();
    expect(formInput("yo")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Archive" })).toBeNull();
    expect(screen.queryByText(/Only an Admin/)).toBeNull();
  });
});

describe("ConjugationEditScreen — publishing (Admin)", () => {
  it("publishes a pending conjugation after confirming, at the version the editor saw", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: pendingEditor(),
      role: "admin",
    });
    await editorForm();
    expect(within(status()).getByText("Ready to publish.")).toBeInTheDocument();

    await user.click(button("Publish"));
    const confirm = await dialog("Publish this conjugation?");
    expect(
      within(confirm).getByText(/Make “hablar” \(present indicative\)/),
    ).toBeInTheDocument();
    // Asking sends nothing.
    expect(view.commands).toHaveLength(0);

    await user.click(within(confirm).getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Published.")).toBeInTheDocument();
    expect(view.commands).toEqual([
      {
        path: `/conjugations/${VERB_ID}/publish`,
        method: "POST",
        body: {
          tense: "present_indicative",
          expectedVersion: 1,
          idempotencyKey: expect.stringMatching(UUID),
        },
      },
    ]);
    expect(within(status()).getByText("Published")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("will not publish an incomplete chart, and says what is missing", async () => {
    renderConjugationEditor({
      editor: pendingEditor({
        content: {
          classification: "regular",
          explanation: null,
          forms: formsOf({ yo: "hablo" }),
        },
        readiness: {
          ready: false,
          issues: [
            {
              code: "missing_form",
              subjectCode: "tu",
              message: "tú: enter the form before publishing.",
            },
          ],
        },
      }),
      role: "admin",
    });
    await editorForm();
    expect(within(status()).getByText("To publish, fix:")).toBeInTheDocument();
    expect(
      within(status()).getByText("tú: enter the form before publishing."),
    ).toBeInTheDocument();
    expect(button("Publish")).toBeDisabled();
  });

  it("acts on what is saved, so it waits while something typed is not", async () => {
    const user = userEvent.setup();
    renderConjugationEditor({ editor: pendingEditor(), role: "admin" });
    await editorForm();
    expect(button("Publish")).toBeEnabled();

    await replace(user, formInput("yo"), "hablé");
    expect(button("Publish")).toBeDisabled();
    expect(button("Archive")).toBeDisabled();
    expect(
      screen.getByText("Save or revert your edits to publish or archive."),
    ).toBeInTheDocument();

    await user.click(button("Revert edits"));
    expect(formInput("yo")).toHaveValue("hablo");
    expect(button("Publish")).toBeEnabled();
  });

  it("lists what publishing a draft would change before it does", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: draftEditor(),
      role: "admin",
    });
    await editorForm();
    expect(within(status()).getByText("Changes waiting")).toBeInTheDocument();

    await user.click(button("Publish changes"));
    const confirm = await dialog("Publish these changes?");
    expect(
      within(confirm).getByText("Classification: regular → irregular"),
    ).toBeInTheDocument();
    expect(
      within(confirm).getByText("Explanation changed"),
    ).toBeInTheDocument();
    expect(within(confirm).getByText("yo: hablo → hablé")).toBeInTheDocument();

    await user.click(within(confirm).getByRole("button", { name: "Publish" }));
    await screen.findByText("Published.");
    expect(view.commands[0]!.body.expectedVersion).toBe(3);
    expect(within(status()).getByText("Published")).toBeInTheDocument();
    expect(within(status()).queryByLabelText("Live forms")).toBeNull();
  });

  it("discards a draft after confirming — what learners see is untouched", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: draftEditor(),
      role: "admin",
    });
    await editorForm();
    expect(formInput("yo")).toHaveValue("hablé");

    await user.click(button("Discard unpublished changes"));
    const confirm = await dialog("Discard unpublished changes?");
    expect(
      within(confirm).getByText("What learners see now is not affected."),
    ).toBeInTheDocument();
    await user.click(
      within(confirm).getByRole("button", { name: "Discard changes" }),
    );

    expect(
      await screen.findByText("Unpublished changes discarded."),
    ).toBeInTheDocument();
    expect(view.commands[0]).toMatchObject({
      path: `/conjugations/${VERB_ID}/discard-draft`,
      body: { expectedVersion: 3 },
    });
    // The form starts again from what is live.
    expect(formInput("yo")).toHaveValue("hablo");
    expect(screen.getByRole("radio", { name: "Regular" })).toBeChecked();
    expect(within(status()).getByText("Published")).toBeInTheDocument();
  });

  it("archives with a reason, locks the form, and restores it as pending", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: liveEditor(),
      role: "admin",
    });
    await editorForm();

    await user.click(button("Archive"));
    const confirm = await dialog("Archive this conjugation?");
    expect(
      within(confirm).getByText("Learners can no longer practice it."),
    ).toBeInTheDocument();
    await user.type(
      within(confirm).getByRole("textbox", { name: "Reason (optional)" }),
      "Wrong forms",
    );
    await user.click(within(confirm).getByRole("button", { name: "Archive" }));

    expect(
      await screen.findByText("Archived. Learners no longer see it."),
    ).toBeInTheDocument();
    expect(view.commands[0]!.body).toEqual({
      tense: "present_indicative",
      expectedVersion: 2,
      reason: "Wrong forms",
      idempotencyKey: expect.stringMatching(UUID),
    });
    expect(within(status()).getByText("Archived")).toBeInTheDocument();
    expect(formInput("yo")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(
      screen.getByText(
        /This conjugation is archived, so it can’t be edited|This conjugation is archived, so it can't be edited/,
      ),
    ).toBeInTheDocument();

    await user.click(button("Restore"));
    const restore = await dialog("Restore this conjugation?");
    await user.click(within(restore).getByRole("button", { name: "Restore" }));
    expect(
      await screen.findByText(
        "Restored as pending. Publish it to make it live again.",
      ),
    ).toBeInTheDocument();
    expect(view.commands[1]).toMatchObject({
      path: `/conjugations/${VERB_ID}/restore`,
      body: { expectedVersion: 3 },
    });
    expect(within(status()).getByText("Pending")).toBeInTheDocument();
    expect(formInput("yo")).toBeEnabled();
  });

  it("archives with no reason by leaving the field out", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: pendingEditor(),
      role: "admin",
    });
    await editorForm();
    await user.click(button("Archive"));
    const confirm = await dialog("Archive this conjugation?");
    expect(
      within(confirm).getByText(
        "It was never live, so learners see no change.",
      ),
    ).toBeInTheDocument();
    await user.click(within(confirm).getByRole("button", { name: "Archive" }));
    await screen.findByText("Archived. Learners no longer see it.");
    expect(view.commands[0]!.body).not.toHaveProperty("reason");
  });
});

describe("ConjugationEditScreen — when the server says no", () => {
  it("refuses a save made on a version someone else has since changed, and lets the person choose to reload", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: pendingEditor(),
      role: "writer",
    });
    await editorForm();
    await replace(user, formInput("yo"), "hablé");

    view.changeServer((current) => ({
      ...current,
      record: { ...current.record!, version: 5 },
      content: {
        ...current.content,
        forms: formsOf({ ...HABLAR_RULES, yo: "otro" }),
      },
    }));
    await user.click(SAVE());

    expect(
      await screen.findByText(/This conjugation changed after you opened it/),
    ).toBeInTheDocument();
    // What was typed is still there, to copy out before reloading.
    expect(formInput("yo")).toHaveValue("hablé");
    expect(screen.queryByText("Saved.")).toBeNull();

    await user.click(button("Reload latest"));
    await waitFor(() => expect(formInput("yo")).toHaveValue("otro"));
    expect(
      screen.queryByText(/This conjugation changed after you opened it/),
    ).toBeNull();
  });

  it("offers only a reload — never a retry on an old version — when a publish is stale", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: pendingEditor(),
      role: "admin",
    });
    await editorForm();
    view.changeServer((current) => ({
      ...current,
      record: { ...current.record!, version: 4 },
    }));

    await user.click(button("Publish"));
    const confirm = await dialog("Publish this conjugation?");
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
      within(await dialog("Publish this conjugation?")).getByRole("button", {
        name: "Publish",
      }),
    );
    await screen.findByText("Published.");
    expect(view.commands.at(-1)!.body.expectedVersion).toBe(4);
  });

  it("keeps what was typed after a failure, retries it under the same key, and a changed save under a new one", async () => {
    const user = userEvent.setup();
    let failures = 2;
    const view = renderConjugationEditor({
      editor: pendingEditor(),
      role: "writer",
      refuse: () => {
        if (failures-- > 0) throw new AdminApiError("NETWORK_ERROR", 0);
      },
    });
    await editorForm();
    await replace(user, formInput("yo"), "hablé");

    await user.click(SAVE());
    expect(
      await screen.findByText(/Couldn't reach the server/),
    ).toBeInTheDocument();
    expect(formInput("yo")).toHaveValue("hablé");
    // Nothing is reported as saved, and the failure does not hide what is unsaved.
    expect(screen.queryByText("Saved.")).toBeNull();
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();

    // The identical request again: the same intent, so the same key.
    await user.click(SAVE());
    await waitFor(() => expect(view.commands).toHaveLength(2));
    expect(view.commands[1]!.body.idempotencyKey).toBe(
      view.commands[0]!.body.idempotencyKey,
    );

    // A changed request is a different intent.
    await replace(user, formInput("tú"), "hablás");
    await user.click(SAVE());
    await screen.findByText("Saved.");
    expect(view.commands[2]!.body.idempotencyKey).not.toBe(
      view.commands[0]!.body.idempotencyKey,
    );
  });

  it("answers a refusal of the content with the server's reason, keeping the form as typed", async () => {
    const user = userEvent.setup();
    renderConjugationEditor({
      editor: newEditor(),
      role: "writer",
      refuse: () => {
        throw new AdminApiError("VALIDATION_FAILED", 422, undefined, {
          serverMessage: "Archived items cannot be edited.",
        });
      },
    });
    await editorForm();
    await user.click(screen.getByRole("radio", { name: "Irregular" }));
    await user.type(formInput("yo"), "hablo");
    await user.click(SAVE());
    expect(
      await screen.findByText("Archived items cannot be edited."),
    ).toBeInTheDocument();
    expect(formInput("yo")).toHaveValue("hablo");
    expect(SAVE()).toBeEnabled();
  });

  it("answers a lost permission in the dialog as a warning, with nothing to retry", async () => {
    const user = userEvent.setup();
    renderConjugationEditor({
      editor: pendingEditor(),
      role: "admin",
      refuse: () => {
        throw new AdminApiError("FORBIDDEN", 403);
      },
    });
    await editorForm();
    await user.click(button("Publish"));
    const confirm = await dialog("Publish this conjugation?");
    await user.click(within(confirm).getByRole("button", { name: "Publish" }));

    expect(
      await within(confirm).findByText(
        "You don't have access to this part of the admin console.",
      ),
    ).toBeInTheDocument();
    expect(
      within(confirm).queryByRole("button", { name: "Try again" }),
    ).toBeNull();
    expect(
      within(confirm).getByRole("button", { name: "Close" }),
    ).toBeInTheDocument();
  });
});

describe("ConjugationEditScreen — loading and failing to load", () => {
  it("shows a skeleton while the editor loads", async () => {
    let release!: () => void;
    renderConjugationEditor({
      readGate: new Promise<void>((resolve) => (release = resolve)),
    });
    expect(
      await screen.findByText("Loading the conjugation…"),
    ).toBeInTheDocument();
    release();
    await editorForm();
    expect(screen.queryByText("Loading the conjugation…")).toBeNull();
  });

  it.each([
    [
      "a verb that does not exist",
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
      renderConjugationEditor({ failRead: () => error });
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByRole("form", { name: "Conjugation" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    },
  );

  it("answers an outage in place, with a retry that brings the editor back", async () => {
    const user = userEvent.setup();
    let failing = true;
    renderConjugationEditor({
      failRead: () => (failing ? new AdminApiError("SERVER_ERROR", 500) : null),
    });
    failing = true;
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    failing = false;
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    await editorForm();
  });

  it("does not replace what is being typed when the tab regains focus", async () => {
    const user = userEvent.setup();
    const view = renderConjugationEditor({
      editor: pendingEditor(),
      role: "writer",
    });
    await editorForm();
    await user.type(formInput("yo"), "x");
    const readsBefore = view.reads.length;
    const meBefore = view.fetchMe.mock.calls.length;

    act(() => {
      // React Query listens on the window, and the page becoming visible is what it reads as focus.
      window.dispatchEvent(new Event("visibilitychange"));
    });

    // The permission lookup *does* refresh on focus (so a revoked role is noticed)…
    await waitFor(() =>
      expect(view.fetchMe.mock.calls.length).toBeGreaterThan(meBefore),
    );
    // …but the editor, whose version every command carries, is read again only on purpose.
    expect(view.reads).toHaveLength(readsBefore);
    expect(formInput("yo")).toHaveValue("hablox");
  });
});

describe("ConjugationEditScreen — the lesson the verb needs", () => {
  const lesson = () => screen.getByRole("region", { name: "Lesson" });

  it("says nothing about a lesson until the verb has been classified", async () => {
    renderConjugationEditor({ editor: newEditor(), role: "writer" });
    await editorForm();

    expect(screen.queryByRole("region", { name: "Lesson" })).toBeNull();
  });

  it("links a regular verb to the lesson its group shares", async () => {
    renderConjugationEditor({ editor: pendingEditor(), role: "writer" });
    await editorForm();

    expect(
      within(lesson()).getByText(/lesson shared by regular -AR verbs/),
    ).toBeInTheDocument();
    expect(
      within(lesson()).getByRole("link", {
        name: "Edit the regular -AR lesson",
      }),
    ).toHaveAttribute(
      "href",
      `/admin/conjugations/lessons/ar?language=${LANGUAGE_ID}&tense=present_indicative`,
    );
  });

  it("links an irregular verb to a lesson of its own, addressed by the verb", async () => {
    renderConjugationEditor({ editor: draftEditor(), role: "writer" });
    await editorForm();

    expect(
      within(lesson()).getByRole("link", { name: "Edit this verb's lesson" }),
    ).toHaveAttribute(
      "href",
      `/admin/conjugations/lessons/${VERB_ID}?language=${LANGUAGE_ID}&tense=present_indicative`,
    );
  });

  it("says, instead of linking to nothing, when no regular pattern can teach the verb", async () => {
    const odd = pendingEditor();
    renderConjugationEditor({
      editor: { ...odd, verb: { ...odd.verb, term: "dar de baja" } },
      role: "writer",
    });
    await editorForm();

    expect(
      within(lesson()).getByText(/No regular pattern fits “dar de baja”/),
    ).toBeInTheDocument();
    expect(within(lesson()).queryByRole("link")).toBeNull();
  });
});

// Kept so an archived fixture is exercised even by the read-only paths above.
void (archivedEditor satisfies (
  o?: Partial<AdminConjugationEditor>,
) => AdminConjugationEditor);
