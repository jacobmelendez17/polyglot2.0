import type {
  AdminConjugationLessonCommandResult,
  AdminConjugationLessonEditor,
  AdminConjugationLessonList,
} from "@/domains/admin";
import type { UserRole } from "@/domains/users";

import { AdminApiError } from "../admin-api-error";
import { renderAdminScreen } from "../test-support/render-admin-screen";
import {
  LANGUAGE_ID,
  TENSE,
  lessonList,
  newSharedEditor,
} from "./lesson-fixtures";
import { LessonEditScreen } from "./lesson-edit-screen";
import {
  LessonsListScreen,
  type LessonListLanguage,
} from "./lessons-list-screen";

/**
 * Test harnesses for the lesson screens: the real components, inside the real
 * React Admin provider stack (`renderAdminScreen`), over a scripted API. The
 * editor's API is a small *fake server* — it holds one lesson, applies the
 * commands it is sent the way the real one does (a version that moves, a draft
 * for a live lesson, a stale version refused) and records them — so a test can
 * walk a whole flow and watch the screen follow.
 */

/* -------------------------------------------------------------------------- */
/* The list                                                                   */
/* -------------------------------------------------------------------------- */

export const ONE_LANGUAGE: LessonListLanguage[] = [
  { id: LANGUAGE_ID, name: "Spanish", tenses: [TENSE] },
];
export const TWO_LANGUAGES: LessonListLanguage[] = [
  ...ONE_LANGUAGE,
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "French",
    tenses: [{ code: "present", label: "Present" }],
  },
];

export function renderLessonsList({
  list = lessonList(),
  role = "admin",
  languages = ONE_LANGUAGE,
  tenseCode,
  failList = () => null,
  listGate,
}: {
  list?: AdminConjugationLessonList;
  role?: UserRole;
  languages?: LessonListLanguage[];
  tenseCode?: string;
  /** Fails list requests while it returns an error. */
  failList?: () => Error | null;
  /** Holds the answer until its promise settles — a slow list. */
  listGate?: Promise<unknown>;
} = {}) {
  const requests: string[] = [];
  const view = renderAdminScreen({
    role,
    ui: () => (
      <LessonsListScreen
        languageId={LANGUAGE_ID}
        tenseCode={tenseCode}
        languages={languages}
      />
    ),
    respond: async ({ path }) => {
      const failure = failList();
      if (failure) throw failure;
      requests.push(path);
      await listGate;
      return list;
    },
  });
  return { ...view, requests };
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

export const STALE = () =>
  new AdminApiError("CONFLICT", 409, undefined, {
    serverMessage: "This lesson changed after you opened it.",
  });

/** What the real service says is missing from what is shown, reduced to what the screen can see. */
function readinessOf(
  editor: AdminConjugationLessonEditor,
): AdminConjugationLessonEditor["readiness"] {
  const { record, content, kind } = editor;
  if (!record) return { ready: false, issues: [] };

  const issues: AdminConjugationLessonEditor["readiness"]["issues"] = [];
  if (kind === "shared" && content.tenseUsage === null) {
    issues.push({
      code: "missing_tense_usage",
      field: "tenseUsage",
      message: "When this tense is used: write it before publishing.",
    });
  }
  if (content.explanation === null) {
    issues.push({
      code: "missing_explanation",
      field: "explanation",
      message: `${kind === "shared" ? "How the endings work" : "What makes it irregular"}: write it before publishing.`,
    });
  }
  if (content.examples.length === 0) {
    issues.push({
      code: "missing_example",
      field: "examples",
      message: "Add at least one example sentence before publishing.",
    });
  }
  const somethingToPublish =
    record.status === "pending" ||
    (record.status === "published" && record.hasDraft);
  return { ready: somethingToPublish && issues.length === 0, issues };
}

/**
 * What the real server does with a command, reduced to what the screen can see:
 * the version moves, a save to a live lesson becomes its draft, a publish
 * applies it, an archive withdraws it, and a stale version is refused.
 */
function applyCommand(
  state: AdminConjugationLessonEditor,
  command: SentCommand,
): {
  editor: AdminConjugationLessonEditor;
  result: AdminConjugationLessonCommandResult;
} {
  const name = command.path.split("/").at(-1)!;
  const record = state.record;
  const expected = command.body.expectedVersion ?? null;
  if (expected !== (record?.version ?? null)) throw STALE();

  let next: AdminConjugationLessonEditor = { ...state };
  const version = (record?.version ?? 0) + 1;

  if (command.method === "PATCH") {
    const content = command.body
      .content as AdminConjugationLessonEditor["content"];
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
      key: state.key,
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
  editor?: AdminConjugationLessonEditor;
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

export function renderLessonEditor({
  editor = newSharedEditor(),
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
      <LessonEditScreen
        lessonKey={editor.key}
        languageId={LANGUAGE_ID}
        tenseCode={TENSE.code}
      />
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
      change: (
        current: AdminConjugationLessonEditor,
      ) => AdminConjugationLessonEditor,
    ) => {
      server = change(server);
    },
  };
}
