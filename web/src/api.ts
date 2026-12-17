/**
 * The calls the site makes, POST /api/ask, GET /api/status and GET /api/games/{id}/replay. They never throw: every way a
 * call can end (an answer, an error of the API, a server that is asleep or unreachable, a timeout)
 * comes back as a value the page can show. Nothing the server sends is trusted as HTML.
 */

export interface AnswerData {
  columns: string[];
  rows: unknown[][];
}

/** One line of a list answer: a name and its number, already formatted ("46,7%"). */
export interface AnswerItem {
  label: string;
  value: string;
}

/**
 * The chart the API chose (roadmap 16.1): a type and column names of `data`, never values. The
 * browser draws the rows; a chart that names a column the rows don't have is dropped.
 */
export interface AnswerChart {
  type: "bar" | "line" | "pie" | "scatter";
  x: string;
  y: string[];
  series: string | null;
}

/** Body of a successful POST /api/ask: a short text, or a sentence and a list of items. */
export interface AskResponse {
  answer: string;
  items: AnswerItem[];
  assumptions: string[];
  data: AnswerData | null;
  /** What a limit cut from the result, in Portuguese. */
  notes: string[];
  /** Null when the answer has no chart (or an older API sent none). */
  chart: AnswerChart | null;
  /** Which game each row is about, when the rows name games (the replay opens from them). */
  games: AnswerGames | null;
}

/** A game an answer row is about: its name from the data and, for a play, its second. */
export interface GameRef {
  id: string;
  label: string;
  t: number | null;
  vod: boolean;
}

/** `column` holds the game ids (not shown); `rows` has one entry per row of `data`. */
export interface AnswerGames {
  column: string;
  rows: GameRef[];
}

export type ErrorKind =
  /** The API answered with its {error, message} format. */
  | "api"
  /** No usable answer: network down, server asleep, a proxy page instead of JSON. */
  | "network"
  /** The site gave up waiting. */
  | "timeout";

export interface AskError {
  kind: ErrorKind;
  /** The API's code (RATE_LIMITED, BUSY...) or one of ours (NETWORK, TIMEOUT, BAD_RESPONSE). */
  code: string;
  /** Portuguese, for the user. */
  message: string;
  status?: number;
  /** How long the API asked to wait before trying again. */
  retryAfterSeconds?: number;
}

export type AskOutcome = { ok: true; response: AskResponse } | { ok: false; error: AskError };

/** What GET /api/status says, plus "offline" when it could not be read at all. */
export type ServerStatus = "ready" | "starting" | "unavailable" | "offline";

export interface CallOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** The API's own limit is 60 s per question; a bit more covers the network and a cold start. */
export const ASK_TIMEOUT_MS = 75_000;
/** A sleeping Render instance holds the first request while it boots (~40 s). */
export const STATUS_TIMEOUT_MS = 60_000;
/** Never wait longer than a day, whatever a header says. */
const MAX_RETRY_AFTER_SECONDS = 86_400;

const FALLBACK_MESSAGES: Record<string, string> = {
  NETWORK: "Não deu para falar com o servidor.",
  TIMEOUT: "O servidor demorou demais. Tente de novo.",
  BAD_RESPONSE: "O servidor respondeu algo inesperado.",
  INTERNAL: "Erro interno. Tente de novo em instantes.",
};

export function fallbackMessage(code: string): string {
  return FALLBACK_MESSAGES[code] ?? FALLBACK_MESSAGES.INTERNAL!;
}

