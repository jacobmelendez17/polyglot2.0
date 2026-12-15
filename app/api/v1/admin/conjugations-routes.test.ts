import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  CONJUGATION_LIST_MAX_PAGE_SIZE,
  CONJUGATION_LIST_PAGE_SIZE,
} from "@/domains/admin";
import {
  buildConjugationEditorModel,
  getConjugationConfig,
} from "@/domains/curriculum/conjugation";
import { USER_ROLES, type PolyglotUser, type UserRole } from "@/domains/users";
import { AdminError } from "@/lib/errors/admin-errors";
import { AppError } from "@/lib/errors/app-error";

const requireUser = vi.hoisted(() => vi.fn());
const getLanguages = vi.hoisted(() => vi.fn());
const getLevelById = vi.hoisted(() => vi.fn());
const getConjugationCoverage = vi.hoisted(() => vi.fn());
const getConjugationEditor = vi.hoisted(() => vi.fn());
const saveConjugation = vi.hoisted(() => vi.fn());
const publishConjugation = vi.hoisted(() => vi.fn());
const archiveConjugation = vi.hoisted(() => vi.fn());
const restoreConjugation = vi.hoisted(() => vi.fn());
const discardConjugationDraft = vi.hoisted(() => vi.fn());

vi.mock("@/domains/users/server", () => ({ requireUser }));
vi.mock("@/domains/curriculum/server", () => ({ getLanguages, getLevelById }));
vi.mock("@/domains/admin/server", () => ({
  getConjugationCoverage,
  getConjugationEditor,
  saveConjugation,
  publishConjugation,
  archiveConjugation,
  restoreConjugation,
  discardConjugationDraft,
}));

import { GET as getList } from "./conjugations/route";
import {
  GET as getEditor,
  PATCH as patchConjugation,
} from "./conjugations/[learningItemId]/route";
import { POST as postArchive } from "./conjugations/[learningItemId]/archive/route";
import { POST as postDiscard } from "./conjugations/[learningItemId]/discard-draft/route";
import { POST as postPublish } from "./conjugations/[learningItemId]/publish/route";
import { POST as postRestore } from "./conjugations/[learningItemId]/restore/route";

const LANGUAGE = "5b2eb57d-acb8-4964-8af4-49a417cf227a";
const LEVEL = "133c9db4-dc71-4a7c-acf7-d55394ffdb42";
const VERB = "0d6c6fb8-2d7c-4a08-9d3b-7b2bd2a3f0a1";
const KEY = "0881836c-de9a-4dc5-84f7-1dd28b8fa439";
const TENSE = "present_indicative";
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
  learningItemId: VERB,
  tenseCode: TENSE,
  conjugationId: "c0000000-0000-4000-8000-000000000001",
  status: "pending",
  version: 2,
  hasDraft: false,
  changed: true,
} as const;

const SERVICES = [
  requireUser,
  getLanguages,
  getLevelById,
  getConjugationCoverage,
  getConjugationEditor,
  saveConjugation,
  publishConjugation,
  archiveConjugation,
  restoreConjugation,
  discardConjugationDraft,
];

beforeEach(() => {
  for (const mock of SERVICES) mock.mockReset();
  getLanguages.mockResolvedValue([
    { id: LANGUAGE, name: "Spanish", code: "es-MX" },
  ]);
  getLevelById.mockResolvedValue({ id: LEVEL, languageId: LANGUAGE });
  requireUser.mockResolvedValue(userWithRole("admin", "the-admin"));
});

/* -------------------------------------------------------------------------- */
/* GET /api/v1/admin/conjugations                                             */
/* -------------------------------------------------------------------------- */

const PAGE = {
  rows: [
    {
      learningItemId: VERB,
      term: "hablar",
      primaryMeaning: "to speak",
      levelNumber: 2,
      coverage: "published",
      classification: "regular",
      liveFormCount: 6,
      // Not part of the contract, and must not leave the server.
      internalNote: "secret",
    },
  ],
  total: 1,
  counts: {
    missing: 4,
    pending: 1,
    published: 2,
    changes_pending: 1,
    archived: 0,
  },
};

const listUrl = (query: Record<string, string> = { language: LANGUAGE }) =>
  `${ORIGIN}/api/v1/admin/conjugations?${new URLSearchParams(query)}`;
