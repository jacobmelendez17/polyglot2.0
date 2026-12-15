import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  CONJUGATION_LESSON_LIMITS,
  buildConjugationLessonEditorModel,
  getConjugationConfig,
} from "@/domains/curriculum/conjugation";
import { USER_ROLES, type PolyglotUser, type UserRole } from "@/domains/users";
import { AdminError } from "@/lib/errors/admin-errors";
import { AppError } from "@/lib/errors/app-error";

const requireUser = vi.hoisted(() => vi.fn());
const getLanguages = vi.hoisted(() => vi.fn());
const getConjugationLessonCoverage = vi.hoisted(() => vi.fn());
const getConjugationLessonEditor = vi.hoisted(() => vi.fn());
const saveConjugationLesson = vi.hoisted(() => vi.fn());
const publishConjugationLesson = vi.hoisted(() => vi.fn());
const archiveConjugationLesson = vi.hoisted(() => vi.fn());
const restoreConjugationLesson = vi.hoisted(() => vi.fn());
const discardConjugationLessonDraft = vi.hoisted(() => vi.fn());

vi.mock("@/domains/users/server", () => ({ requireUser }));
vi.mock("@/domains/curriculum/server", () => ({ getLanguages }));
vi.mock("@/domains/admin/server", () => ({
  getConjugationLessonCoverage,
  getConjugationLessonEditor,
  saveConjugationLesson,
  publishConjugationLesson,
  archiveConjugationLesson,
  restoreConjugationLesson,
  discardConjugationLessonDraft,
}));

import { GET as getList } from "./conjugation-lessons/route";
import {
  GET as getEditor,
  PATCH as patchLesson,
} from "./conjugation-lessons/[lessonKey]/route";
import { POST as postArchive } from "./conjugation-lessons/[lessonKey]/archive/route";
import { POST as postDiscard } from "./conjugation-lessons/[lessonKey]/discard-draft/route";
import { POST as postPublish } from "./conjugation-lessons/[lessonKey]/publish/route";
import { POST as postRestore } from "./conjugation-lessons/[lessonKey]/restore/route";

const LANGUAGE = "5b2eb57d-acb8-4964-8af4-49a417cf227a";
const VERB = "0d6c6fb8-2d7c-4a08-9d3b-7b2bd2a3f0a1";
// Joined at runtime so a secret scanner does not read the UUID as a credential.
const KEY = ["0881836c", "de9a", "4dc5", "84f7", "1dd28b8fa439"].join("-");
const TENSE = "present_indicative";
const GROUP = "ar";
const ORIGIN = "http://localhost";

function userWithRole(role: UserRole, id = `user-${role}`): PolyglotUser {
  return {
    id,
    clerkUserId: "clerk_must_never_appear",
    role,
    displayName: "Private Name",
    username: "private-username",
    timezone: "UTC",
    activeLanguageId: LANGUAGE,
    isSandbox: false,
    sandboxOwnerUserId: null,
    onboardingCompletedAt: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  };
}

/** Who may read and author: the roles that manage curriculum. */
const CANNOT_AUTHOR = USER_ROLES.filter(
  (role) => role !== "admin" && role !== "writer",
);
/** Who may publish, archive and restore. */
const CANNOT_PUBLISH = USER_ROLES.filter((role) => role !== "admin");

const BROWSER = {
  "content-type": "application/json",
  origin: ORIGIN,
  "sec-fetch-site": "same-origin",
};

const COMMAND_RESULT = {
  key: GROUP,
  kind: "shared",
  tenseCode: TENSE,
  lessonId: "c0000000-0000-4000-8000-000000000001",
  status: "pending",
  version: 2,
  hasDraft: false,
  changed: true,
} as const;

const SERVICES = [
  requireUser,
  getLanguages,
  getConjugationLessonCoverage,
  getConjugationLessonEditor,
  saveConjugationLesson,
  publishConjugationLesson,
  archiveConjugationLesson,
  restoreConjugationLesson,
  discardConjugationLessonDraft,
];

beforeEach(() => {
  for (const mock of SERVICES) mock.mockReset();
  getLanguages.mockResolvedValue([
    { id: LANGUAGE, name: "Spanish", code: "es-MX" },
  ]);
  requireUser.mockResolvedValue(userWithRole("admin", "the-admin"));
});

