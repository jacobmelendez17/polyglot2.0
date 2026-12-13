import { db } from "@/db/client";
import { getEffectiveContentPreferences } from "@/domains/users/server";

import { getConjugationSetup as getConjugationSetupInjectable } from "./conjugation-service";
import type {
  ConjugationSetupParams,
  ConjugationSetupView,
} from "./conjugation-types";

/**
 * Server-only entry point for Grammar Practice's learner side.
 * `conjugation-service.ts` takes an injected `DbClient` so it stays testable
 * against a rolled-back transaction; this binds the real database and resolves
 * the learner's own NSFW preference here, at the binding, the same way
 * `databaseCurriculumReader` does — so the injectable service never has to
 * know Settings exists. Import from here only in server-only files, never a
 * `"use client"` component; `./index.ts` is the client-safe surface.
 */
export async function getConjugationSetup(input: {
  userId: string;
  languageId: string;
  params: ConjugationSetupParams;
}): Promise<ConjugationSetupView> {
  const { showNsfwContent } = await getEffectiveContentPreferences(
    input.userId,
  );
  return getConjugationSetupInjectable(db, {
    ...input,
    includeNsfw: showNsfwContent,
  });
}
