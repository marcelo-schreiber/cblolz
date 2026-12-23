/**
 * cblolz feedback: POST /feedback stores a visitor's "right/wrong" on an answer in D1, as a
 * candidate for the eval dataset. It runs on Cloudflare, apart from the API, so Render does no work
 * for it. On a schedule, it also keeps the API awake. Errors use the API's {error, message} shape
 * (messages in Portuguese: the site may show them).
 */
import { MAX_BODY_BYTES, parseFeedback, type Feedback } from "./payload";

/** The parts of Cloudflare's D1 binding this Worker uses. */
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
}
export interface D1 {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<{ meta: { changes: number } }[]>;
}
/** Cloudflare's rate limiting binding. */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  DB: D1;
  LIMITER: RateLimit;
  ALLOWED_ORIGINS: string;
  DAILY_LIMIT: string;
}

const PATH = "/feedback";

const STATUS_URL = "https://cblolz.onrender.com/api/status";

const COUNT_DAY = `INSERT INTO feedback_days (day, received) VALUES (?1, 1)
  ON CONFLICT (day) DO UPDATE SET received = received + 1`;

// Inserts only while the day is under the cap; both statements run in one transaction.
const INSERT = `INSERT INTO feedback
  (id, created_at, verdict, comment, question, answer, items, assumptions, notes, data)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
  WHERE (SELECT received FROM feedback_days WHERE day = ?11) <= ?12`;

function allowedOrigins(env: Env): Set<string> {
  return new Set(
    env.ALLOWED_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ""),
  );
}

function corsHeaders(origin: string | null): Record<string, string> {
  return origin === null ? {} : { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

function error(
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify({ error: code, message }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

/**
 * The rate limit's key: an IPv4 address, or an IPv6 /64 (one subscriber holds a whole /64), as the
 * API does. IPv4-mapped IPv6 counts as IPv4.
 */
export function clientKey(ip: string | null): string {
  if (ip === null || ip === "") return "unknown";
  const lower = ip.trim().toLowerCase();
  if (!lower.includes(":")) return lower;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(lower);
  if (mapped) return mapped[1]!;
  const halves = lower.split("::");
  if (halves.length > 2) return lower;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  const groups =
    halves.length === 2
      ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right]
      : left;
  const prefix = groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, ""));
  return `${prefix.join(":")}::/64`;
}

/** Seconds until the next UTC midnight, when the daily cap resets. */
export function secondsUntilUtcMidnight(now: Date): number {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((midnight - now.getTime()) / 1000));
}

/** The body as text, or null past the limit (whatever Content-Length says). */
async function readBody(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > maxBytes) return null;
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

async function store(env: Env, feedback: Feedback, now: Date): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const limit = Number.parseInt(env.DAILY_LIMIT, 10);
  const results = await env.DB.batch([
    env.DB.prepare(COUNT_DAY).bind(day),
    env.DB.prepare(INSERT).bind(
      crypto.randomUUID(),
      now.toISOString(),
      feedback.verdict,
      feedback.comment,
      feedback.question,
      feedback.answer,
      JSON.stringify(feedback.items),
      JSON.stringify(feedback.assumptions),
      JSON.stringify(feedback.notes),
      feedback.data === null ? null : JSON.stringify(feedback.data),
      day,
      Number.isFinite(limit) ? limit : 0,
    ),
  ]);
  return (results[1]?.meta.changes ?? 0) > 0;
}

export async function handle(request: Request, env: Env, now: Date): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== PATH) {
    return error(404, "NOT_FOUND", "Endereço inexistente.");
  }

  const origin = request.headers.get("Origin");
  if (origin !== null && !allowedOrigins(env).has(origin)) {
    return error(403, "ORIGIN_NOT_ALLOWED", "Origem não permitida.");
  }
  const cors = corsHeaders(origin);

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "3600",
      },
    });
  }
  if (request.method !== "POST") {
    return error(405, "METHOD_NOT_ALLOWED", "Método não permitido.", { ...cors, Allow: "POST" });
  }

  const { success } = await env.LIMITER.limit({
    key: clientKey(request.headers.get("CF-Connecting-IP")),
  });
  if (!success) {
    return error(429, "RATE_LIMITED", "Muitas avaliações seguidas.", {
      ...cors,
      "Retry-After": "60",
    });
  }

  if (!(request.headers.get("Content-Type") ?? "").toLowerCase().startsWith("application/json")) {
    return error(415, "INVALID_REQUEST", "Envie JSON.", cors);
  }
  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === null) {
    return error(413, "PAYLOAD_TOO_LARGE", "Avaliação grande demais.", cors);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return error(400, "INVALID_REQUEST", "JSON inválido.", cors);
  }
  const feedback = parseFeedback(parsed);
  if (feedback === null) {
    return error(400, "INVALID_REQUEST", "Avaliação inválida.", cors);
  }

  let stored: boolean;
  try {
    stored = await store(env, feedback, now);
  } catch (cause) {
    // Never the payload: only what failed.
    console.error("FEEDBACK_STORE_FAILED", cause instanceof Error ? cause.name : typeof cause);
    return error(503, "UNAVAILABLE", "Não deu para guardar agora.", {
      ...cors,
      "Retry-After": "60",
    });
  }
  if (!stored) {
    return error(429, "DAILY_LIMIT", "Limite diário de avaliações atingido.", {
      ...cors,
      "Retry-After": String(secondsUntilUtcMidnight(now)),
    });
  }
  return new Response(null, { status: 204, headers: { ...cors, "Cache-Control": "no-store" } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handle(request, env, new Date());
    } catch (cause) {
      console.error("FEEDBACK_FAILED", cause instanceof Error ? cause.name : typeof cause);
      return error(500, "INTERNAL", "Erro interno.");
    }
  },

  /** Render's free plan sleeps after 15 minutes without requests: this one keeps the API awake. */
  async scheduled(): Promise<void> {
    const response = await fetch(STATUS_URL, { signal: AbortSignal.timeout(120_000) });
    // Never read: while the server wakes up, the body is Render's large waiting page.
    await response.body?.cancel();
    console.log("KEEP_AWAKE", response.status);
  },
};