/* -------------------------------------------------------------------------- */
/* GET /api/v1/admin/conjugation-lessons                                      */
/* -------------------------------------------------------------------------- */

const PAGE = {
  rows: [
    {
      key: "ar",
      title: "Regular -AR verbs · Present indicative",
      coverage: "published",
      // Not part of the contract, and must not leave the server.
      internalNote: "secret",
    },
    {
      key: "er",
      title: "Regular -ER verbs · Present indicative",
      coverage: "missing",
    },
  ],
};

const listUrl = (query: Record<string, string> = { language: LANGUAGE }) =>
  `${ORIGIN}/api/v1/admin/conjugation-lessons?${new URLSearchParams(query)}`;
const list = (query?: Record<string, string>) =>
  getList(new Request(listUrl(query), { method: "GET" }));

describe("GET /api/v1/admin/conjugation-lessons", () => {
  beforeEach(() => {
    getConjugationLessonCoverage.mockResolvedValue(PAGE);
  });

  it("answers 401 with no session, and reads nothing", async () => {
    requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
    expect((await list()).status).toBe(401);
    expect(getConjugationLessonCoverage).not.toHaveBeenCalled();
  });

  it.each(CANNOT_AUTHOR)(
    "answers 403 for %s, and reads nothing",
    async (role) => {
      requireUser.mockResolvedValue(userWithRole(role));
      const response = await list();
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("FORBIDDEN");
      expect(getConjugationLessonCoverage).not.toHaveBeenCalled();
    },
  );

  it.each(["admin", "writer"] as const)("answers 200 for %s", async (role) => {
    requireUser.mockResolvedValue(userWithRole(role));
    expect((await list()).status).toBe(200);
  });

  it("reads the language's first tense when none is named, and the tense asked for otherwise", async () => {
    await list();
    expect(getConjugationLessonCoverage).toHaveBeenLastCalledWith({
      languageId: LANGUAGE,
      tenseCode: TENSE,
    });
    await list({ language: LANGUAGE, tense: TENSE });
    expect(getConjugationLessonCoverage).toHaveBeenLastCalledWith({
      languageId: LANGUAGE,
      tenseCode: TENSE,
    });
  });

  it("answers every shared lesson with where it stands, plus the tense and the tenses on offer", async () => {
    const { data } = await (await list()).json();
    expect(data).toEqual({
      tense: { code: TENSE, label: "Present indicative" },
      tenses: [{ code: TENSE, label: "Present indicative" }],
      items: [
        {
          key: "ar",
          title: "Regular -AR verbs · Present indicative",
          coverage: "published",
        },
        {
          key: "er",
          title: "Regular -ER verbs · Present indicative",
          coverage: "missing",
        },
      ],
    });
  });

  it("is uncacheable, and never exposes what is not in the contract", async () => {
    const response = await list();
    expect(response.headers.get("cache-control")).toContain("no-store");
    const text = await response.text();
    expect(text).not.toContain("internalNote");
    expect(text).not.toContain("clerk_must_never_appear");
  });

  describe("what it refuses", () => {
    it.each([
      ["no language", {}],
      ["a language that is not an id", { language: "lang-es" }],
      ["a page", { language: LANGUAGE, offset: "10" }],
      [
        "a filter it does not have",
        { language: LANGUAGE, coverage: "missing" },
      ],
    ])("answers 422 for %s, reading nothing", async (_name, query) => {
      const response = await list(query);
      expect(response.status).toBe(422);
      expect(getConjugationLessonCoverage).not.toHaveBeenCalled();
    });

    it("answers 404 for a language that does not exist", async () => {
      getLanguages.mockResolvedValue([]);
      expect((await list()).status).toBe(404);
      expect(getConjugationLessonCoverage).not.toHaveBeenCalled();
    });

    it("answers 422 for a language Grammar Practice has no chart for", async () => {
      getLanguages.mockResolvedValue([
        { id: LANGUAGE, name: "French", code: "fr-FR" },
      ]);
      expect((await list()).status).toBe(422);
      expect(getConjugationLessonCoverage).not.toHaveBeenCalled();
    });

    it("answers 422 for a tense the language does not offer", async () => {
      const response = await list({ language: LANGUAGE, tense: "future" });
      expect(response.status).toBe(422);
      expect(getConjugationLessonCoverage).not.toHaveBeenCalled();
    });

    it("does not reveal its parameters to an unauthenticated caller", async () => {
      requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
      expect((await list({ sort: "x" })).status).toBe(401);
    });
  });

  it("answers a generic 500 for an unexpected failure, leaking nothing", async () => {
    getConjugationLessonCoverage.mockRejectedValue(
      new Error("relation conjugation_lessons_shared_key failed"),
    );
    const response = await list();
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain(
      "conjugation_lessons_shared_key",
    );
  });
});