/** Retry-After as seconds: an integer, or an HTTP date relative to now. */
export function parseRetryAfter(
  value: string | null,
  now: number = Date.now(),
): number | undefined {
  if (value == null || value.trim() === "") {
    return undefined;
  }
  const text = value.trim();
  let seconds: number;
  if (/^\d+$/.test(text)) {
    seconds = Number(text);
  } else {
    const date = Date.parse(text);
    if (Number.isNaN(date)) {
      return undefined;
    }
    seconds = Math.ceil((date - now) / 1000);
  }
  return Math.min(Math.max(seconds, 1), MAX_RETRY_AFTER_SECONDS);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isData(value: unknown): value is AnswerData {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const data = value as Record<string, unknown>;
  return (
    isStringArray(data.columns) &&
    Array.isArray(data.rows) &&
    data.rows.every((row) => Array.isArray(row))
  );
}

function isItem(value: unknown): value is AnswerItem {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  return typeof item.label === "string" && typeof item.value === "string";
}

const CHART_TYPES = new Set(["bar", "line", "pie", "scatter"]);

/** The chart only if every name it gives is a column of the rows (checked again here). */
function parseChart(value: unknown, data: AnswerData | null): AnswerChart | null {
  if (typeof value !== "object" || value === null || data === null) return null;
  const c = value as Record<string, unknown>;
  const columns = new Set(data.columns);
  const series = c.series === null || c.series === undefined ? null : c.series;
  if (
    typeof c.type !== "string" ||
    !CHART_TYPES.has(c.type) ||
    typeof c.x !== "string" ||
    !columns.has(c.x) ||
    !isStringArray(c.y) ||
    c.y.length === 0 ||
    !c.y.every((name) => columns.has(name)) ||
    (series !== null && (typeof series !== "string" || !columns.has(series)))
  ) {
    return null;
  }
  return { type: c.type as AnswerChart["type"], x: c.x, y: c.y, series };
}

/** The body of a 200, checked field by field: anything else is a bad response. */
/** A games.id: letters, digits and underscores (it goes into a URL path). */
export const GAME_ID = /^[A-Za-z0-9_]{1,64}$/;

function parseGames(value: unknown, data: AnswerData | null): AnswerGames | null {
  if (typeof value !== "object" || value === null || data === null) return null;
  const g = value as Record<string, unknown>;
  if (typeof g.column !== "string" || !data.columns.includes(g.column) || !Array.isArray(g.rows)) {
    return null;
  }
  if (g.rows.length !== data.rows.length) return null;
  const rows: GameRef[] = [];
  for (const row of g.rows as unknown[]) {
    if (typeof row !== "object" || row === null) return null;
    const r = row as Record<string, unknown>;
    const t = r.t === null || r.t === undefined ? null : r.t;
    if (
      typeof r.id !== "string" ||
      !GAME_ID.test(r.id) ||
      typeof r.label !== "string" ||
      r.label.length > 200 ||
      (t !== null && (typeof t !== "number" || !Number.isInteger(t) || t < 0))
    ) {
      return null;
    }
    rows.push({ id: r.id, label: r.label, t: t as number | null, vod: r.vod === true });
  }
  return { column: g.column, rows };
}

export function parseAskResponse(body: unknown): AskResponse | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const b = body as Record<string, unknown>;
  if (typeof b.answer !== "string") {
    return null;
  }
  if (b.data !== null && b.data !== undefined && !isData(b.data)) {
    return null;
  }
  const data = isData(b.data) ? b.data : null;
  return {
    answer: b.answer,
    items: Array.isArray(b.items) ? b.items.filter(isItem) : [],
    assumptions: isStringArray(b.assumptions) ? b.assumptions : [],
    data,
    notes: isStringArray(b.notes) ? b.notes : [],
    chart: parseChart(b.chart, data),
    games: parseGames(b.games, data),
  };
}

