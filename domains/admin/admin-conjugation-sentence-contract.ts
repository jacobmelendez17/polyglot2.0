import { z } from "zod";

import { conjugationSentenceContentSchema } from "@/domains/curriculum/conjugation";

/**
 * What an Admin sentence command must look like on the wire (spec 28 §16).
 * Defined once and used by the Server Actions that carry the commands, so the
 * shape is checked before anything reaches the service — and pure and
 * framework-free, so a `"use client"` module can value-import it.
 *
 * Authority is on the server: the actor is the session, and nothing in a body
 * can name another user, claim a role, or say whether a sentence is published —
 * a command names the sentence and the version it last saw, and the service
 * decides the rest.
 */

// This codebase's seeded ids are valid Postgres uuids but not RFC 4122
// version/variant compliant, so `z.uuid()` would reject real data.
const uuidLike = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    "Invalid UUID",
  );

/** A tense code as the configuration spells it: lower-case words joined by underscores. */
const tenseCodeSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9_]+$/, "Invalid tense");

const expectedVersionSchema = z.number().int().positive();

/** Writes a sentence: a new one (`sentenceId` and `expectedVersion` both `null`) or an edit to an existing one. */
export const adminConjugationSentenceSaveSchema = z
  .object({
    learningItemId: uuidLike,
    tenseCode: tenseCodeSchema,
    sentenceId: uuidLike.nullable(),
    expectedVersion: expectedVersionSchema.nullable(),
    idempotencyKey: uuidLike,
    content: conjugationSentenceContentSchema,
  })
  .strict();

/** Publish, archive, restore and delete all name a sentence and the version the screen last saw. */
export const adminConjugationSentenceCommandSchema = z
  .object({
    learningItemId: uuidLike,
    tenseCode: tenseCodeSchema,
    sentenceId: uuidLike,
    expectedVersion: expectedVersionSchema,
    idempotencyKey: uuidLike,
  })
  .strict();

export type AdminConjugationSentenceSaveInput = z.infer<
  typeof adminConjugationSentenceSaveSchema
>;
export type AdminConjugationSentenceCommandInput = z.infer<
  typeof adminConjugationSentenceCommandSchema
>;
