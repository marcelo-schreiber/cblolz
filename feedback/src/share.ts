/**
 * Answers people share, alone or as a conversation. The API signs each answer (ShareTokens.java), and
 * only what carries that signature is stored: a link shows something the API did answer, right or
 * wrong, never a text made up by whoever sends it. Only who asked has an answer's token, so it is
 * also what proves whose it is.
 */
import * as v from "valibot";

/** The API's largest answer (256 KB of rows) as a token, or a conversation of ordinary ones. */
export const MAX_SHARE_BYTES = 524_288;
/** What the tokens may unpack to in all: bounds the memory, and D1 takes 2 MB a row. */
const MAX_JSON_BYTES = 1_000_000;
const MAX_TURNS = 10;

/** Who opens it: nobody (it is removed), who has the link, or everyone once it is approved. */
const Visibility = v.picklist(["none", "link", "public"]);
const Share = v.union([
  v.object({
    /** The conversation, oldest first: the link is the last answer's. */
    tokens: v.pipe(v.array(v.string()), v.minLength(1), v.maxLength(MAX_TURNS)),
    visibility: Visibility,
  }),
  // One answer, as pages opened before there were conversations send it.
  v.pipe(
    v.object({ token: v.string() }),
    v.transform(({ token }) => ({ tokens: [token], visibility: "link" as const })),
  ),
]);
export type Share = v.InferOutput<typeof Share>;

export function parseShare(body: unknown): Share | null {
  const result = v.safeParse(Share, body);
  return result.success ? result.output : null;
}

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

/** The text and its size, or null past `max` bytes. */
async function gunzip(
  bytes: Uint8Array<ArrayBuffer>,
  max: number,
): Promise<{ text: string; size: number } | null> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const decoder = new TextDecoder();
  let json = "";
  let size = 0;
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > max) return null;
    json += decoder.decode(chunk, { stream: true });
  }
  return { text: json + decoder.decode(), size };
}

/** What each token holds ({question, at, language, response}, as JSON) and its id. */
export async function readTokens(
  tokens: string[],
  secret: string,
): Promise<{ id: string; json: string }[] | "unsigned" | "too large"> {
  const read = [];
  let room = MAX_JSON_BYTES;
  for (const token of tokens) {
    const answer = await readToken(token, secret, room);
    if (typeof answer === "string") return answer;
    room -= answer.size;
    read.push(answer);
  }
  return read;
}

async function readToken(
  token: string,
  secret: string,
  room: number,
): Promise<{ id: string; json: string; size: number } | "unsigned" | "too large"> {
  if (!secret) throw new Error("SHARE_KEY is not set");
  const parts = TOKEN.exec(token);
  if (!parts) return "unsigned";
  const [, body, signature] = parts as unknown as [string, string, string];
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", text.encode(secret), algorithm, false, [
    "verify",
  ]);
  if (!(await crypto.subtle.verify("HMAC", key, decode(signature), text.encode(body)))) {
    return "unsigned";
  }
  const json = await gunzip(decode(body), room);
  if (json === null) return "too large";
  // The same answer always gets the same link.
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", text.encode(body)));
  return { id: encode(hash.slice(0, 12)), json: json.text, size: json.size };
}