async function readJson(response: Response): Promise<unknown> {
  const type = response.headers.get("Content-Type") ?? "";
  if (!type.includes("json")) {
    return undefined;
  }
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function withTimeout(
  timeoutMs: number,
  outer?: AbortSignal,
): { signal: AbortSignal; timedOut: () => boolean; clear: () => void } {
  const controller = new AbortController();
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  outer?.addEventListener("abort", onAbort, { once: true });
  return {
    signal: controller.signal,
    timedOut: () => expired,
    clear: () => {
      clearTimeout(timer);
      outer?.removeEventListener("abort", onAbort);
    },
  };
}

function failure(error: AskError): AskOutcome {
  return { ok: false, error };
}

/** An answer that is not the API's own: Render's proxy while the app boots, or a 5xx page. */
function notTheApi(status: number, retryAfter: number | undefined): AskError {
  const error: AskError = {
    kind: "network",
    code: "NETWORK",
    message: fallbackMessage("NETWORK"),
    status,
  };
  if (retryAfter !== undefined) {
    error.retryAfterSeconds = retryAfter;
  }
  return error;
}

export async function ask(question: string, options: CallOptions): Promise<AskOutcome> {
  const doFetch = options.fetch ?? fetch;
  const timer = withTimeout(options.timeoutMs ?? ASK_TIMEOUT_MS, options.signal);
  let response: Response;
  try {
    response = await doFetch(`${options.baseUrl}/api/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
      signal: timer.signal,
      credentials: "omit",
    });
  } catch {
    timer.clear();
    if (timer.timedOut()) {
      return failure({ kind: "timeout", code: "TIMEOUT", message: fallbackMessage("TIMEOUT") });
    }
    return failure({ kind: "network", code: "NETWORK", message: fallbackMessage("NETWORK") });
  }
  let body: unknown;
  try {
    body = await readJson(response);
  } finally {
    timer.clear();
  }
  const retryAfter = parseRetryAfter(response.headers.get("Retry-After"));

  if (response.ok) {
    const parsed = parseAskResponse(body);
    if (parsed === null) {
      return failure({
        kind: "network",
        code: "BAD_RESPONSE",
        message: fallbackMessage("BAD_RESPONSE"),
        status: response.status,
      });
    }
    return { ok: true, response: parsed };
  }

  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof b.error !== "string") {
    return failure(notTheApi(response.status, retryAfter));
  }
  const error: AskError = {
    kind: "api",
    code: b.error,
    message:
      typeof b.message === "string" && b.message !== "" ? b.message : fallbackMessage(b.error),
    status: response.status,
  };
  if (retryAfter !== undefined) {
    error.retryAfterSeconds = retryAfter;
  }
  return failure(error);
}

export type ReplayOutcome = { ok: true; body: unknown } | { ok: false; error: AskError };

/** The replay document of one game (checked by the replay module before anything draws it). */
export async function fetchReplay(id: string, options: CallOptions): Promise<ReplayOutcome> {
  if (!GAME_ID.test(id)) {
    return {
      ok: false,
      error: { kind: "api", code: "NOT_FOUND", message: "Jogo não encontrado." },
    };
  }
  const doFetch = options.fetch ?? fetch;
  const timer = withTimeout(options.timeoutMs ?? STATUS_TIMEOUT_MS, options.signal);
  let response: Response;
  let body: unknown;
  try {
    response = await doFetch(`${options.baseUrl}/api/games/${id}/replay`, {
      signal: timer.signal,
      credentials: "omit",
    });
    body = await readJson(response);
  } catch {
    const code = timer.timedOut() ? "TIMEOUT" : "NETWORK";
    return {
      ok: false,
      error: {
        kind: timer.timedOut() ? "timeout" : "network",
        code,
        message: fallbackMessage(code),
      },
    };
  } finally {
    timer.clear();
  }
  if (response.ok && body !== undefined) return { ok: true, body };
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const retryAfter = parseRetryAfter(response.headers.get("Retry-After"));
  if (typeof b.error !== "string")
    return { ok: false, error: notTheApi(response.status, retryAfter) };
  const error: AskError = {
    kind: "api",
    code: b.error,
    message:
      typeof b.message === "string" && b.message !== "" ? b.message : fallbackMessage(b.error),
    status: response.status,
  };
  if (retryAfter !== undefined) error.retryAfterSeconds = retryAfter;
  return { ok: false, error };
}

export async function fetchStatus(options: CallOptions): Promise<ServerStatus> {
  const doFetch = options.fetch ?? fetch;
  const timer = withTimeout(options.timeoutMs ?? STATUS_TIMEOUT_MS, options.signal);
  try {
    const response = await doFetch(`${options.baseUrl}/api/status`, {
      signal: timer.signal,
      credentials: "omit",
      cache: "no-store",
    });
    const body = await readJson(response);
    const status = (body as { status?: unknown } | undefined)?.status;
    if (response.ok && (status === "ready" || status === "starting" || status === "unavailable")) {
      return status;
    }
    // Render's proxy answers 502/503 pages while a sleeping instance boots.
    return response.status >= 500 ? "starting" : "offline";
  } catch {
    return "offline";
  } finally {
    timer.clear();
  }
}
