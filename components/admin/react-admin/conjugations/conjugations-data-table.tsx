"use client";

import NextLink from "next/link";
import { DataTable } from "react-admin";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";

import type { AdminConjugationRow } from "@/domains/admin";

import { ConjugationCoverageBadge } from "./conjugation-coverage-badge";
import { CLASSIFICATION_LABELS } from "./conjugation-labels";
import { ConjugationsListEmpty } from "./conjugations-list-empty";

/**
 * The coverage list's table (spec 28 Unit 2): React Admin's `DataTable` — one
 * row per verb, where its conjugation stands, how it is classified, and how many
 * of the chart's forms are live. The verb is the **link** into its own editor,
 * named "Edit <verb>" for assistive technology so a screen reader can tell the
 * rows apart and still hears what activating it does. There is no row-wide click
 * target.
 *
 * Row click is off (`rowClick={false}`): React Admin's row navigation goes
 * through its own contained router and could never reach a real Next route — the
 * verb's link does that. No column sorts: the one ordering is the list's (level,
 * then curriculum position). There is no selection: nothing here acts on many
 * verbs at once.
 *
 * On a phone the table keeps what the screen is for — the verb, where it stands,
 * and the way in — and lets the classification and the form count give way
 * first; the editor has them all. It scrolls inside its own frame, never the page.
 */
export function ConjugationsDataTable({
  tenseCode,
  subjectCount,
}: {
  /** The tense the list is about; the editor opens on it. */
  tenseCode: string;
  /** How many forms a complete chart has. */
  subjectCount: number;
}) {
  return (
    <DataTable<AdminConjugationRow>
      aria-label="Conjugation coverage"
      rowClick={false}
      bulkActionButtons={false}
      empty={<ConjugationsListEmpty />}
      sx={{
        // A wide table scrolls inside its own box instead of widening the page.
        "& .RaDataTable-tableWrapper": { overflowX: "auto" },
        "& .column-classification": {
          display: { xs: "none", sm: "table-cell" },
        },
        "& .column-formCount": { display: { xs: "none", sm: "table-cell" } },
        border: "1px solid var(--border-default)",
        borderRadius: "calc(var(--radius) * 1.4)",
        overflow: "hidden",
        maxWidth: "100%",
      }}
    >
      <DataTable.Col<AdminConjugationRow>
        source="term"
        label="Verb"
        disableSort
        sx={{ minWidth: 150 }}
        render={(row) => (
          <>
            <Link
              component={NextLink}
              href={`/admin/conjugations/${row.id}?${new URLSearchParams({ tense: tenseCode })}`}
              underline="hover"
              aria-label={`Edit ${row.term}`}
              sx={{
                display: "block",
                width: "fit-content",
                maxWidth: "100%",
                color: "text.primary",
                fontWeight: 500,
                overflowWrap: "break-word",
                "&:focus-visible": {
                  outline: "2px solid var(--ring)",
                  outlineOffset: 2,
                },
              }}
            >
              {row.term}
            </Link>
            <Typography variant="caption" sx={{ display: "block" }}>
              {row.meaning} · Level {row.levelNumber}
            </Typography>
          </>
        )}
      />
      <DataTable.Col<AdminConjugationRow>
        source="classification"
        label="Classification"
        disableSort
        render={(row) =>
          row.classification ? CLASSIFICATION_LABELS[row.classification] : "—"
        }
      />
      <DataTable.Col<AdminConjugationRow>
        source="formCount"
        label="Forms saved"
        disableSort
        render={(row) => (
          <Typography
            component="span"
            variant="body2"
            sx={{ whiteSpace: "nowrap" }}
          >
            {row.formCount} of {subjectCount}
          </Typography>
        )}
      />
      <DataTable.Col<AdminConjugationRow>
        source="coverage"
        label="Status"
        disableSort
        render={(row) => <ConjugationCoverageBadge status={row.coverage} />}
      />
    </DataTable>
  );
}
