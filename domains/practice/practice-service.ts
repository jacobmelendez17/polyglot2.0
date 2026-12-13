import type { DbClient } from "@/db/client";
import { resolveUserNow } from "@/domains/users/user-clock";
import { startOfDayInTimeZone } from "@/lib/time/zoned-date";

import { getConjugationFeatureState } from "./conjugation/conjugation-service";
import { PRACTICE_ACTIVITY_WINDOW_DAYS } from "./practice-catalog";
import { buildPracticeHubView } from "./practice-hub-view";
import { getPracticeActivity } from "./practice-repository";
import type {
  PracticeConjugationFeature,
  PracticeHubView,
} from "./practice-types";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The Practice hub's read model. Reads only: it never writes progress or
 * touches core SRS state (architecture.md's `practice` boundary). Grammar
 * Practice's unlock is the one decided value it carries, and it is decided
 * here on the server from the learner's own progress, never taken from the
 * request. Takes an injected `DbClient` and is bound to the real database
 * in `./server.ts`, the same split `domains/dashboard` uses.
 *
 * `now` goes through `resolveUserNow` so a sandbox persona sees its own
 * simulated clock, like every other time-sensitive read here. "Today" starts
 * at midnight in the learner's own `timeZone`, not the server's.
 */
export async function getPracticeHub(
  db: DbClient,
  {
    userId,
    languageId,
    timeZone,
    includeNsfw,
  }: {
    userId: string;
    languageId: string;
    timeZone: string;
    /** The learner's NSFW preference, resolved at the server binding. It decides which verbs count toward Grammar Practice's unlock. */
    includeNsfw: boolean;
  },
): Promise<PracticeHubView> {
  const now = await resolveUserNow(db, userId);
  const since = new Date(
    now.getTime() - PRACTICE_ACTIVITY_WINDOW_DAYS * DAY_MS,
  );
  const todayStart = startOfDayInTimeZone(now, timeZone);
  const [activity, conjugationState] = await Promise.all([
    getPracticeActivity(db, userId, languageId, since, todayStart),
    getConjugationFeatureState(db, { userId, languageId, includeNsfw }),
  ]);
  const conjugation: PracticeConjugationFeature = conjugationState
    ? {
        status: "supported",
        tenseLabels: conjugationState.config.tenses.map((tense) => tense.label),
        unlock: conjugationState.unlock,
      }
    : { status: "unsupported" };
  return buildPracticeHubView(activity, now, conjugation);
}
