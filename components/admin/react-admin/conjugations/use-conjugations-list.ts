import { useMemo } from "react";

import {
  CONJUGATION_LIST_PAGE_SIZE,
  CONJUGATION_LIST_SORT,
  type AdminConjugationRow,
} from "@/domains/admin";

import { useOffsetList } from "../use-offset-list";
import {
  conjugationListCodec,
  type ConjugationListFilters,
  type ConjugationListLookups,
} from "./conjugations-list-params";

/**
 * The conjugation coverage list's controller (spec 28 Unit 2): the shared
 * offset-paginated list controller (`useOffsetList`) with the list's own URL —
 * `?language=&tense=&level=&coverage=&search=&offset=` — read from the real
 * address, so a filtered list is bookmarkable and survives a refresh.
 */
export function useConjugationsList(lookups: ConjugationListLookups) {
  const codec = useMemo(() => conjugationListCodec(lookups), [lookups]);

  return useOffsetList<ConjugationListFilters, AdminConjugationRow>({
    resource: "conjugations",
    title: "Conjugations",
    sort: CONJUGATION_LIST_SORT,
    pageSize: CONJUGATION_LIST_PAGE_SIZE,
    codec,
  });
}
