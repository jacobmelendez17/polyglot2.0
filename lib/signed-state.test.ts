import { describe, expect, it } from "vitest";

import { readSignedState, signState } from "./signed-state";

const SECRET = "s".repeat(48);

describe("signState / readSignedState", () => {
  it("round-trips a payload", async () => {
    const payload = { purpose: "x", n: 1, nested: { a: ["b", null] } };
    const token = await signState(SECRET, payload);
    expect(await readSignedState(SECRET, token)).toEqual(payload);
  });

  it("round-trips non-ASCII text", async () => {
    const payload = { form: "habló", label: "él / ella / usted" };
    expect(
      await readSignedState(SECRET, await signState(SECRET, payload)),
    ).toEqual(payload);
  });

  it("refuses a token signed with another secret", async () => {
    const token = await signState(SECRET, { a: 1 });
    expect(
      await readSignedState("another-secret-0123456789", token),
    ).toBeNull();
  });

  it("refuses a payload that was changed", async () => {
    const [payload, signature] = (await signState(SECRET, { a: 1 })).split(".");
    const changed = btoa(JSON.stringify({ a: 2 }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(payload).not.toBe(changed);
    expect(await readSignedState(SECRET, `${changed}.${signature}`)).toBeNull();
  });

  it.each([
    ["an empty string", ""],
    ["no signature", "abc"],
    ["too many parts", "a.b.c"],
    ["undecodable parts", "%%%.%%%"],
    ["a signature that does not match", "e30.AAAA"],
  ])("refuses %s without throwing", async (_name, token) => {
    expect(await readSignedState(SECRET, token)).toBeNull();
  });
});