const list = (query?: Record<string, string>) =>
  getList(new Request(listUrl(query), { method: "GET" }));

describe("GET /api/v1/admin/conjugations", () => {
  beforeEach(() => {
    getConjugationCoverage.mockResolvedValue(PAGE);
  });

  it("answers 401 with no session, and reads nothing", async () => {
    requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
    expect((await list()).status).toBe(401);
    expect(getConjugationCoverage).not.toHaveBeenCalled();
  });

  it.each(CANNOT_AUTHOR)(
    "answers 403 for %s, and reads nothing",
    async (role) => {
      requireUser.mockResolvedValue(userWithRole(role));
      const response = await list();
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("FORBIDDEN");
      expect(getConjugationCoverage).not.toHaveBeenCalled();
    },
  );

  it.each(["admin", "writer"] as const)("answers 200 for %s", async (role) => {
    requireUser.mockResolvedValue(userWithRole(role));
    expect((await list()).status).toBe(200);
  });

  it("reads the language's first tense from the start, with the default page", async () => {
    await list();
    expect(getConjugationCoverage).toHaveBeenCalledExactlyOnceWith({
      languageId: LANGUAGE,
      languageCode: "es-MX",
      tenseCode: TENSE,
      levelId: undefined,
      coverage: undefined,
      search: undefined,
      limit: CONJUGATION_LIST_PAGE_SIZE,
      offset: 0,
    });
  });

  it("passes every filter and the page on", async () => {
    await list({
      language: LANGUAGE,
      tense: TENSE,
      level: LEVEL,
      coverage: "changes_pending",
      search: "  hab  ",
      offset: "50",
      limit: "10",
    });
    expect(getConjugationCoverage).toHaveBeenCalledExactlyOnceWith({
      languageId: LANGUAGE,
      languageCode: "es-MX",
      tenseCode: TENSE,
      levelId: LEVEL,
      coverage: "changes_pending",
      search: "hab",
      limit: 10,
      offset: 50,
    });
  });

  it("answers the page: each verb, the real total, the counts, the tense and the chart's size", async () => {
    const { data } = await (await list()).json();
    expect(data).toEqual({
      items: [
        {
          id: VERB,
          term: "hablar",
          meaning: "to speak",
          levelNumber: 2,
          coverage: "published",
          classification: "regular",
          formCount: 6,
        },
      ],
      total: 1,
      counts: PAGE.counts,
      tense: { code: TENSE, label: "Present indicative" },
      tenses: [{ code: TENSE, label: "Present indicative" }],
      subjectCount: 6,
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
      ["a sort", { language: LANGUAGE, sort: "term" }],
      ["a cursor", { language: LANGUAGE, cursor: "x" }],
      ["a filter it does not have", { language: LANGUAGE, status: "draft" }],
      [
        "a coverage state it does not have",
        { language: LANGUAGE, coverage: "draft" },
      ],
      ["a negative offset", { language: LANGUAGE, offset: "-1" }],
      [
        "a page above the maximum",
        {
          language: LANGUAGE,
          limit: String(CONJUGATION_LIST_MAX_PAGE_SIZE + 1),
        },
      ],
      ["a search of only spaces", { language: LANGUAGE, search: "   " }],
      ["a level that is not an id", { language: LANGUAGE, level: "one" }],
    ])("answers 422 for %s, reading nothing", async (_name, query) => {
      const response = await list(query);
      expect(response.status).toBe(422);
      expect(getConjugationCoverage).not.toHaveBeenCalled();
    });

    it("answers 404 for a language that does not exist", async () => {
      getLanguages.mockResolvedValue([]);
      expect((await list()).status).toBe(404);
      expect(getConjugationCoverage).not.toHaveBeenCalled();
    });

    it("answers 422 for a language Grammar Practice has no chart for", async () => {
      getLanguages.mockResolvedValue([
        { id: LANGUAGE, name: "French", code: "fr-FR" },
      ]);
      const response = await list();
      expect(response.status).toBe(422);
      expect(getConjugationCoverage).not.toHaveBeenCalled();
    });

    it("answers 422 for a tense the language does not offer", async () => {
      const response = await list({ language: LANGUAGE, tense: "future" });
      expect(response.status).toBe(422);
      expect(getConjugationCoverage).not.toHaveBeenCalled();
    });

    it("answers 422 for a level of another language", async () => {
      getLevelById.mockResolvedValue({ id: LEVEL, languageId: "another" });
      const response = await list({ language: LANGUAGE, level: LEVEL });
      expect(response.status).toBe(422);
      expect(getConjugationCoverage).not.toHaveBeenCalled();
    });

    it("does not reveal its parameters to an unauthenticated caller", async () => {
      requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
      expect((await list({ sort: "x" })).status).toBe(401);
    });
  });

  it("answers a generic 500 for an unexpected failure, leaking nothing", async () => {
    getConjugationCoverage.mockRejectedValue(
      new Error("relation verb_conjugations_pkey failed"),
    );
    const response = await list();
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("verb_conjugations_pkey");
  });
});

