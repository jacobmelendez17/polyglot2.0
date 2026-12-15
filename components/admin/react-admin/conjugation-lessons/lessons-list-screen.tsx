"use client";

import NextLink from "next/link";
import { useGetList } from "react-admin";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";

import type { AdminConjugationLessonRow } from "@/domains/admin";
import type { ConjugationLessonCoverageStatus } from "@/domains/curriculum/conjugation";

import { AdminProblem, blockingError } from "../admin-problem";
import { ConjugationCoverageBadge } from "../conjugations/conjugation-coverage-badge";
import {
  COVERAGE_LABELS,
  COVERAGE_ORDER,
} from "../conjugations/conjugation-labels";
import { ListSkeleton } from "../skeletons";

type Row = AdminConjugationLessonRow & { id: string };

type ListMeta = {
  tense?: { code: string; label: string };
  tenses?: { code: string; label: string }[];
};

export type LessonListLanguage = {
  id: string;
  name: string;
  tenses: { code: string; label: string }[];
};

/** The header's numbers: where every shared lesson of the language and tense stands. */
function CoverageCounts({ rows }: { rows: readonly Row[] }) {
  const counts = Object.fromEntries(
    COVERAGE_ORDER.map((status) => [
      status,
      rows.filter((row) => row.coverage === status).length,
    ]),
  ) as Record<ConjugationLessonCoverageStatus, number>;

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

/** A choice made by navigating: each option is a link, the current one marked. Absent when there is nothing to choose between. */
function ChoiceLinks({
  label,
  choices,
}: {
  label: string;
  choices: { name: string; href: string; current: boolean }[];
}) {
  if (choices.length < 2) return null;
  return (
    <Box
      component="nav"
      aria-label={label}
      sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mb: 1.5 }}
    >
      {choices.map((choice) => (
        <Link
          key={choice.href}
          component={NextLink}
          href={choice.href}
          underline={choice.current ? "always" : "hover"}
          aria-current={choice.current ? "page" : undefined}
          sx={{
            color: "text.primary",
            fontWeight: choice.current ? 700 : 400,
          }}
        >
          {choice.name}
        </Link>
      ))}
    </Box>
  );
}

/**
 * `/admin/conjugations/lessons`, on React Admin (spec 28 Unit 4): every shared
 * Grammar Practice lesson of a language and tense and where it stands — not
 * started, pending, published, live with changes waiting, archived — one row per
 * regular group, whether or not anyone has started it. That is what makes a
 * missing lesson visible (spec 28 §16.5).
 *
 * It finds work and links to each lesson's own editor, where every decision is
 * made; nothing here changes anything. A language has only a handful of regular
 * groups, so the list is whole, not paged. A verb's *own* lesson is reached from
 * the verb, in the conjugation editor, and the page says so.
 *
 * States, per ui-context.md: loading (a skeleton shaped like the table), empty
 * (said in words), error (in place, a retry only when one could help), forbidden.
 */
export function LessonsListScreen({
  languageId,
  tenseCode,
  languages,
}: {
  languageId: string;
  /** The tense the address names; absent means the language's first. */
  tenseCode?: string;
  languages: LessonListLanguage[];
}) {
  const list = useGetList<Row>("conjugationLessons", {
    pagination: { page: 1, perPage: 100 },
    sort: { field: "key", order: "ASC" },
    meta: { language: languageId, tense: tenseCode },
  });

  const problem = blockingError(list.error, Boolean(list.data));
  if (problem) {
    return <AdminProblem error={problem} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending || !list.data) {
    return <ListSkeleton label="Loading lessons…" rows={3} />;
  }

  const meta = list.meta as ListMeta | undefined;
  // The server's answer once it has one; until then the tense the address names.
  const tense = meta?.tense;
  const activeTense = tense?.code ?? tenseCode ?? "";
  const language = languages.find((candidate) => candidate.id === languageId);
  const rows = list.data;

  const href = (language: string, tenseOf?: string) =>
    `/admin/conjugations/lessons?${new URLSearchParams({
      language,
      ...(tenseOf ? { tense: tenseOf } : {}),
    })}`;

  return (
    <>
      <ChoiceLinks
        label="Language"
        choices={languages.map((candidate) => ({
          name: candidate.name,
          href: href(candidate.id),
          current: candidate.id === languageId,
        }))}
      />
      <ChoiceLinks
        label="Tense"
        choices={(meta?.tenses ?? language?.tenses ?? []).map((candidate) => ({
          name: candidate.label,
          href: href(languageId, candidate.code),
          current: candidate.code === activeTense,
        }))}
      />

      {rows.length === 0 ? (
        <Typography variant="body2">
          This language has no regular verb groups, so it has no shared lessons.
        </Typography>
      ) : (
        <>
          <CoverageCounts rows={rows} />
          <TableContainer
            sx={{
              border: "1px solid var(--border-default)",
              borderRadius: "calc(var(--radius) * 1.4)",
              maxWidth: "100%",
            }}
          >
            <Table aria-label="Shared lessons">
              <TableHead>
                <TableRow>
                  <TableCell>Lesson</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell>
                      <Link
                        component={NextLink}
                        href={`/admin/conjugations/lessons/${encodeURIComponent(row.key)}?${new URLSearchParams(
                          {
                            language: languageId,
                            ...(activeTense ? { tense: activeTense } : {}),
                          },
                        )}`}
                        underline="hover"
                        aria-label={`Edit ${row.title}`}
                        sx={{
                          color: "text.primary",
                          fontWeight: 500,
                          overflowWrap: "break-word",
                          "&:focus-visible": {
                            outline: "2px solid var(--ring)",
                            outlineOffset: 2,
                          },
                        }}
                      >
                        {row.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <ConjugationCoverageBadge status={row.coverage} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      <Typography variant="body2" sx={{ mt: 2 }}>
        A verb that is not regular has its own lesson, edited from the verb:
        open it in{" "}
        <Link
          component={NextLink}
          href={`/admin/conjugations?${new URLSearchParams({
            language: languageId,
            ...(activeTense ? { tense: activeTense } : {}),
          })}`}
          underline="always"
          sx={{ color: "text.primary" }}
        >
          Conjugations
        </Link>
        .
      </Typography>
    </>
  );
}
