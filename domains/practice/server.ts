import { db } from "@/db/client";
import { getEffectiveContentPreferences } from "@/domains/users/server";

import { getPracticeHub as getPracticeHubInjectable } from "./practice-service";
import type { PracticeHubView } from "./practice-types";

/**
 * Server-only entry point for `domains/practice`. `practice-service.ts` takes
 * an injected `DbClient` so it stays testable against a rolled-back
 * transaction; this binds the real app database. Import from here only in
 * server-only files, never a `"use client"` component — `./index.ts` is the
 * client-safe surface.
 *
 * The learner's NSFW preference is resolved here, at the binding, because it
 * decides which verbs count toward Grammar Practice's unlock — the same place
 * `databaseCurriculumReader` resolves it, so the injectable service never has
 * to know Settings exists.
 */
export async function getPracticeHub(input: {
  userId: string;
  languageId: string;
  timeZone: string;
}): Promise<PracticeHubView> {
  const { showNsfwContent } = await getEffectiveContentPreferences(
    input.userId,
  );
  return getPracticeHubInjectable(db, {
    ...input,
    includeNsfw: showNsfwContent,
  });
}
