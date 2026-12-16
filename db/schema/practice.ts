import {
  index,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { languages } from "./languages";
import { users } from "./users";

/**
 * The practice activities a learner can complete (architecture.md's
 * `practice` domain). Mirrors `domains/practice`'s `PRACTICE_TYPES`; adding
 * a value here is additive and safe against the previously deployed app.
 */
export const practiceTypeEnum = pgEnum("practice_type", [
  "listening",
  "speaking",
  "stories",
  "sentences",
  "journal",
  "conjugation",
]);

/**
 * One row per *completed* practice session, the source of the Practice hub's
 * "N this week" and "last practiced" figures. It is an activity log only:
 * nothing here is an SRS stage, a review time, or a skill-progression value,
 * so it can never affect curriculum progress (code-standards.md's Practice
 * Standards). Skill progression, when it is specified, gets its own tables.
 *
 * Rows are written by each practice's own completion flow, not by the hub.
 * Grammar Practice writes one when a session reaches its summary (spec 28
 * Unit 7); `source_session_id` is that session's id, so a summary that is
 * submitted twice is one row. Other practices leave it null, and a null never
 * collides.
 */
export const practiceSessions = pgTable(
  "practice_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    languageId: uuid("language_id")
      .notNull()
      .references(() => languages.id, { onDelete: "restrict" }),
    practiceType: practiceTypeEnum("practice_type").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
    sourceSessionId: uuid("source_session_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // The hub reads one learner's recent sessions for one language, and the
    // most recent session per practice type.
    index("practice_sessions_user_language_completed_idx").on(
      t.userId,
      t.languageId,
      t.completedAt,
    ),
    uniqueIndex("practice_sessions_user_source_session_key").on(
      t.userId,
      t.sourceSessionId,
    ),
  ],
);
