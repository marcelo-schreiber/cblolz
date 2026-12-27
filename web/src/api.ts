/**
 * The calls the site makes. They never throw: every way a call can end (an answer, an error of the
 * API, a server that is asleep or unreachable, a timeout) comes back as a value the page can show.
 */
import * as v from "valibot";
import { GameId, parseAskResponse, type AskResponse } from "./answer";
import { parseReplay, type Replay } from "./replay/parse";

export interface AskError {
  /** "api": it answered {error, message}. "network": no usable answer. "timeout": we gave up. */
  kind: "api" | "network" | "timeout";
  /** The API's code (RATE_LIMITED, BUSY...) or one of ours (NETWORK, TIMEOUT, BAD_RESPONSE). */
  code: string;
  /** Portuguese, for the user. */
  message: string;
  status?: number;
  /** How long the API asked to wait before trying again. */
  retryAfterSeconds?: number;
}

type Failure = { ok: false; error: AskError };
export type AskOutcome = { ok: true; response: AskResponse } | Failure;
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
/** Never wait longer than a day, whatever a header says. */
const MAX_RETRY_AFTER_SECONDS = 86_400;

const MESSAGES: Record<string, string> = {
  NETWORK: "Não deu para falar com o servidor.",
  TIMEOUT: "O servidor demorou demais. Tente de novo.",
  BAD_RESPONSE: "O servidor respondeu algo inesperado.",
};

const ApiError = v.object({ error: v.string(), message: v.fallback(v.string(), "") });
const Status = v.object({ status: v.picklist(["ready", "starting", "unavailable"]) });

function failure(kind: AskError["kind"], code: string, more: Partial<AskError> = {}): Failure {
  const message = more.message || MESSAGES[code] || "Erro interno. Tente de novo em instantes.";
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

export async function ask(question: string, options: CallOptions): Promise<AskOutcome> {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  };
  const outcome = await call("/api/ask", options, init, ASK_TIMEOUT_MS);
  if (!outcome.ok) return outcome;
  const response = parseAskResponse(outcome.body);
  return response ? { ok: true, response } : failure("network", "BAD_RESPONSE", { status: 200 });
}

/** One game to replay. */
export async function fetchReplay(id: string, options: CallOptions): Promise<ReplayOutcome> {
  if (!v.is(GameId, id)) return failure("api", "NOT_FOUND", { message: "Jogo não encontrado." });
  const outcome = await call(`/api/games/${id}/replay`, options);
  if (!outcome.ok) return outcome;
  const replay = parseReplay(outcome.body);
  return replay ? { ok: true, replay } : failure("network", "BAD_RESPONSE", { status: 200 });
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
