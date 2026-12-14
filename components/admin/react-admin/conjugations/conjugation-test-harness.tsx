import type {
  AdminConjugationCommandResult,
  AdminConjugationEditor,
  AdminConjugationPage,
} from "@/domains/admin";
import type { UserRole } from "@/domains/users";

import { AdminApiError } from "../admin-api-error";
import { renderAdminScreen } from "../test-support/render-admin-screen";
import { ConjugationEditScreen } from "./conjugation-edit-screen";
import {
  HABLAR_RULES,
  SUBJECTS,
  TENSE,
  VERB_ID,
  coveragePage,
  newEditor,
  verbRow,
} from "./conjugation-fixtures";
import type { ConjugationFilterLookups } from "./conjugations-filters";
import { ConjugationsListScreen } from "./conjugations-list-screen";

/**
 * Test harnesses for the conjugation screens: the real components, inside the
 * real React Admin provider stack (`renderAdminScreen`), over a scripted API.
 * The editor's API is a small *fake server* — it holds one conjugation, applies
 * the commands it is sent the way the real one does (a version that moves, a
 * draft for a live conjugation, a stale version refused) and records them — so a
 * test can walk a whole flow and watch the screen follow.
 */

/* -------------------------------------------------------------------------- */
/* The list                                                                   */
/* -------------------------------------------------------------------------- */

export const ONE_LANGUAGE: ConjugationFilterLookups["languages"] = [
  { id: "lang-es", name: "Spanish", tenses: [TENSE] },
];
export const TWO_LANGUAGES: ConjugationFilterLookups["languages"] = [
  ...ONE_LANGUAGE,
  {
    id: "lang-fr",
    name: "French",
    tenses: [{ code: "present", label: "Present" }],
  },
];
export const LEVELS = [
  { id: "level-1", levelNumber: 1 },
  { id: "level-2", levelNumber: 2 },
];

export { coveragePage, verbRow };

type ListOptions = {
  /** Pages by the offset asked for; `"0"` is the first. A test may change it while the screen is open. */
  pages?: Record<string, AdminConjugationPage>;
  role?: UserRole;
  languages?: ConjugationFilterLookups["languages"];
  levels?: ConjugationFilterLookups["levels"];
  /** Fails list requests while it returns an error. */
  failList?: () => Error | null;
  /** Holds the answer for the page at an offset until its promise settles — a slow page. */
  pageGates?: Record<string, Promise<unknown>>;
};

export function renderConjugationsList({
  pages = { "0": coveragePage([verbRow(1), verbRow(2)]) },
  role = "admin",
  languages = ONE_LANGUAGE,
  levels = LEVELS,
  failList = () => null,
  pageGates = {},
}: ListOptions = {}) {
  const listRequests: string[] = [];
  const view = renderAdminScreen({
    role,
    ui: () => <ConjugationsListScreen languages={languages} levels={levels} />,
    respond: async ({ path }) => {
      const failure = failList();
      if (failure) throw failure;
      listRequests.push(path);
      const offset =
        new URLSearchParams(path.split("?")[1]).get("offset") ?? "0";
      await pageGates[offset];
      const found = pages[offset];
      if (!found) throw new Error(`no scripted page for offset "${offset}"`);
      return found;
    },
  });
  return { ...view, listRequests };
}

/* -------------------------------------------------------------------------- */
/* The editor                                                                 */
/* -------------------------------------------------------------------------- */

/** One command the screen sent, as the API saw it. */
export type SentCommand = {
  path: string;
  method: "POST" | "PATCH";
  body: Record<string, unknown>;
};

const STALE = () =>
  new AdminApiError("CONFLICT", 409, undefined, {
    serverMessage: "This conjugation changed after you opened it.",
  });

function readinessOf(
  editor: AdminConjugationEditor,
): AdminConjugationEditor["readiness"] {
  const missing = SUBJECTS.filter(
    (subject) =>
      !editor.content.forms.some((form) => form.subjectCode === subject.code),
  );
  const { record } = editor;
  const somethingToPublish =
    record?.status === "pending" ||
    (record?.status === "published" && record.hasDraft);
  return {
    ready: Boolean(somethingToPublish) && missing.length === 0,
    issues: somethingToPublish
      ? missing.map((subject) => ({
          code: "missing_form",
          subjectCode: subject.code,
          message: `${subject.label}: enter the form before publishing.`,
        }))
      : [],
  };
}

