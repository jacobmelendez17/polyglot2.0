"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  adminConjugationSentenceCommandSchema,
  adminConjugationSentenceSaveSchema,
  canManageCurriculum,
  canPublishCurriculum,
} from "@/domains/admin";
import {
  archiveConjugationSentence,
  deleteConjugationSentence,
  publishConjugationSentence,
  restoreConjugationSentence,
  saveConjugationSentence,
} from "@/domains/admin/server";
import type { ConjugationSentenceCommandResult } from "@/domains/admin/server";
import type { PolyglotUser } from "@/domains/users";
import { requireUser } from "@/domains/users/server";
import { AdminError } from "@/lib/errors/admin-errors";

/**
 * Thin Server Action entry points for Grammar Practice's practice sentences
 * (spec 28 §16). Every payload is validated with Zod, every action
 * re-authenticates and re-checks the role server-side — never trusting a hidden
 * button — and every rule stays in `domains/admin`. Writing and deleting are for
 * anyone who manages curriculum; approving, withdrawing and restoring are for an
 * Admin, which is where a writer's work waits for review.
 */

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

type Actor = Pick<PolyglotUser, "id" | "role">;

async function runSentenceAction<T>(
  permits: (user: { role: PolyglotUser["role"] }) => boolean,
  fn: (user: Actor) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const user = await requireUser();
    if (!permits(user)) {
      return {
        ok: false,
        error: {
          code: "FORBIDDEN",
          message: "You don't have access to do that.",
        },
      };
    }
    return { ok: true, data: await fn(user) };
  } catch (error) {
    if (error instanceof AdminError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    if (error instanceof z.ZodError) {
      return {
        ok: false,
        error: {
          code: "CURRICULUM_VALIDATION_FAILED",
          message: "That request could not be understood.",
        },
      };
    }
    console.error("Unexpected conjugation sentence action error", error);
    return {
      ok: false,
      error: {
        code: "UNKNOWN",
        message: "Something went wrong. Please try again.",
      },
    };
  }
}

function refresh(learningItemId: string) {
  revalidatePath(`/admin/conjugations/${learningItemId}/sentences`);
}

export async function saveConjugationSentenceAction(
  input: z.input<typeof adminConjugationSentenceSaveSchema>,
): Promise<ActionResult<ConjugationSentenceCommandResult>> {
  return runSentenceAction(canManageCurriculum, async (user) => {
    const parsed = adminConjugationSentenceSaveSchema.parse(input);
    const result = await saveConjugationSentence({
      ...parsed,
      actorUserId: user.id,
      actorCanPublish: canPublishCurriculum(user),
    });
    refresh(parsed.learningItemId);
    return result;
  });
}

export async function publishConjugationSentenceAction(
  input: z.input<typeof adminConjugationSentenceCommandSchema>,
): Promise<ActionResult<ConjugationSentenceCommandResult>> {
  return runSentenceAction(canPublishCurriculum, async (user) => {
    const parsed = adminConjugationSentenceCommandSchema.parse(input);
    const result = await publishConjugationSentence({
      ...parsed,
      actorUserId: user.id,
    });
    refresh(parsed.learningItemId);
    return result;
  });
}

export async function archiveConjugationSentenceAction(
  input: z.input<typeof adminConjugationSentenceCommandSchema>,
): Promise<ActionResult<ConjugationSentenceCommandResult>> {
  return runSentenceAction(canPublishCurriculum, async (user) => {
    const parsed = adminConjugationSentenceCommandSchema.parse(input);
    const result = await archiveConjugationSentence({
      ...parsed,
      actorUserId: user.id,
    });
    refresh(parsed.learningItemId);
    return result;
  });
}

export async function restoreConjugationSentenceAction(
  input: z.input<typeof adminConjugationSentenceCommandSchema>,
): Promise<ActionResult<ConjugationSentenceCommandResult>> {
  return runSentenceAction(canPublishCurriculum, async (user) => {
    const parsed = adminConjugationSentenceCommandSchema.parse(input);
    const result = await restoreConjugationSentence({
      ...parsed,
      actorUserId: user.id,
    });
    refresh(parsed.learningItemId);
    return result;
  });
}

export async function deleteConjugationSentenceAction(
  input: z.input<typeof adminConjugationSentenceCommandSchema>,
): Promise<ActionResult<ConjugationSentenceCommandResult>> {
  return runSentenceAction(canManageCurriculum, async (user) => {
    const parsed = adminConjugationSentenceCommandSchema.parse(input);
    const result = await deleteConjugationSentence({
      ...parsed,
      actorUserId: user.id,
      actorCanPublish: canPublishCurriculum(user),
    });
    refresh(parsed.learningItemId);
    return result;
  });
}
