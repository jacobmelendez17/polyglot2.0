"use client";

import { useListContext } from "react-admin";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";

import {
  hasActiveConjugationFilters,
  type ConjugationListFilters,
} from "./conjugations-list-params";

/**
 * The designed empty states for the coverage list (ui-context.md "Interface
 * States"): no verbs in the language yet; no verb matching the filters; and the
 * one that is easy to miss — an offset past the end, after the rows beyond it
 * were removed. That page is empty but the list is not, and it needs a way back,
 * not a "no verbs" that would be untrue.
 */
export function ConjugationsListEmpty() {
  const { hasPreviousPage, filterValues } = useListContext();
  const filtered = hasActiveConjugationFilters(
    filterValues as ConjugationListFilters,
  );

  return (
    <Box
      sx={{
        border: "1px solid var(--border-default)",
        borderRadius: "calc(var(--radius) * 1.4)",
        p: 4,
        textAlign: "center",
      }}
    >
      {hasPreviousPage ? (
        <>
          <Typography sx={{ fontWeight: 500 }}>
            There is nothing more on this page
          </Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            What was here has changed. Go back to see the rest.
          </Typography>
        </>
      ) : filtered ? (
        <>
          <Typography sx={{ fontWeight: 500 }}>
            No verbs match these filters
          </Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            Try a different filter, or clear one.
          </Typography>
        </>
      ) : (
        <>
          <Typography sx={{ fontWeight: 500 }}>
            No verbs in this language yet
          </Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            Verbs appear here once vocabulary with the part of speech “verb” is
            added to the curriculum.
          </Typography>
        </>
      )}
    </Box>
  );
}