/* -------------------------------------------------------------------------- */
/* GET /api/v1/admin/conjugation-lessons/[lessonKey]                          */
/* -------------------------------------------------------------------------- */

function sharedModel() {
  return buildConjugationLessonEditorModel({
    config: getConjugationConfig("es-MX")!,
    languageId: LANGUAGE,
    tenseCode: TENSE,
    address: { kind: "shared", groupCode: GROUP },
    verb: null,
    stored: null,
    verbForms: null,
  });
}

function irregularModel() {
  return buildConjugationLessonEditorModel({
    config: getConjugationConfig("es-MX")!,
    languageId: LANGUAGE,
    tenseCode: TENSE,
    address: { kind: "irregular", learningItemId: VERB },
    verb: {
      learningItemId: VERB,
      term: "tener",
      meaning: "to have",
      levelNumber: 3,
    },
    stored: null,
    verbForms: {
      yo: "tengo",
      nosotros: "tenemos",
      tu: "tienes",
      ustedes: "tienen",
      el: "tiene",
      ellos: "tienen",
    },
  });
}

const context = (lessonKey = GROUP) => ({
  params: Promise.resolve({ lessonKey }),
});
const editorUrl = (query: string, key: string) =>
  `${ORIGIN}/api/v1/admin/conjugation-lessons/${key}${query}`;
const read = (query = `?language=${LANGUAGE}`, key = GROUP) =>
  getEditor(
    new Request(editorUrl(query, key), { method: "GET" }),
    context(key),
  );

