"use client";

import { useEffect, useMemo } from "react";
import {
  ListContextProvider,
  ResourceContextProvider,
  useNotify,
} from "react-admin";
import Box from "@mui/material/Box";

import type { AdminConjugationCounts } from "@/domains/admin";

import { describeAdminError } from "../admin-api-error";
import { AdminProblem, blockingError } from "../admin-problem";
import { OffsetPagination } from "../offset-pagination";
import { ListSkeleton } from "../skeletons";
import { COVERAGE_LABELS, COVERAGE_ORDER } from "./conjugation-labels";
import { ConjugationsDataTable } from "./conjugations-data-table";
import {
  ConjugationsFilters,
  type ConjugationFilterLookups,
} from "./conjugations-filters";
import { useConjugationsList } from "./use-conjugations-list";

/** The header's numbers: where every verb in the language and tense stands, whatever the filters say. */
function CoverageCounts({ counts }: { counts: AdminConjugationCounts }) {
  return (
    <Box
      component="dl"
      aria-label="Coverage counts"
      sx={{ display: "flex", flexWrap: "wrap", gap: 2, m: 0, mb: 2 }}
    >
      {COVERAGE_ORDER.map((status) => (
        <Box
          key={status}
          sx={{ display: "flex", alignItems: "baseline", gap: 0.75 }}
        >
          <Box component="dt" sx={{ fontSize: "0.875rem" }}>
            {COVERAGE_LABELS[status]}
          </Box>
          <Box component="dd" sx={{ m: 0, fontWeight: 500 }}>
            {counts[status]}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

type ListMeta = {
  counts?: AdminConjugationCounts;
  tense?: { code: string; label: string };
  subjectCount?: number;
};

/**
 * `/admin/conjugations`, on React Admin (spec 28 Unit 2): every verb in the
 * curriculum and where its conjugation stands — not started, pending, published,
 * live with changes waiting, archived — as an offset-paginated list with a real
 * total, the coverage counts above it, and filters for level, status and search.
 *
 * It finds work and links to each verb's own editor, where every decision is
 * made. Nothing in this list changes anything.
 *
 * States, per ui-context.md: loading (a skeleton shaped like the table), empty
 * (designed, and told apart from "past the end"), error (in place, a retry only
 * when one could help), forbidden. A denial always replaces whatever rows are
 * still cached; a transient failure keeps them with a warning.
 */
export function ConjugationsListScreen({
  languages,
  levels,
}: ConjugationFilterLookups) {
  const notify = useNotify();
  const lookups = useMemo(
    () => ({
      languages: languages.map((language) => ({
        id: language.id,
        tenses: language.tenses,
      })),
      levels,
    }),
    [languages, levels],
  );
  const list = useConjugationsList(lookups);

  const problem = blockingError(list.error, Boolean(list.rows));

  const refreshFailed = list.isRefetchError && !problem;
  const refreshError = list.error;
  useEffect(() => {
    if (refreshFailed) {
      notify(describeAdminError(refreshError).message, { type: "warning" });
    }
  }, [refreshFailed, refreshError, notify]);

  const meta = list.meta as ListMeta | undefined;
  // The server's answer once it has one; until then the tense the address names.
  const tenseCode = meta?.tense?.code ?? list.state.filters.tense ?? "";

  return (
    <ResourceContextProvider value="conjugations">
      <ListContextProvider value={list.listContext}>
        {meta?.counts ? <CoverageCounts counts={meta.counts} /> : null}
        <ConjugationsFilters languages={languages} levels={levels} />
        {problem ? (
          <AdminProblem error={problem} onRetry={() => void list.refetch()} />
        ) : list.isPending ? (
          <ListSkeleton label="Loading conjugations…" rows={6} />
        ) : (
          <>
            <ConjugationsDataTable
              tenseCode={tenseCode}
              subjectCount={meta?.subjectCount ?? 0}
            />
            <OffsetPagination
              from={list.pagination.from}
              to={list.pagination.to}
              total={list.pagination.total}
              hasPreviousPage={list.pagination.hasPreviousPage}
              hasNextPage={list.pagination.hasNextPage}
              locked={list.pagination.locked}
              onPrevious={list.pagination.goToPreviousPage}
              onNext={list.pagination.goToNextPage}
            />
          </>
        )}
      </ListContextProvider>
    </ResourceContextProvider>
  );
}