/**
 * What the real server does with a command, reduced to what the screen can see:
 * the version moves, a save to a live conjugation becomes its draft, a publish
 * applies it, an archive withdraws it, and a stale version is refused.
 */
function applyCommand(
  state: AdminConjugationEditor,
  command: SentCommand,
): { editor: AdminConjugationEditor; result: AdminConjugationCommandResult } {
  const name = command.path.split("/").at(-1)!;
  const record = state.record;
  const expected = command.body.expectedVersion ?? null;
  if (expected !== (record?.version ?? null)) throw STALE();

  let next: AdminConjugationEditor = { ...state };
  const version = (record?.version ?? 0) + 1;

  if (command.method === "PATCH") {
    const body = command.body as {
      classification: "regular" | "irregular";
      explanation: string | null;
      forms: {
        subjectCode: string;
        form: string;
        acceptedVariations: string[];
      }[];
    };
    const content = {
      classification: body.classification,
      explanation: body.explanation,
      forms: body.forms.map((form) => ({
        ...form,
        origin:
          body.classification === "regular" &&
          HABLAR_RULES[form.subjectCode] === form.form
            ? ("generated" as const)
            : ("authored" as const),
      })),
    };
    if (!record) {
      next = {
        ...state,
        record: { status: "pending", version, hasDraft: false },
        content,
      };
    } else if (record.status === "published") {
      next = {
        ...state,
        record: { status: "published", version, hasDraft: true },
        live: state.live ?? state.content,
        content,
      };
    } else {
      next = { ...state, record: { ...record, version }, content };
    }
  } else if (name === "publish") {
    next = {
      ...state,
      record: { status: "published", version, hasDraft: false },
      live: null,
    };
  } else if (name === "archive") {
    next = {
      ...state,
      record: { status: "archived", version, hasDraft: false },
      content: state.live ?? state.content,
      live: null,
    };
  } else if (name === "restore") {
    next = {
      ...state,
      record: { status: "pending", version, hasDraft: false },
    };
  } else if (name === "discard-draft") {
    next = {
      ...state,
      record: { status: "published", version, hasDraft: false },
      content: state.live ?? state.content,
      live: null,
    };
  }
  next = { ...next, readiness: readinessOf(next) };
  return {
    editor: next,
    result: {
      id: VERB_ID,
      tense: TENSE.code,
      status: next.record!.status,
      version: next.record!.version,
      hasDraft: next.record!.hasDraft,
      changed: true,
    },
  };
}

type EditorOptions = {
  /** What the server holds to begin with. */
  editor?: AdminConjugationEditor;
  role?: UserRole;
  /**
   * The server's answer to a command *before* it applies it: throw to refuse.
   * Returns nothing — what happens next is the fake server's.
   */
  refuse?: (command: SentCommand) => void | Promise<void>;
  /** Fails reads of the editor while it returns an error. */
  failRead?: () => Error | null;
  /** Holds the first read until its promise settles. */
  readGate?: Promise<unknown>;
};

export function renderConjugationEditor({
  editor = newEditor(),
  role = "admin",
  refuse,
  failRead = () => null,
  readGate,
}: EditorOptions = {}) {
  let server = structuredClone(editor);
  const reads: string[] = [];
  const commands: SentCommand[] = [];

  const view = renderAdminScreen({
    role,
    ui: () => (
      <ConjugationEditScreen learningItemId={VERB_ID} tenseCode={TENSE.code} />
    ),
    respond: async ({ path, options }) => {
      if (options?.body !== undefined) {
        const command: SentCommand = {
          path,
          method: options.method ?? "POST",
          body: options.body as Record<string, unknown>,
        };
        commands.push(command);
        await refuse?.(command);
        const applied = applyCommand(server, command);
        server = applied.editor;
        return applied.result;
      }
      const failure = failRead();
      if (failure) throw failure;
      reads.push(path);
      await readGate;
      return structuredClone(server);
    },
  });

  return {
    ...view,
    reads,
    commands,
    /** What the server holds now. */
    server: () => server,
    /** Changes what the server holds behind the screen's back — someone else's save. */
    changeServer: (
      change: (current: AdminConjugationEditor) => AdminConjugationEditor,
    ) => {
      server = change(server);
    },
  };
}