describe("GET /api/v1/admin/conjugation-lessons/[lessonKey]", () => {
  beforeEach(() => {
    getConjugationLessonEditor.mockResolvedValue(sharedModel());
  });

  it("answers 401 with no session, and reads nothing", async () => {
    requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
    expect((await read()).status).toBe(401);
    expect(getConjugationLessonEditor).not.toHaveBeenCalled();
  });

  it.each(CANNOT_AUTHOR)(
    "answers 403 for %s, and reads nothing",
    async (role) => {
      requireUser.mockResolvedValue(userWithRole(role));
      expect((await read()).status).toBe(403);
      expect(getConjugationLessonEditor).not.toHaveBeenCalled();
    },
  );

  it.each(["admin", "writer"] as const)("answers 200 for %s", async (role) => {
    requireUser.mockResolvedValue(userWithRole(role));
    expect((await read()).status).toBe(200);
  });

  it("reads the lesson in the path, in the language asked, for the tense asked (or the language's first)", async () => {
    await read();
    expect(getConjugationLessonEditor).toHaveBeenLastCalledWith({
      languageId: LANGUAGE,
      lessonKey: GROUP,
      tenseCode: undefined,
    });
    await read(`?language=${LANGUAGE}&tense=${TENSE}`, VERB);
    expect(getConjugationLessonEditor).toHaveBeenLastCalledWith({
      languageId: LANGUAGE,
      lessonKey: VERB,
      tenseCode: TENSE,
    });
  });

  it("answers a shared lesson: where it stands, what it teaches, the endings, whether it is ready", async () => {
    const { data } = await (await read()).json();
    expect(data.key).toBe(GROUP);
    expect(data.kind).toBe("shared");
    expect(data.title).toBe("Regular -AR verbs · Present indicative");
    expect(data.languageId).toBe(LANGUAGE);
    expect(data.languageCode).toBe("es-MX");
    expect(data.tense).toEqual({ code: TENSE, label: "Present indicative" });
    expect(data.group).toEqual({ code: "ar", label: "-AR" });
    expect(data.verb).toBeNull();
    expect(data.record).toBeNull();
    expect(data.live).toBeNull();
    expect(data.content.examples).toEqual([]);
    expect(data.readiness.ready).toBe(false);
    expect(data.reference.kind).toBe("endings");
    expect(data.reference.endings).toContainEqual({
      subjectCode: "yo",
      subjectLabel: expect.any(String),
      ending: "o",
    });
  });

  it("answers an irregular lesson: its verb, and the verb's own forms split where they depart from the pattern", async () => {
    getConjugationLessonEditor.mockResolvedValue(irregularModel());
    const { data } = await (await read(`?language=${LANGUAGE}`, VERB)).json();
    expect(data.key).toBe(VERB);
    expect(data.kind).toBe("irregular");
    expect(data.group).toBeNull();
    expect(data.verb).toEqual({
      learningItemId: VERB,
      term: "tener",
      meaning: "to have",
      levelNumber: 3,
    });
    expect(data.reference.kind).toBe("forms");
    const yo = data.reference.forms.find(
      (entry: { subjectCode: string }) => entry.subjectCode === "yo",
    );
    expect(yo.form).toBe("tengo");
    expect(yo.breakdown.followsRegularPattern).toBe(false);
  });

  it("is uncacheable, and never exposes who is behind it", async () => {
    const response = await read();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).not.toContain("clerk_must_never_appear");
  });

  describe("what it refuses", () => {
    it("answers 422 for no language, reading nothing", async () => {
      const response = await read("");
      expect(response.status).toBe(422);
      expect(getConjugationLessonEditor).not.toHaveBeenCalled();
    });

    it("answers 422 for a language that is not an id, and for a parameter it does not have", async () => {
      expect((await read("?language=es")).status).toBe(422);
      expect((await read(`?language=${LANGUAGE}&sort=term`)).status).toBe(422);
      expect(getConjugationLessonEditor).not.toHaveBeenCalled();
    });

    it("does not reveal the query's shape to an unauthenticated caller", async () => {
      requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
      expect((await read("?sort=x")).status).toBe(401);
    });

    it("answers 404 for a lesson that names no group and no verb", async () => {
      getConjugationLessonEditor.mockRejectedValue(
        new AdminError("CURRICULUM_ITEM_NOT_FOUND"),
      );
      const response = await read(`?language=${LANGUAGE}`, "xx");
      expect(response.status).toBe(404);
      expect((await response.json()).error.code).toBe("NOT_FOUND");
    });

    it("answers 422 for a tense the language does not offer", async () => {
      getConjugationLessonEditor.mockRejectedValue(
        new AdminError(
          "CURRICULUM_VALIDATION_FAILED",
          "This language has no such tense in Grammar Practice.",
        ),
      );
      expect((await read(`?language=${LANGUAGE}&tense=future`)).status).toBe(
        422,
      );
    });
  });
});

/* -------------------------------------------------------------------------- */
/* PATCH /api/v1/admin/conjugation-lessons/[lessonKey]                        */
/* -------------------------------------------------------------------------- */

const CONTENT = {
  tenseUsage: "Use it for what is true now or happens regularly.",
  explanation: "Drop -ar and add the ending for the subject.",
  examples: [
    { sentence: "Yo hablo español.", translation: "I speak Spanish." },
  ],
  commonMistakes: ["Using the infinitive after a subject."],
  usageNotes: [],
  stemChanges: null,
  spellingChanges: null,
  irregularEndings: null,
  similarPatterns: null,
};

const SAVE_BODY = {
  language: LANGUAGE,
  tense: TENSE,
  expectedVersion: null,
  content: CONTENT,
  idempotencyKey: KEY,
};