/* -------------------------------------------------------------------------- */
/* GET /api/v1/admin/conjugations/[learningItemId]                            */
/* -------------------------------------------------------------------------- */

function editorModel() {
  return buildConjugationEditorModel({
    verb: {
      learningItemId: VERB,
      languageId: LANGUAGE,
      languageCode: "es-MX",
      term: "hablar",
      meaning: "to speak",
      levelNumber: 2,
      status: "published",
    },
    tenseCode: TENSE,
    config: getConjugationConfig("es-MX")!,
    stored: null,
    draft: null,
  });
}

const context = (learningItemId = VERB) => ({
  params: Promise.resolve({ learningItemId }),
});
const editorUrl = (query = "") =>
  `${ORIGIN}/api/v1/admin/conjugations/${VERB}${query}`;
const read = (query = "", id = VERB) =>
  getEditor(new Request(editorUrl(query), { method: "GET" }), context(id));

describe("GET /api/v1/admin/conjugations/[learningItemId]", () => {
  beforeEach(() => {
    getConjugationEditor.mockResolvedValue(editorModel());
  });

  it("answers 401 with no session, and reads nothing", async () => {
    requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
    expect((await read()).status).toBe(401);
    expect(getConjugationEditor).not.toHaveBeenCalled();
  });

  it.each(CANNOT_AUTHOR)(
    "answers 403 for %s, and reads nothing",
    async (role) => {
      requireUser.mockResolvedValue(userWithRole(role));
      expect((await read()).status).toBe(403);
      expect(getConjugationEditor).not.toHaveBeenCalled();
    },
  );

  it.each(["admin", "writer"] as const)("answers 200 for %s", async (role) => {
    requireUser.mockResolvedValue(userWithRole(role));
    expect((await read()).status).toBe(200);
  });

  it("reads the verb in the path, for the tense asked (or the language's first)", async () => {
    await read();
    expect(getConjugationEditor).toHaveBeenLastCalledWith({
      learningItemId: VERB,
      tenseCode: undefined,
    });
    await read(`?tense=${TENSE}`);
    expect(getConjugationEditor).toHaveBeenLastCalledWith({
      learningItemId: VERB,
      tenseCode: TENSE,
    });
  });

  it("answers the editor: where it stands, the chart, what the rules suggest, whether it is ready", async () => {
    const { data } = await (await read()).json();
    expect(data.id).toBe(VERB);
    expect(data.verb).toEqual({
      languageId: LANGUAGE,
      languageCode: "es-MX",
      term: "hablar",
      meaning: "to speak",
      levelNumber: 2,
      status: "published",
    });
    expect(data.tense).toEqual({ code: TENSE, label: "Present indicative" });
    expect(data.subjects.map((s: { code: string }) => s.code)).toEqual([
      "yo",
      "nosotros",
      "tu",
      "ustedes",
      "el",
      "ellos",
    ]);
    expect(data.record).toBeNull();
    expect(data.content).toEqual({
      classification: null,
      explanation: null,
      forms: [],
    });
    expect(data.live).toBeNull();
    expect(data.generation).toEqual({
      status: "available",
      forms: {
        yo: "hablo",
        nosotros: "hablamos",
        tu: "hablas",
        ustedes: "hablan",
        el: "habla",
        ellos: "hablan",
      },
    });
    expect(data.readiness.ready).toBe(false);
  });

  it("says why the rules decline a known irregular verb, in words", async () => {
    getConjugationEditor.mockResolvedValue(
      buildConjugationEditorModel({
        verb: { ...editorModel().verb, term: "tener" },
        tenseCode: TENSE,
        config: getConjugationConfig("es-MX")!,
        stored: null,
        draft: null,
      }),
    );
    const { data } = await (await read()).json();
    expect(data.generation.status).toBe("unavailable");
    expect(data.generation.reason).toBe("known_irregular");
    expect(data.generation.message).toContain("tener");
  });

  it("is uncacheable, and never exposes who is behind it", async () => {
    const response = await read();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).not.toContain("clerk_must_never_appear");
  });

  describe("what it refuses", () => {
    it("answers 422 for an id that is not a UUID, reading nothing", async () => {
      const response = await read("", "hablar");
      expect(response.status).toBe(422);
      expect(getConjugationEditor).not.toHaveBeenCalled();
    });

    it("answers 422 for a parameter it does not have", async () => {
      expect((await read("?sort=term")).status).toBe(422);
      expect(getConjugationEditor).not.toHaveBeenCalled();
    });

    it("does not reveal the path's shape to an unauthenticated caller", async () => {
      requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
      expect((await read("", "hablar")).status).toBe(401);
    });

    it("answers 404 for a verb that does not exist or is not a verb", async () => {
      getConjugationEditor.mockRejectedValue(
        new AdminError("CURRICULUM_ITEM_NOT_FOUND"),
      );
      const response = await read();
      expect(response.status).toBe(404);
      expect((await response.json()).error.code).toBe("NOT_FOUND");
    });

    it("answers 422 for a tense the language does not offer", async () => {
      getConjugationEditor.mockRejectedValue(
        new AdminError(
          "CURRICULUM_VALIDATION_FAILED",
          "This language has no such tense in Grammar Practice.",
        ),
      );
      expect((await read("?tense=future")).status).toBe(422);
    });
  });
});

