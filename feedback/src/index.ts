/**
 * cblolz feedback: POST /feedback stores a visitor's "right/wrong" on an answer in D1, as a
 * candidate for the eval dataset. POST /share stores a conversation to share, changes who sees it or
 * removes it, and GET /share/{id} gives it to who opens the link. It runs on Cloudflare, apart from the API, so Render does no work
 * for it. On a schedule, it also keeps the API awake. Errors use the API's {error, message} shape
 * (messages in Portuguese: the site may show them).
 */
import { MAX_BODY_BYTES, parseFeedback, type Feedback } from "./payload";
import { MAX_SHARE_BYTES, parseShare, readTokens, SHARE_ID } from "./share";

/** The parts of Cloudflare's D1 binding this Worker uses. */
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first(): Promise<Record<string, unknown> | null>;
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
  /** For opening shared answers, which people do far more than sending something. */
  READ_LIMITER: RateLimit;
  ALLOWED_ORIGINS: string;
  DAILY_LIMIT: string;
  CLIENT_DAILY_LIMIT: string;
  /** A secret (`wrangler secret put CLIENT_KEY`): without it, an address could be guessed. */
  CLIENT_KEY: string;
  SHARE_DAILY_LIMIT: string;
  /** A secret: the API's SHARE_KEY. Without it, no answer can be shared. */
  SHARE_KEY: string;
}

type Headers = Record<string, string>;

const FEEDBACK = "/feedback";
const SHARE = "/share";

const STATUS_URL = "https://cblolz.onrender.com/api/status";

// Inserts only while the day and the client are under their caps. The counters come after it and
// only count a row that went in: a refused request writes nothing. All of them run in one
// transaction.
const INSERT = `INSERT INTO feedback
  (id, created_at, verdict, comment, question, answer, items, assumptions, notes, data)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
  WHERE coalesce((SELECT received FROM feedback_days WHERE day = ?11), 0) < ?12
    AND coalesce((SELECT received FROM feedback_clients WHERE day = ?11 AND client = ?13), 0) < ?14`;

const COUNT_DAY = `INSERT INTO feedback_days (day, received)
  SELECT ?1, 1 WHERE EXISTS (SELECT 1 FROM feedback WHERE id = ?2)
  ON CONFLICT (day) DO UPDATE SET received = received + 1`;

const COUNT_CLIENT = `INSERT INTO feedback_clients (day, client, received)
  SELECT ?1, ?3, 1 WHERE EXISTS (SELECT 1 FROM feedback WHERE id = ?2)
  ON CONFLICT (day, client) DO UPDATE SET received = received + 1`;

const FORGET_CLIENTS = `DELETE FROM feedback_clients WHERE day < ?1`;

// What is shared already only changes who sees it: what was approved is what stays listed. A client
// needs no cap of its own: each row takes a new answer signed by the API, which limits how many a
// client gets.
const STORE_SHARE = `INSERT INTO shares (id, created_at, shared, earlier, visibility)
  SELECT ?1, ?2, ?3, ?4, ?5
  WHERE EXISTS (SELECT 1 FROM shares WHERE id = ?1)
    OR (SELECT count(*) FROM shares WHERE created_at >= ?6) < ?7
  ON CONFLICT (id) DO UPDATE SET visibility = excluded.visibility
  RETURNING visibility, review`;

const DELETE_SHARE = "DELETE FROM shares WHERE id = ?1";

const READ_SHARE = "SELECT shared, earlier FROM shares WHERE id = ?1";

function allowedOrigins(env: Env): Set<string> {
  return new Set(
    env.ALLOWED_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ""),
  );
}

