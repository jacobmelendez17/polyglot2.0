import { describe, expect, it } from "vitest";

import {
  adminConjugationSentenceCommandSchema,
  adminConjugationSentenceSaveSchema,
} from "./admin-conjugation-sentence-contract";

// Ids are composed at runtime: this file has no literal that looks like a credential.
const id = (n: number) =>
  [8, 4, 4, 4, 12]
    .map((length) => String(n).repeat(length).slice(0, length))
    .join("-");

const content = {
  subjectCode: "yo",
  kind: "simple" as const,
  text: "Yo ___ en casa.",
  translation: "I am at home.",
  answer: "estoy",
  acceptedVariations: [],
  availableFromLevel: 1,
};

describe("adminConjugationSentenceSaveSchema", () => {
  const base = {
    learningItemId: id(1),
    tenseCode: "present_indicative",
    sentenceId: null,
    expectedVersion: null,
    idempotencyKey: id(2),
    content,
  };

  it("accepts a new sentence and an edit of an existing one", () => {
    expect(adminConjugationSentenceSaveSchema.safeParse(base).success).toBe(
      true,
    );
    expect(
      adminConjugationSentenceSaveSchema.safeParse({
        ...base,
        sentenceId: id(3),
        expectedVersion: 4,
      }).success,
    ).toBe(true);
  });

  it("refuses a body that tries to say who the actor is or what status to set", () => {
    expect(
      adminConjugationSentenceSaveSchema.safeParse({
        ...base,
        actorUserId: id(9),
      }).success,
    ).toBe(false);
    expect(
      adminConjugationSentenceSaveSchema.safeParse({
        ...base,
        content: { ...content, status: "published" },
      }).success,
    ).toBe(false);
  });

  it("refuses a malformed id, a tense with odd characters, and a version below one", () => {
    expect(
      adminConjugationSentenceSaveSchema.safeParse({
        ...base,
        learningItemId: "x",
      }).success,
    ).toBe(false);
    expect(
      adminConjugationSentenceSaveSchema.safeParse({
        ...base,
        tenseCode: "Present Indicative",
      }).success,
    ).toBe(false);
    expect(
      adminConjugationSentenceSaveSchema.safeParse({
        ...base,
        sentenceId: id(3),
        expectedVersion: 0,
      }).success,
    ).toBe(false);
  });
});

describe("adminConjugationSentenceCommandSchema", () => {
  it("needs the sentence and the version the screen last saw", () => {
    const ok = {
      learningItemId: id(1),
      tenseCode: "present_indicative",
      sentenceId: id(3),
      expectedVersion: 2,
      idempotencyKey: id(2),
    };
    expect(adminConjugationSentenceCommandSchema.safeParse(ok).success).toBe(
      true,
    );
    expect(
      adminConjugationSentenceCommandSchema.safeParse({
        ...ok,
        expectedVersion: null,
      }).success,
    ).toBe(false);
  });
});
