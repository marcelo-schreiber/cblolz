/**
 * The calls the site makes. They never throw: every way a call can end (an answer, an error of the
 * API, a server that is asleep or unreachable, a timeout) comes back as a value the page can show.
 */
import * as v from "valibot";
import { GameId, parseAskResponse, type AskResponse } from "./answer";
import { Saved, type SavedAnswer } from "./history";
import { locale, lookup, t } from "./i18n";
import { ShareId } from "./links";
import { parseReplay, type Replay } from "./replay/parse";
import { toSend, Turn } from "./thread";

export interface AskError {
  /** "api": it answered {error, message}. "network": no usable answer. "timeout": we gave up. */
  kind: "api" | "network" | "timeout";
  /** The API's code (RATE_LIMITED, BUSY...) or one of ours (NETWORK, TIMEOUT, BAD_RESPONSE). */
  code: string;
  /** For the user, in the page's language. */
  message: string;
  status?: number;
  /** How long the API asked to wait before trying again. */
  retryAfterSeconds?: number;
}

type Failure = { ok: false; error: AskError };
/** `question`: the full one a follow-up was read as, or the one asked. */
export type AskOutcome = { ok: true; question: string; response: AskResponse } | Failure;
export type SharedOutcome = { ok: true; shared: SavedAnswer } | Failure;
export type ReplayOutcome = { ok: true; replay: Replay } | Failure;

/** What GET /api/status says, plus "offline" when it could not be read at all. */
export type ServerStatus = "ready" | "starting" | "unavailable" | "offline";

export interface CallOptions {
  baseUrl: string;
  fetch?: typeof fetch;
}

/** The API's own limit is 60 s per question; a bit more covers the network and a cold start. */
const ASK_TIMEOUT_MS = 75_000;
/** A sleeping Render instance holds the first request while it boots (~40 s). */
const TIMEOUT_MS = 60_000;
/** The feedback Worker never sleeps. */
const WORKER_TIMEOUT_MS = 15_000;
/** Never wait longer than a day, whatever a header says. */
const MAX_RETRY_AFTER_SECONDS = 86_400;

const ApiError = v.object({ error: v.string(), message: v.fallback(v.string(), "") });
/** What the API read a follow-up as: null in the answer to any other question. */
const ReadAs = v.object({ question: Turn.entries.question });
const Status = v.object({ status: v.picklist(["ready", "starting", "unavailable"]) });

function failure(kind: AskError["kind"], code: string, more: Partial<AskError> = {}): Failure {
  // The API words its errors in Portuguese only: elsewhere its code picks the words.
  const theirs = locale.value === "pt-BR" ? more.message : "";
  const message = theirs || lookup("error", code) || t("error.other");
  return { ok: false, error: { ...more, kind, code, message } };
}

/** Retry-After as seconds: an integer, or an HTTP date. */
function retryAfter(response: Response): Pick<AskError, "retryAfterSeconds"> {
  const value = response.headers.get("Retry-After")?.trim();
  if (!value) return {};
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  if (Number.isNaN(seconds)) return {};
  return { retryAfterSeconds: Math.min(Math.max(seconds, 1), MAX_RETRY_AFTER_SECONDS) };
}

/** The response and its JSON (undefined for anything else, like a proxy's page). */
async function send(path: string, options: CallOptions, init: RequestInit = {}, ms = TIMEOUT_MS) {
  const response = await (options.fetch ?? fetch)(options.baseUrl + path, {
    ...init,
    signal: AbortSignal.timeout(ms),
    credentials: "omit",
  });
  const isJson = response.headers.get("Content-Type")?.includes("json");
  const body: unknown = isJson ? await response.json().catch(() => undefined) : undefined;
  return { response, body };
}

/** The body of a 200, or what went wrong in words for the page. */
async function call(
  ...args: Parameters<typeof send>
): Promise<{ ok: true; body: unknown } | Failure> {
  try {
    const { response, body } = await send(...args);
    if (response.ok && body !== undefined) return { ok: true, body };
    const more = { status: response.status, ...retryAfter(response) };
    const error = v.safeParse(ApiError, body);
    // Not the API's own answer: Render's proxy while the app boots, or a 5xx page.
    if (!error.success) return failure("network", "NETWORK", more);
    return failure("api", error.output.error, { ...more, message: error.output.message });
  } catch (error) {
    const late = error instanceof DOMException && error.name === "TimeoutError";
    return late ? failure("timeout", "TIMEOUT") : failure("network", "NETWORK");
  }
}

/** `previous`: the conversation a follow-up belongs to, oldest first. */
export async function ask(
  question: string,
  options: CallOptions,
  previous: Turn[] = [],
): Promise<AskOutcome> {
  const sent = toSend(previous);
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      language: locale.value,
      ...(sent.length > 0 && { previous: sent }),
    }),
  };
  const outcome = await call("/api/ask", options, init, ASK_TIMEOUT_MS);
  if (!outcome.ok) return outcome;
  const response = parseAskResponse(outcome.body);
  if (!response) return failure("network", "BAD_RESPONSE", { status: 200 });
  const readAs = v.safeParse(ReadAs, outcome.body);
  return { ok: true, question: readAs.success ? readAs.output.question : question, response };
}

/** One game to replay. */
export async function fetchReplay(id: string, options: CallOptions): Promise<ReplayOutcome> {
  if (!v.is(GameId, id)) return failure("api", "NOT_FOUND");
  const outcome = await call(`/api/games/${id}/replay`, options);
  if (!outcome.ok) return outcome;
  const replay = parseReplay(outcome.body);
  return replay ? { ok: true, replay } : failure("network", "BAD_RESPONSE", { status: 200 });
}

/** Stores an answer to share (in the feedback Worker) and gives its id, or null. */
export async function shareAnswer(token: string, options: CallOptions): Promise<string | null> {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  };
  const outcome = await call("/share", options, init, WORKER_TIMEOUT_MS);
  const body = v.safeParse(v.object({ id: ShareId }), outcome.ok ? outcome.body : null);
  return body.success ? body.output.id : null;
}

/** An answer someone shared, from the feedback Worker. */
export async function fetchShared(id: string, options: CallOptions): Promise<SharedOutcome> {
  const outcome = await call(`/share/${id}`, options, {}, WORKER_TIMEOUT_MS);
  if (!outcome.ok) return outcome;
  const shared = v.safeParse(Saved, outcome.body);
  if (!shared.success) return failure("network", "BAD_RESPONSE", { status: 200 });
  return { ok: true, shared: shared.output };
}

export async function fetchStatus(options: CallOptions): Promise<ServerStatus> {
  try {
    const { response, body } = await send("/api/status", options, { cache: "no-store" });
    if (response.ok && v.is(Status, body)) return body.status;
    // Too many checks from this address, maybe not ours: it is awake, and questions have their own
    // limit.
    if (response.status === 429) return "ready";
    // Render's proxy answers 502/503 pages while a sleeping instance boots.
    return response.status >= 500 ? "starting" : "offline";
  } catch {
    return "offline";
  }
}
