import type {
  ConjugationClassification,
  ConjugationCoverageStatus,
} from "@/domains/curriculum/conjugation";

/** What each coverage state is called on screen (spec 28 §16.5: incomplete coverage must be communicated). */
export const COVERAGE_LABELS = {
  missing: "Not started",
  pending: "Pending",
  published: "Published",
  changes_pending: "Changes waiting",
  archived: "Archived",
} as const satisfies Record<ConjugationCoverageStatus, string>;

/** Where work is first: what needs a person leads the header and the filter, as the dictionary queue's does. */
export const COVERAGE_ORDER = [
  "missing",
  "pending",
  "changes_pending",
  "published",
  "archived",
] as const satisfies readonly ConjugationCoverageStatus[];

export const CLASSIFICATION_LABELS = {
  regular: "Regular",
  irregular: "Irregular",
} as const satisfies Record<ConjugationClassification, string>;