function corsHeaders(origin: string | null): Headers {
  return origin === null ? {} : { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

function error(status: number, code: string, message: string, headers: Headers = {}): Response {
  return new Response(JSON.stringify({ error: code, message }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

/**
 * The rate limit's key: an IPv4 address, or an IPv6 /64 (one subscriber holds a whole /64), as the
 * API does. The cap per day takes a /48, which one subscriber may also hold: 65,536 /64s.
 * IPv4-mapped IPv6 counts as IPv4.
 */
export function clientKey(ip: string | null, prefixBits: 64 | 48 = 64): string {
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
  const prefix = groups.slice(0, prefixBits / 16).map((group) => group.replace(/^0+(?=.)/, ""));
  return `${prefix.join(":")}::/${prefixBits}`;
}

/** Tells one client from another for a day, without storing who it is. */
async function clientHash(client: string, day: string, secret: string): Promise<string> {
  if (!secret) throw new Error("CLIENT_KEY is not set");
  const text = new TextEncoder();
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", text.encode(secret), algorithm, false, ["sign"]);
  const hash = await crypto.subtle.sign("HMAC", key, text.encode(`${day} ${client}`));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A limit from the configuration; 0 (nothing goes in) if it is not a number. */
function limitOf(value: string): number {
  const limit = Number.parseInt(value, 10);
  return Number.isFinite(limit) ? limit : 0;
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

async function store(env: Env, feedback: Feedback, client: string, now: Date): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const id = crypto.randomUUID();
  const hash = await clientHash(client, day, env.CLIENT_KEY);
  const results = await env.DB.batch([
    env.DB.prepare(INSERT).bind(
      id,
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
      limitOf(env.DAILY_LIMIT),
      hash,
      limitOf(env.CLIENT_DAILY_LIMIT),
    ),
    env.DB.prepare(COUNT_DAY).bind(day, id),
    env.DB.prepare(COUNT_CLIENT).bind(day, id, hash),
    env.DB.prepare(FORGET_CLIENTS).bind(day),
  ]);
  return (results[0]?.meta.changes ?? 0) > 0;
}

/** The JSON of a POST, or the error to answer with. */
async function readJson(
  request: Request,
  maxBytes: number,
  cors: Headers,
): Promise<{ json: unknown } | { refused: Response }> {
  if (!(request.headers.get("Content-Type") ?? "").toLowerCase().startsWith("application/json")) {
    return { refused: error(415, "INVALID_REQUEST", "Envie JSON.", cors) };
  }
  const body = await readBody(request, maxBytes);
  if (body === null) {
    return { refused: error(413, "PAYLOAD_TOO_LARGE", "Conteúdo grande demais.", cors) };
  }
  try {
    return { json: JSON.parse(body) };
  } catch {
    return { refused: error(400, "INVALID_REQUEST", "JSON inválido.", cors) };
  }
}

function dailyLimit(message: string, now: Date, cors: Headers): Response {
  const headers = { ...cors, "Retry-After": String(secondsUntilUtcMidnight(now)) };
  return error(429, "DAILY_LIMIT", message, headers);
}

/** Logs what failed, never the payload. */
function unavailable(code: string, cause: unknown, message: string, cors: Headers): Response {
  console.error(code, cause instanceof Error ? cause.name : typeof cause);
  return error(503, "UNAVAILABLE", message, { ...cors, "Retry-After": "60" });
}

async function postFeedback(
  request: Request,
  env: Env,
  ip: string | null,
  now: Date,
  cors: Headers,
): Promise<Response> {
  const body = await readJson(request, MAX_BODY_BYTES, cors);
  if ("refused" in body) return body.refused;
  const feedback = parseFeedback(body.json);
  if (feedback === null) return error(400, "INVALID_REQUEST", "Avaliação inválida.", cors);
  let stored: boolean;
  try {
    stored = await store(env, feedback, clientKey(ip, 48), now);
  } catch (cause) {
    if (!env.CLIENT_KEY) console.error("CLIENT_KEY is not set: wrangler secret put CLIENT_KEY");
    return unavailable("FEEDBACK_STORE_FAILED", cause, "Não deu para guardar agora.", cors);
  }
  if (!stored) return dailyLimit("Limite diário de avaliações atingido.", now, cors);
  return new Response(null, { status: 204, headers: { ...cors, "Cache-Control": "no-store" } });
}

/** Stores, changes or removes what is shared, and answers with its link's id and who sees it. */
async function postShare(request: Request, env: Env, now: Date, cors: Headers): Promise<Response> {
  const body = await readJson(request, MAX_SHARE_BYTES, cors);
  if ("refused" in body) return body.refused;
  const share = parseShare(body.json);
  if (share === null) return error(400, "INVALID_REQUEST", "Resposta inválida.", cors);
  const answered = (state: object) =>
    Response.json(state, { status: 201, headers: { ...cors, "Cache-Control": "no-store" } });
  try {
    const turns = await readTokens(share.tokens, env.SHARE_KEY);
    if (turns === "unsigned") return error(400, "INVALID_REQUEST", "Resposta inválida.", cors);
    if (turns === "too large") {
      return error(413, "PAYLOAD_TOO_LARGE", "Conversa grande demais para compartilhar.", cors);
    }
    const { id, json } = turns.at(-1)!;
    if (share.visibility === "none") {
      await env.DB.batch([env.DB.prepare(DELETE_SHARE).bind(id)]);
      return answered({ id, visibility: "none" });
    }
    const earlier = turns.slice(0, -1).map((turn) => turn.json);
    const stored = await env.DB.prepare(STORE_SHARE)
      .bind(
        id,
        now.toISOString(),
        json,
        earlier.length > 0 ? `[${earlier.join(",")}]` : null,
        share.visibility,
        now.toISOString().slice(0, 10),
        limitOf(env.SHARE_DAILY_LIMIT),
      )
      .first();
    if (stored === null) {
      return dailyLimit("Limite diário de respostas compartilhadas atingido.", now, cors);
    }
    return answered({ id, ...stored });
  } catch (cause) {
    if (!env.SHARE_KEY) console.error("SHARE_KEY is not set: wrangler secret put SHARE_KEY");
    return unavailable("SHARE_STORE_FAILED", cause, "Não deu para compartilhar agora.", cors);
  }
}

async function getShare(id: string, env: Env, cors: Headers): Promise<Response> {
  let row: Record<string, unknown> | null;
  try {
    row = SHARE_ID.test(id) ? await env.DB.prepare(READ_SHARE).bind(id).first() : null;
  } catch (cause) {
    return unavailable("SHARE_READ_FAILED", cause, "Não deu para abrir a resposta agora.", cors);
  }
  if (row === null) return error(404, "NOT_FOUND", "Esta resposta não existe.", cors);
  const shared = String(row.shared);
  const thread = row.earlier === null ? shared : `${shared.slice(0, -1)},"earlier":${row.earlier}}`;
  return new Response(thread, {
    headers: {
      ...cors,
      "Content-Type": "application/json",
      "X-Content-Type-Options": "nosniff",
      // It never changes, but its author may remove it.
      "Cache-Control": "private, max-age=60",
    },
  });
}

export async function handle(request: Request, env: Env, now: Date): Promise<Response> {
  const { pathname } = new URL(request.url);
  const id = pathname.startsWith(`${SHARE}/`) ? pathname.slice(SHARE.length + 1) : null;
  if (id === null && pathname !== FEEDBACK && pathname !== SHARE) {
    return error(404, "NOT_FOUND", "Endereço inexistente.");
  }

  const origin = request.headers.get("Origin");
  if (origin !== null && !allowedOrigins(env).has(origin)) {
    return error(403, "ORIGIN_NOT_ALLOWED", "Origem não permitida.");
  }
  const cors = corsHeaders(origin);
  const method = id === null ? "POST" : "GET";

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        "Access-Control-Allow-Methods": method,
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "3600",
      },
    });
  }
  if (request.method !== method) {
    return error(405, "METHOD_NOT_ALLOWED", "Método não permitido.", { ...cors, Allow: method });
  }

  const ip = request.headers.get("CF-Connecting-IP");
  const limiter = id === null ? env.LIMITER : env.READ_LIMITER;
  // Sharing and judging answers do not use up each other's limit.
  const key = pathname === SHARE ? `share ${clientKey(ip)}` : clientKey(ip);
  if (!(await limiter.limit({ key })).success) {
    const headers = { ...cors, "Retry-After": "60" };
    return error(429, "RATE_LIMITED", "Muitos pedidos seguidos. Espere um minuto.", headers);
  }

  if (id !== null) return getShare(id, env, cors);
  if (pathname === SHARE) return postShare(request, env, now, cors);
  return postFeedback(request, env, ip, now, cors);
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

  /**
   * Render's free plan sleeps after 15 minutes without requests: this one keeps the API awake. Also
   * forgets the clients of past days, with or without new feedback.
   */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    try {
      await env.DB.batch([
        env.DB.prepare(FORGET_CLIENTS).bind(new Date().toISOString().slice(0, 10)),
      ]);
    } catch (cause) {
      console.error("FORGET_CLIENTS_FAILED", cause instanceof Error ? cause.name : typeof cause);
    }
    const response = await fetch(STATUS_URL, { signal: AbortSignal.timeout(120_000) });
    // Never read: while the server wakes up, the body is Render's large waiting page.
    await response.body?.cancel();
    console.log("KEEP_AWAKE", response.status);
  },
};
