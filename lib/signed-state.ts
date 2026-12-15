/**
 * Server-signed ephemeral state (spec 07 §5, §8): a JSON payload and its
 * HMAC-SHA256 signature, `<payload>.<signature>`, both base64url, via Web
 * Crypto. The signature protects integrity only, not secrecy — nothing unsafe
 * for the learner to read may go in the payload.
 *
 * This is only the mechanism. What a payload means — its shape, whose it is,
 * when it expires — is the caller's to check after {@link readSignedState}
 * hands it back, because a valid signature proves the server wrote the payload,
 * not that this request may use it. The caller also owns the secret, so two
 * features can sign with different keys, or share one deliberately.
 */

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const keysBySecret = new Map<string, Promise<CryptoKey>>();

function getSigningKey(secret: string): Promise<CryptoKey> {
  let key = keysBySecret.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
    keysBySecret.set(secret, key);
  }
  return key;
}

/** Signs a JSON-serializable payload with `secret`. */
export async function signState(
  secret: string,
  payload: unknown,
): Promise<string> {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const key = await getSigningKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, payloadBytes);
  return `${base64UrlEncode(payloadBytes)}.${base64UrlEncode(new Uint8Array(signature))}`;
}

/**
 * The payload a token carries, or `null` for anything that is not a token this
 * `secret` signed: the wrong shape, undecodable parts, a bad signature, or a
 * payload that is not JSON. Never throws on hostile input, and never reveals
 * which of those it was.
 */
export async function readSignedState(
  secret: string,
  token: string,
): Promise<unknown | null> {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadPart, signaturePart] = parts;

  let payloadBytes: Uint8Array<ArrayBuffer>;
  let signatureBytes: Uint8Array<ArrayBuffer>;
  try {
    payloadBytes = base64UrlDecode(payloadPart);
    signatureBytes = base64UrlDecode(signaturePart);
  } catch {
    return null;
  }

  const key = await getSigningKey(secret);
  const isValid = await crypto.subtle.verify(
    "HMAC",
    key,
    signatureBytes,
    payloadBytes,
  );
  if (!isValid) return null;

  try {
    return JSON.parse(new TextDecoder().decode(payloadBytes)) as unknown;
  } catch {
    return null;
  }
}
