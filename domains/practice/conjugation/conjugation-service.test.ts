import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DbClient } from "@/db/client";

import { CONJUGATION_UNLOCK_REQUIRED_VERBS } from "./conjugation-config";
import type { ConjugationSetupParams } from "./conjugation-types";

/**
 * What `getConjugationSetup` reads, and when. Spec 28 §5.1 has a learner who
 * has not unlocked Grammar Practice see the locked view *before* any verb,
 * content or progress is read, so opening the URL directly reveals nothing the
 * hub did not.
 *
 * The returned value cannot show that. The setup view builder also answers
 * "locked" when it is handed an unlock below the threshold, so a service that
 * read everything and then threw it away would return exactly the same thing;
 * a mutation check removing the early return survived the database tests for
 * that reason. Only the reads tell the two apart, so this test watches the
 * repositories. Whether each read returns the right rows is proven against a
 * real database in `conjugation-service.integration.test.ts`.
 */

const mocks = vi.hoisted(() => ({
  getLanguageById: vi.fn(),
  countQualifyingVerbs: vi.fn(),
  listVerbCandidates: vi.fn(),
  listConjugationProgress: vi.fn(),
  getPublishedConjugationSummaries: vi.fn(),
  listPublishedLessonIdentities: vi.fn(),
  listCompletedLessonIdentities: vi.fn(),
  resolveUserNow: vi.fn(),
}));

vi.mock("@/domains/curriculum/curriculum-repository", () => ({
  getLanguageById: mocks.getLanguageById,
}));
vi.mock(
  "@/domains/curriculum/conjugation/conjugation-content-repository",
  () => ({
    getPublishedConjugationSummaries: mocks.getPublishedConjugationSummaries,
  }),
);
vi.mock("@/domains/curriculum/conjugation/lesson-content-repository", () => ({
  listPublishedLessonIdentities: mocks.listPublishedLessonIdentities,
}));
vi.mock("./conjugation-repository", () => ({
  countQualifyingVerbs: mocks.countQualifyingVerbs,
  listVerbCandidates: mocks.listVerbCandidates,
  listConjugationProgress: mocks.listConjugationProgress,
  listCompletedLessonIdentities: mocks.listCompletedLessonIdentities,
}));
vi.mock("@/domains/users/user-clock", () => ({
  resolveUserNow: mocks.resolveUserNow,
}));

import { getConjugationSetup } from "./conjugation-service";

const db = {} as DbClient;
const USER_ID = "11111111-1111-4111-8111-111111111111";
const LANGUAGE_ID = "22222222-2222-4222-8222-222222222222";
const PARAMS: ConjugationSetupParams = {
  mode: "new",
  tense: "all",
  type: "all",
  verbIds: [],
};

function setup() {
  return getConjugationSetup(db, {
    userId: USER_ID,
    languageId: LANGUAGE_ID,
    includeNsfw: true,
    params: PARAMS,
  });
}

/** Every read the service makes once a learner is past the unlock check. */
const READS_AFTER_UNLOCK = [
  mocks.resolveUserNow,
  mocks.listVerbCandidates,
  mocks.getPublishedConjugationSummaries,
  mocks.listConjugationProgress,
  mocks.listPublishedLessonIdentities,
  mocks.listCompletedLessonIdentities,
];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getLanguageById.mockResolvedValue({ id: LANGUAGE_ID, code: "es-MX" });
  mocks.resolveUserNow.mockResolvedValue(new Date("2026-12-13T12:00:00.000Z"));
  mocks.listVerbCandidates.mockResolvedValue({
    verbs: [],
    isTruncated: false,
  });
  mocks.getPublishedConjugationSummaries.mockResolvedValue([]);
  mocks.listConjugationProgress.mockResolvedValue([]);
  mocks.listPublishedLessonIdentities.mockResolvedValue([]);
  mocks.listCompletedLessonIdentities.mockResolvedValue([]);
});

describe("getConjugationSetup — what it reads", () => {
  it("reads only the qualifying-verb count for a learner who has not unlocked Grammar Practice", async () => {
    mocks.countQualifyingVerbs.mockResolvedValue(
      CONJUGATION_UNLOCK_REQUIRED_VERBS - 1,
    );

    await expect(setup()).resolves.toEqual({
      status: "locked",
      unlock: {
        qualifyingVerbCount: CONJUGATION_UNLOCK_REQUIRED_VERBS - 1,
        requiredVerbCount: CONJUGATION_UNLOCK_REQUIRED_VERBS,
        isUnlocked: false,
      },
    });

    expect(mocks.countQualifyingVerbs).toHaveBeenCalledTimes(1);
    for (const read of READS_AFTER_UNLOCK) {
      expect(read).not.toHaveBeenCalled();
    }
  });

  it("reads the verbs, the content and the progress once the learner has unlocked it, each for that learner and language", async () => {
    mocks.countQualifyingVerbs.mockResolvedValue(
      CONJUGATION_UNLOCK_REQUIRED_VERBS,
    );

    const view = await setup();

    expect(view.status).toBe("ready");
    for (const read of READS_AFTER_UNLOCK) {
      expect(read).toHaveBeenCalledTimes(1);
    }
    expect(mocks.listVerbCandidates).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        userId: USER_ID,
        languageId: LANGUAGE_ID,
        includeNsfw: true,
      }),
      expect.any(Number),
    );
    expect(mocks.listConjugationProgress).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ userId: USER_ID, languageId: LANGUAGE_ID }),
    );
    expect(mocks.getPublishedConjugationSummaries).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ languageId: LANGUAGE_ID }),
    );
    // The lessons that can be taken are the language's; the ones completed are this learner's.
    expect(mocks.listPublishedLessonIdentities).toHaveBeenCalledWith(
      db,
      LANGUAGE_ID,
    );
    expect(mocks.listCompletedLessonIdentities).toHaveBeenCalledWith(db, {
      userId: USER_ID,
      languageId: LANGUAGE_ID,
    });
  });

  it("reads nothing about verbs for a language with no conjugation system", async () => {
    mocks.getLanguageById.mockResolvedValue({
      id: LANGUAGE_ID,
      code: "xx-XX",
    });

    await expect(setup()).resolves.toEqual({ status: "unsupported_language" });

    expect(mocks.countQualifyingVerbs).not.toHaveBeenCalled();
    for (const read of READS_AFTER_UNLOCK) {
      expect(read).not.toHaveBeenCalled();
    }
  });
});
