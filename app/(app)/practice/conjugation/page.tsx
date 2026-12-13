import type { Metadata } from "next";

import { ConjugationHeader } from "@/components/practice/conjugation/conjugation-header";
import { ConjugationSetup } from "@/components/practice/conjugation/conjugation-setup";
import {
  parseConjugationSetupParams,
  type RawConjugationSearchParams,
} from "@/domains/practice/conjugation";
import { getConjugationSetup } from "@/domains/practice/conjugation/server";
import { requireUser } from "@/domains/users/server";

export const metadata: Metadata = {
  title: "Grammar conjugations — Polyglot",
};

type ConjugationSetupPageProps = {
  searchParams: Promise<RawConjugationSearchParams>;
};

/**
 * Grammar Practice setup (spec 28 §7). Mode, tense, verb type and the ticked
 * verbs are all URL state, so the server renders the chosen view and the
 * controls only navigate. Browsing this page is a pure read: it cannot change
 * SRS state, conjugation progress, or an unlock.
 *
 * Whether the learner may see anything beyond the locked panel is decided by
 * `getConjugationSetup` on the server, from their own progress — typing this
 * URL early shows the same locked state the Practice hub does.
 */
export default async function ConjugationSetupPage({
  searchParams,
}: ConjugationSetupPageProps) {
  const params = parseConjugationSetupParams(await searchParams);

  // proxy.ts protects /practice, and requireUser() throws (rather than
  // returning null) when unauthenticated, so an unauthenticated request
  // never reaches this far in practice.
  const user = await requireUser();
  const view = await getConjugationSetup({
    userId: user.id,
    languageId: user.activeLanguageId,
    params,
  });

  return (
    <>
      <ConjugationHeader />
      <ConjugationSetup view={view} />
    </>
  );
}
