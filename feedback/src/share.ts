/**
 * Answers people share. The API signs each answer (ShareTokens.java), and only what carries that
 * signature is stored: a link shows something the API did answer, right or wrong, never a text made
 * up by whoever sends it.
 */

/** The API's largest answer (256 KB of rows) as a token. */
export const MAX_SHARE_BYTES = 524_288;
/** What a token may unpack to. The signature already vouches for it: this only bounds the memory. */
const MAX_JSON_BYTES = 1_000_000;

const TOKEN = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/;
/** 12 bytes in base64url: too many to guess someone's link. */
export const SHARE_ID = /^[A-Za-z0-9_-]{16}$/;

const text = new TextEncoder();

function decode(base64url: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64url.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const decoder = new TextDecoder();
  let json = "";
  let size = 0;
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > MAX_JSON_BYTES) throw new Error("Too large");
    json += decoder.decode(chunk, { stream: true });
  }
  return json + decoder.decode();
}

/** The JSON a token holds ({question, response}) and its id, or null if the API did not sign it. */
export async function readToken(
  token: unknown,
  secret: string,
): Promise<{ id: string; json: string } | null> {
  if (!secret) throw new Error("SHARE_KEY is not set");
  const parts = typeof token === "string" ? TOKEN.exec(token) : null;
  if (!parts) return null;
  const [, body, signature] = parts as unknown as [string, string, string];
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", text.encode(secret), algorithm, false, [
    "verify",
  ]);
  if (!(await crypto.subtle.verify("HMAC", key, decode(signature), text.encode(body)))) return null;
  // The same answer always gets the same link.
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", text.encode(body)));
  return { id: encode(hash.slice(0, 12)), json: await gunzip(decode(body)) };
}
