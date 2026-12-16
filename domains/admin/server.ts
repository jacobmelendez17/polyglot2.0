/**
 * Server-only entry point for `domains/admin`. `./audit-service.ts`
 * transitively imports `db/client.ts` — import from here only in
 * server-only files, never a `"use client"` component. `./index.ts` stays
 * safe for a client component to value-import (pure authorization
 * predicates and audit types only). See `domains/srs/server.ts` /
 * `domains/progress/server.ts` for the same pattern and why it exists —
 * this is the split the Unit 1 docstring anticipated before this domain
 * had anything DB-touching to export.
 */
export { getAuditEvents, recordAuditEvent } from "./audit-service";
export {
  applyDictionaryFieldsToItem,
  archiveConjugation,
  archiveConjugationLesson,
  archiveConjugationSentence,
  archiveCurriculumImport,
  archiveItem,
  bulkArchiveItems,
  bulkImportVocabulary,
  bulkMoveItems,
  bulkPublishPendingItems,
  changeUserRole,
  confirmCurriculumImport,
  createCurriculumImportUpload,
  createItem,
  createLevel,
  createVocabularyGroup,
  deleteConjugationSentence,
  deleteItem,
  discardConjugationDraft,
  discardConjugationLessonDraft,
  getConjugationCoverage,
  getConjugationEditor,
  getConjugationLessonCoverage,
  getConjugationLessonEditor,
  getConjugationSentenceEditor,
  getCurriculumImportStatus,
  listActiveCurriculumImports,
  listAdminUsers,
  listArchivedCurriculumImportsForHistory,
  listCurriculumImportRowsForReview,
  moveItem,
  mutateGrammarContentBlock,
  saveGrammarContentBlocks,
  mutateItemExample,
  mutateItemResource,
  mutateUsageContext,
  permanentlyDeleteCurriculumImport,
  previewVocabularyImport,
  publishConjugation,
  publishConjugationLesson,
  publishConjugationSentence,
  publishImportedDraftChanges,
  publishItem,
  reorderItems,
  reorderVocabularyGroups,
  resetDictionaryFieldOverride,
  resetOwnAccountProgress,
  resolveCurriculumImportRow,
  restoreConjugation,
  restoreConjugationLesson,
  restoreConjugationSentence,
  reviseCurriculumImportRow,
  retryCurriculumImport,
  saveConjugation,
  saveConjugationLesson,
  saveConjugationSentence,
  unarchiveCurriculumImport,
  updateItem,
  updateLevel,
  updateVocabularyGroup,
} from "./admin-mutation-service";
export type {
  CreateCurriculumImportUploadInput,
  CreateCurriculumImportUploadResult,
  PreviewVocabularyImportServiceInput,
} from "./admin-mutation-service";
export type {
  ConjugationCommandResult,
  ConjugationCoveragePage,
} from "./conjugation-content-service";
export type {
  ConjugationLessonCommandResult,
  ConjugationLessonCoveragePage,
} from "./conjugation-lesson-service";
export type { ConjugationSentenceCommandResult } from "./conjugation-sentence-service";
export type { CurriculumImportsPage } from "./curriculum-import-types";
export type { ConfirmCurriculumImportResult } from "./curriculum-import-service";
export type {
  CurriculumImportRecord,
  CurriculumImportRowClassification,
  CurriculumImportRowDisposition,
  CurriculumImportRowRecord,
  CurriculumImportRowsPage,
  CurriculumImportStatus,
} from "./curriculum-import-types";
export type { ResetOwnAccountProgressServiceInput } from "./account-reset-service";
export type {
  ChangeUserRoleResult,
  ChangeUserRoleServiceInput,
} from "./user-role-service";
export type {
  BulkImportVocabularyResult,
  BulkImportVocabularyServiceInput,
  ImportRowDecision,
  ImportRowPreview,
} from "./bulk-import-service";
export type { BulkPublishDraftedItemsResult } from "@/domains/curriculum";
export type {
  ApplyDictionaryFieldsResult,
  ExampleMutation,
  ExampleServiceInput,
  UsageContextMutation,
  UsageContextServiceInput,
  ApplyDictionaryFieldsServiceInput,
  ArchiveItemServiceInput,
  BulkArchiveItemsServiceInput,
  BulkMoveItemsServiceInput,
  BulkPublishPendingItemsServiceInput,
  CreateItemServiceInput,
  CreateLevelServiceInput,
  CreateVocabularyGroupServiceInput,
  DeleteItemServiceInput,
  MoveItemServiceInput,
  PublishItemServiceInput,
  ReorderItemsServiceInput,
  ReorderVocabularyGroupsServiceInput,
  ResetDictionaryFieldServiceInput,
  UpdateItemServiceInput,
  UpdateLevelServiceInput,
  UpdateVocabularyGroupServiceInput,
} from "./publication-service";