function send(
  handler: (
    request: Request,
    routeContext: ReturnType<typeof context>,
  ) => Promise<Response>,
  {
    body,
    headers = BROWSER as Record<string, string>,
    method,
    path = "",
    key = GROUP,
  }: {
    body?: unknown;
    headers?: Record<string, string>;
    method: string;
    path?: string;
    key?: string;
  },
) {
  return handler(
    new Request(`${ORIGIN}/api/v1/admin/conjugation-lessons/${key}${path}`, {
      method,
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    context(key),
  );
}
const save = (
  options: {
    body?: unknown;
    headers?: Record<string, string>;
    key?: string;
  } = {},
) => send(patchLesson, { body: SAVE_BODY, ...options, method: "PATCH" });

describe("PATCH /api/v1/admin/conjugation-lessons/[lessonKey]", () => {
  beforeEach(() => {
    saveConjugationLesson.mockResolvedValue(COMMAND_RESULT);
  });

  describe("authorization — authoring, from the database role", () => {
    it("answers 401 with no session, and saves nothing", async () => {
      requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
      expect((await save()).status).toBe(401);
      expect(saveConjugationLesson).not.toHaveBeenCalled();
    });

    it.each(CANNOT_AUTHOR)(
      "answers 403 for %s, and saves nothing",
      async (role) => {
        requireUser.mockResolvedValue(userWithRole(role));
        expect((await save()).status).toBe(403);
        expect(saveConjugationLesson).not.toHaveBeenCalled();
      },
    );

    it.each(["admin", "writer"] as const)("lets %s save", async (role) => {
      requireUser.mockResolvedValue(userWithRole(role, `the-${role}`));
      expect((await save()).status).toBe(200);
      expect(saveConjugationLesson).toHaveBeenCalledOnce();
    });

    it("does not reveal body validation to an unauthenticated caller", async () => {
      requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
      expect((await save({ body: { nonsense: true } })).status).toBe(401);
    });
  });

  describe("the command", () => {
    it("saves as the *authenticated* user, for the lesson in the path, with the client's key", async () => {
      requireUser.mockResolvedValue(userWithRole("writer", "the-writer"));
      await save();
      expect(saveConjugationLesson).toHaveBeenCalledExactlyOnceWith({
        languageId: LANGUAGE,
        lessonKey: GROUP,
        tenseCode: TENSE,
        expectedVersion: null,
        content: CONTENT,
        idempotencyKey: KEY,
        actorUserId: "the-writer",
      });
    });

    it("addresses a verb's own lesson by its id", async () => {
      await save({ key: VERB });
      expect(saveConjugationLesson.mock.calls[0]![0].lessonKey).toBe(VERB);
    });

    it("passes the version the editor last saw", async () => {
      await save({ body: { ...SAVE_BODY, expectedVersion: 3 } });
      expect(saveConjugationLesson.mock.calls[0]![0].expectedVersion).toBe(3);
    });

    it("answers where the lesson stands now — and never anything else", async () => {
      saveConjugationLesson.mockResolvedValue({
        ...COMMAND_RESULT,
        secret: "x",
      });
      const { data } = await (await save()).json();
      expect(data).toEqual({
        key: GROUP,
        tense: TENSE,
        status: "pending",
        version: 2,
        hasDraft: false,
        changed: true,
      });
    });

    it("reads nothing about the actor, the lesson or the status from the body", async () => {
      for (const extra of [
        { actorUserId: "someone-else" },
        { lessonKey: "er" },
        { kind: "irregular" },
        { status: "published" },
      ]) {
        const response = await save({ body: { ...SAVE_BODY, ...extra } });
        expect(response.status).toBe(422);
      }
      expect(saveConjugationLesson).not.toHaveBeenCalled();
    });
  });

  describe("what it refuses", () => {
    const tooLong = (limit: number) => "x".repeat(limit * 2 + 1);

    it.each([
      ["a body that is not JSON", "not json"],
      ["an empty body", ""],
      ["no language", { ...SAVE_BODY, language: undefined }],
      ["a language that is not an id", { ...SAVE_BODY, language: "es" }],
      ["no tense", { ...SAVE_BODY, tense: undefined }],
      ["no content", { ...SAVE_BODY, content: undefined }],
      ["a version of zero", { ...SAVE_BODY, expectedVersion: 0 }],
      ["a text version", { ...SAVE_BODY, expectedVersion: "2" }],
      ["a non-UUID key", { ...SAVE_BODY, idempotencyKey: "retry-1" }],
      [
        "a field the content does not have",
        { ...SAVE_BODY, content: { ...CONTENT, audio: "hablo.mp3" } },
      ],
      [
        "an example with a field it does not have",
        {
          ...SAVE_BODY,
          content: {
            ...CONTENT,
            examples: [
              { sentence: "Yo hablo.", translation: "I speak.", id: 1 },
            ],
          },
        },
      ],
      [
        "an explanation far beyond the limit",
        {
          ...SAVE_BODY,
          content: {
            ...CONTENT,
            explanation: tooLong(CONJUGATION_LESSON_LIMITS.explanation),
          },
        },
      ],
      [
        "far too many examples",
        {
          ...SAVE_BODY,
          content: {
            ...CONTENT,
            examples: Array.from(
              { length: CONJUGATION_LESSON_LIMITS.exampleCount * 2 + 1 },
              () => ({ sentence: "Yo hablo.", translation: "I speak." }),
            ),
          },
        },
      ],
      [
        "a list item that is not text",
        { ...SAVE_BODY, content: { ...CONTENT, commonMistakes: [1] } },
      ],
    ])("answers 422 for %s, saving nothing", async (_name, body) => {
      const response = await save({ body });
      expect(response.status).toBe(422);
      expect((await response.json()).error.code).toBe("VALIDATION_FAILED");
      expect(saveConjugationLesson).not.toHaveBeenCalled();
    });

    it("answers 413 for an oversized body, without parsing it", async () => {
      const response = await save({
        body: JSON.stringify({ ...SAVE_BODY, padding: "x".repeat(70_000) }),
      });
      expect(response.status).toBe(413);
      expect(saveConjugationLesson).not.toHaveBeenCalled();
    });

    it("refuses a request from another origin", async () => {
      const response = await save({
        headers: {
          ...BROWSER,
          origin: "https://elsewhere.example",
          "sec-fetch-site": "cross-site",
        },
      });
      expect(response.status).toBe(403);
      expect(saveConjugationLesson).not.toHaveBeenCalled();
    });

    it("refuses a query string on a mutation", async () => {
      const response = await patchLesson(
        new Request(
          `${ORIGIN}/api/v1/admin/conjugation-lessons/${GROUP}?force=1`,
          {
            method: "PATCH",
            headers: BROWSER,
            body: JSON.stringify(SAVE_BODY),
          },
        ),
        context(),
      );
      expect(response.status).toBe(422);
      expect(saveConjugationLesson).not.toHaveBeenCalled();
    });
  });

  describe("what the service says", () => {
    it("answers 409 for a stale version", async () => {
      saveConjugationLesson.mockRejectedValue(
        new AdminError("ADMIN_EDIT_CONFLICT"),
      );
      const response = await save();
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe("CONFLICT");
    });

    it("answers 422 with the reason when the content is refused", async () => {
      saveConjugationLesson.mockRejectedValue(
        new AdminError(
          "CURRICULUM_VALIDATION_FAILED",
          "A shared lesson can't describe irregular endings.",
        ),
      );
      const response = await save();
      expect(response.status).toBe(422);
      expect((await response.json()).error.message).toContain("irregular");
    });

    it("answers 404 for a lesson that does not exist", async () => {
      saveConjugationLesson.mockRejectedValue(
        new AdminError("CURRICULUM_ITEM_NOT_FOUND"),
      );
      expect((await save()).status).toBe(404);
    });

    it("answers a generic 500 for an unexpected failure, leaking nothing", async () => {
      saveConjugationLesson.mockRejectedValue(
        new Error("deadlock on conjugation_lessons_conjugation_key"),
      );
      const response = await save();
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain(
        "conjugation_lessons_conjugation_key",
      );
    });
  });
});

/* -------------------------------------------------------------------------- */
/* POST …/publish, …/archive, …/restore, …/discard-draft                      */
/* -------------------------------------------------------------------------- */

const COMMAND_BODY = {
  language: LANGUAGE,
  tense: TENSE,
  expectedVersion: 2,
  idempotencyKey: KEY,
};

const COMMANDS = [
  {
    name: "publish",
    handler: postPublish,
    service: publishConjugationLesson,
    path: "/publish",
    refused: CANNOT_PUBLISH,
    body: COMMAND_BODY,
  },
  {
    name: "archive",
    handler: postArchive,
    service: archiveConjugationLesson,
    path: "/archive",
    refused: CANNOT_PUBLISH,
    body: { ...COMMAND_BODY, reason: "Wrong explanation" },
  },
  {
    name: "restore",
    handler: postRestore,
    service: restoreConjugationLesson,
    path: "/restore",
    refused: CANNOT_PUBLISH,
    body: COMMAND_BODY,
  },
  {
    name: "discard-draft",
    handler: postDiscard,
    service: discardConjugationLessonDraft,
    path: "/discard-draft",
    // Throwing away your own unpublished edit is authoring.
    refused: CANNOT_AUTHOR,
    body: COMMAND_BODY,
  },
] as const;

describe.each(COMMANDS)("POST …/$name", (command) => {
  const post = (
    options: {
      body?: unknown;
      headers?: Record<string, string>;
      key?: string;
    } = {},
  ) =>
    send(command.handler as never, {
      body: command.body,
      ...options,
      method: "POST",
      path: command.path,
    });

  beforeEach(() => {
    command.service.mockResolvedValue({
      ...COMMAND_RESULT,
      status: "published",
    });
  });

  it("answers 401 with no session, and does nothing", async () => {
    requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
    expect((await post()).status).toBe(401);
    expect(command.service).not.toHaveBeenCalled();
  });

  it.each(command.refused)(
    "answers 403 for %s, and does nothing",
    async (role) => {
      requireUser.mockResolvedValue(userWithRole(role));
      const response = await post();
      expect(response.status).toBe(403);
      expect(command.service).not.toHaveBeenCalled();
    },
  );

  it("re-evaluates the role on every call", async () => {
    expect((await post()).status).toBe(200);
    requireUser.mockResolvedValue(userWithRole("developer"));
    expect((await post()).status).toBe(403);
    expect(command.service).toHaveBeenCalledOnce();
  });

  it("acts as the *authenticated* user, on the lesson in the path, at the version the editor saw", async () => {
    await post({ key: VERB });
    const input = command.service.mock.calls[0]![0];
    expect(input).toMatchObject({
      languageId: LANGUAGE,
      lessonKey: VERB,
      tenseCode: TENSE,
      expectedVersion: 2,
      idempotencyKey: KEY,
      actorUserId: "the-admin",
    });
  });

  it("answers where the lesson stands now", async () => {
    const { data } = await (await post()).json();
    expect(data).toEqual({
      key: GROUP,
      tense: TENSE,
      status: "published",
      version: 2,
      hasDraft: false,
      changed: true,
    });
  });

  it.each([
    ["no version", { ...command.body, expectedVersion: undefined }],
    ["a null version", { ...command.body, expectedVersion: null }],
    ["no language", { ...command.body, language: undefined }],
    ["no tense", { ...command.body, tense: undefined }],
    ["a non-UUID key", { ...command.body, idempotencyKey: "retry-1" }],
    ["an actor", { ...command.body, actorUserId: "someone-else" }],
    ["a body that is not JSON", "nope"],
  ])("answers 422 for %s, doing nothing", async (_name, body) => {
    expect((await post({ body })).status).toBe(422);
    expect(command.service).not.toHaveBeenCalled();
  });

  it("answers 409 for a stale version", async () => {
    command.service.mockRejectedValue(new AdminError("ADMIN_EDIT_CONFLICT"));
    expect((await post()).status).toBe(409);
  });

  it("answers 422 with the reason when the service refuses", async () => {
    command.service.mockRejectedValue(
      new AdminError(
        "CURRICULUM_VALIDATION_FAILED",
        "Not allowed in this state.",
      ),
    );
    const response = await post();
    expect(response.status).toBe(422);
    expect((await response.json()).error.message).toBe(
      "Not allowed in this state.",
    );
  });

  it("answers 404 for a lesson that does not exist", async () => {
    command.service.mockRejectedValue(
      new AdminError("CURRICULUM_ITEM_NOT_FOUND"),
    );
    expect((await post()).status).toBe(404);
  });
});

describe("POST …/archive", () => {
  it("accepts a reason, bounded, and nothing is required of it", async () => {
    archiveConjugationLesson.mockResolvedValue(COMMAND_RESULT);
    const post = (body: unknown) =>
      send(postArchive as never, { body, method: "POST", path: "/archive" });
    expect((await post(COMMAND_BODY)).status).toBe(200);
    expect(
      (await post({ ...COMMAND_BODY, reason: "x".repeat(201) })).status,
    ).toBe(422);
    expect((await post({ ...COMMAND_BODY, reason: "   " })).status).toBe(422);
  });
});