/* -------------------------------------------------------------------------- */
/* PATCH /api/v1/admin/conjugations/[learningItemId]                          */
/* -------------------------------------------------------------------------- */

const FORM = (
  subjectCode: string,
  form: string,
  acceptedVariations: string[] = [],
) => ({
  subjectCode,
  form,
  acceptedVariations,
});
const SAVE_BODY = {
  tense: TENSE,
  expectedVersion: null,
  classification: "regular",
  explanation: null,
  forms: [FORM("yo", "hablo"), FORM("tu", "hablas", ["hablás"])],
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
    id = VERB,
  }: {
    body?: unknown;
    headers?: Record<string, string>;
    method: string;
    path?: string;
    id?: string;
  },
) {
  return handler(
    new Request(`${ORIGIN}/api/v1/admin/conjugations/${id}${path}`, {
      method,
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    context(id),
  );
}
const save = (
  options: {
    body?: unknown;
    headers?: Record<string, string>;
    id?: string;
  } = {},
) => send(patchConjugation, { body: SAVE_BODY, ...options, method: "PATCH" });

describe("PATCH /api/v1/admin/conjugations/[learningItemId]", () => {
  beforeEach(() => {
    saveConjugation.mockResolvedValue(COMMAND_RESULT);
  });

  describe("authorization — authoring, from the database role", () => {
    it("answers 401 with no session, and saves nothing", async () => {
      requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
      expect((await save()).status).toBe(401);
      expect(saveConjugation).not.toHaveBeenCalled();
    });

    it.each(CANNOT_AUTHOR)(
      "answers 403 for %s, and saves nothing",
      async (role) => {
        requireUser.mockResolvedValue(userWithRole(role));
        expect((await save()).status).toBe(403);
        expect(saveConjugation).not.toHaveBeenCalled();
      },
    );

    it.each(["admin", "writer"] as const)("lets %s save", async (role) => {
      requireUser.mockResolvedValue(userWithRole(role, `the-${role}`));
      expect((await save()).status).toBe(200);
      expect(saveConjugation).toHaveBeenCalledOnce();
    });

    it("does not reveal body validation to an unauthenticated caller", async () => {
      requireUser.mockRejectedValue(new AppError("UNAUTHENTICATED"));
      expect((await save({ body: { nonsense: true } })).status).toBe(401);
    });
  });

  describe("the command", () => {
    it("saves as the *authenticated* user, for the verb in the path, with the client's key", async () => {
      requireUser.mockResolvedValue(userWithRole("writer", "the-writer"));
      await save();
      expect(saveConjugation).toHaveBeenCalledExactlyOnceWith({
        learningItemId: VERB,
        tenseCode: TENSE,
        expectedVersion: null,
        content: {
          classification: "regular",
          explanation: null,
          forms: {
            yo: { form: "hablo", acceptedVariations: [] },
            tu: { form: "hablas", acceptedVariations: ["hablás"] },
          },
        },
        idempotencyKey: KEY,
        actorUserId: "the-writer",
      });
    });

    it("passes the version the editor last saw", async () => {
      await save({ body: { ...SAVE_BODY, expectedVersion: 3 } });
      expect(saveConjugation.mock.calls[0]![0].expectedVersion).toBe(3);
    });

    it("answers where the conjugation stands now — and never anything else", async () => {
      saveConjugation.mockResolvedValue({ ...COMMAND_RESULT, secret: "x" });
      const { data } = await (await save()).json();
      expect(data).toEqual({
        id: VERB,
        tense: TENSE,
        status: "pending",
        version: 2,
        hasDraft: false,
        changed: true,
      });
    });

    it("reads nothing about the actor, the verb or the origin of a form from the body", async () => {
      for (const extra of [
        { actorUserId: "someone-else" },
        { learningItemId: "0d6c6fb8-2d7c-4a08-9d3b-7b2bd2a3f0a2" },
        { origin: "generated" },
        { status: "published" },
      ]) {
        const response = await save({ body: { ...SAVE_BODY, ...extra } });
        expect(response.status).toBe(422);
      }
      expect(saveConjugation).not.toHaveBeenCalled();
    });
  });

  describe("what it refuses", () => {
    it.each([
      ["a body that is not JSON", "not json"],
      ["an empty body", ""],
      ["no tense", { ...SAVE_BODY, tense: undefined }],
      ["no classification", { ...SAVE_BODY, classification: undefined }],
      [
        "a classification it does not have",
        { ...SAVE_BODY, classification: "mixed" },
      ],
      ["a version of zero", { ...SAVE_BODY, expectedVersion: 0 }],
      ["a text version", { ...SAVE_BODY, expectedVersion: "2" }],
      ["a blank form", { ...SAVE_BODY, forms: [FORM("yo", "   ")] }],
      [
        "a form that is too long",
        { ...SAVE_BODY, forms: [FORM("yo", "a".repeat(61))] },
      ],
      [
        "a blank variation",
        { ...SAVE_BODY, forms: [FORM("yo", "hablo", [" "])] },
      ],
      [
        "too many variations",
        {
          ...SAVE_BODY,
          forms: [FORM("yo", "hablo", ["a", "b", "c", "d", "e", "f", "g"])],
        },
      ],
      [
        "the same subject twice",
        { ...SAVE_BODY, forms: [FORM("yo", "hablo"), FORM("yo", "hablé")] },
      ],
      [
        "an explanation that is too long",
        { ...SAVE_BODY, explanation: "x".repeat(1001) },
      ],
      ["a non-UUID key", { ...SAVE_BODY, idempotencyKey: "retry-1" }],
      [
        "a field it does not have in a form",
        {
          ...SAVE_BODY,
          forms: [{ ...FORM("yo", "hablo"), origin: "authored" }],
        },
      ],
    ])("answers 422 for %s, saving nothing", async (_name, body) => {
      const response = await save({ body });
      expect(response.status).toBe(422);
      expect((await response.json()).error.code).toBe("VALIDATION_FAILED");
      expect(saveConjugation).not.toHaveBeenCalled();
    });

    it("answers 422 for an id that is not a UUID, after authenticating", async () => {
      expect((await save({ id: "hablar" })).status).toBe(422);
      expect(saveConjugation).not.toHaveBeenCalled();
    });

    it("answers 413 for an oversized body, without parsing it", async () => {
      const response = await save({
        body: JSON.stringify({ ...SAVE_BODY, padding: "x".repeat(20_000) }),
      });
      expect(response.status).toBe(413);
      expect(saveConjugation).not.toHaveBeenCalled();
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
      expect(saveConjugation).not.toHaveBeenCalled();
    });

    it("refuses a query string on a mutation", async () => {
      const response = await patchConjugation(
        new Request(`${ORIGIN}/api/v1/admin/conjugations/${VERB}?force=1`, {
          method: "PATCH",
          headers: BROWSER,
          body: JSON.stringify(SAVE_BODY),
        }),
        context(),
      );
      expect(response.status).toBe(422);
      expect(saveConjugation).not.toHaveBeenCalled();
    });
  });

  describe("what the service says", () => {
    it("answers 409 for a stale version", async () => {
      saveConjugation.mockRejectedValue(new AdminError("ADMIN_EDIT_CONFLICT"));
      const response = await save();
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe("CONFLICT");
    });

    it("answers 422 with the reason when the content is refused", async () => {
      saveConjugation.mockRejectedValue(
        new AdminError(
          "CURRICULUM_VALIDATION_FAILED",
          "“tener” is irregular in this tense, so it can't be classified regular.",
        ),
      );
      const response = await save();
      expect(response.status).toBe(422);
      expect((await response.json()).error.message).toContain("irregular");
    });

    it("answers 404 for a verb that does not exist", async () => {
      saveConjugation.mockRejectedValue(
        new AdminError("CURRICULUM_ITEM_NOT_FOUND"),
      );
      expect((await save()).status).toBe(404);
    });

    it("answers a generic 500 for an unexpected failure, leaking nothing", async () => {
      saveConjugation.mockRejectedValue(
        new Error("deadlock on verb_conjugation_forms_pkey"),
      );
      const response = await save();
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain(
        "verb_conjugation_forms_pkey",
      );
    });
  });
});

/* -------------------------------------------------------------------------- */
/* POST …/publish, …/archive, …/restore, …/discard-draft                      */
/* -------------------------------------------------------------------------- */

const COMMAND_BODY = { tense: TENSE, expectedVersion: 2, idempotencyKey: KEY };

const COMMANDS = [
  {
    name: "publish",
    handler: postPublish,
    service: publishConjugation,
    path: "/publish",
    refused: CANNOT_PUBLISH,
    body: COMMAND_BODY,
  },
  {
    name: "archive",
    handler: postArchive,
    service: archiveConjugation,
    path: "/archive",
    refused: CANNOT_PUBLISH,
    body: { ...COMMAND_BODY, reason: "Wrong forms" },
  },
  {
    name: "restore",
    handler: postRestore,
    service: restoreConjugation,
    path: "/restore",
    refused: CANNOT_PUBLISH,
    body: COMMAND_BODY,
  },
  {
    name: "discard-draft",
    handler: postDiscard,
    service: discardConjugationDraft,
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
      id?: string;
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

  it("acts as the *authenticated* user, on the verb in the path, at the version the editor saw", async () => {
    await post();
    const input = command.service.mock.calls[0]![0];
    expect(input).toMatchObject({
      learningItemId: VERB,
      tenseCode: TENSE,
      expectedVersion: 2,
      idempotencyKey: KEY,
      actorUserId: "the-admin",
    });
  });

  it("answers where the conjugation stands now", async () => {
    const { data } = await (await post()).json();
    expect(data).toEqual({
      id: VERB,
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

  it("answers 404 for a verb that does not exist", async () => {
    command.service.mockRejectedValue(
      new AdminError("CURRICULUM_ITEM_NOT_FOUND"),
    );
    expect((await post()).status).toBe(404);
  });
});

describe("POST …/archive", () => {
  it("accepts a reason, bounded, and nothing is required of it", async () => {
    archiveConjugation.mockResolvedValue(COMMAND_RESULT);
    const post = (body: unknown) =>
      send(postArchive as never, { body, method: "POST", path: "/archive" });
    expect((await post(COMMAND_BODY)).status).toBe(200);
    expect(
      (await post({ ...COMMAND_BODY, reason: "x".repeat(201) })).status,
    ).toBe(422);
    expect((await post({ ...COMMAND_BODY, reason: "   " })).status).toBe(422);
  });
});
