import { describe, expect, it, vi } from "vitest";
import worker, { clientKey, handle, secondsUntilUtcMidnight } from "../src/index";
import { MAX_BODY_BYTES } from "../src/payload";
import { fakeEnv, fakeLimiter } from "./fakes";
import { VALID } from "./sample";

const SITE = "https://cblolz.netlify.app";
const NOW = new Date("2026-12-12T21:30:00Z");

function post(body: unknown, headers: Record<string, string> = {}, path = "/feedback"): Request {
  return new Request(`https://cblolz-feedback.example.workers.dev${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: SITE, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function errorOf(response: Response): Promise<string> {
  return ((await response.json()) as { error: string }).error;
}

describe("POST /feedback", () => {
  it("stores the feedback and answers 204 with CORS for the site", async () => {
    const env = fakeEnv();
    const response = await handle(post(VALID), env, NOW);

    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
    const rows = env.DB.sqlite.prepare("SELECT * FROM feedback").all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      created_at: NOW.toISOString(),
      verdict: "wrong",
      comment: "Faltou o Brance.",
      question: "Quem teve mais first bloods no split 2?",
      answer: VALID.answer,
      items: JSON.stringify(VALID.items),
      assumptions: JSON.stringify(VALID.assumptions),
      notes: "[]",
      data: JSON.stringify(VALID.data),
    });
  });

  it("stores no client data", async () => {
    const env = fakeEnv();
    await handle(post(VALID, { "CF-Connecting-IP": "203.0.113.9", "User-Agent": "x" }), env, NOW);
    const stored = ["feedback", "feedback_days", "feedback_clients"].map((table) =>
      env.DB.sqlite.prepare(`SELECT * FROM ${table}`).all(),
    );
    expect(JSON.stringify(stored)).not.toContain("203.0.113.9");
    expect(JSON.stringify(stored)).not.toContain(SITE);
  });

  it("accepts a request without Origin (curl, the dev proxy) without CORS headers", async () => {
    const env = fakeEnv();
    const request = post(VALID);
    request.headers.delete("Origin");
    const response = await handle(request, env, NOW);
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("refuses other origins before anything else, without CORS headers", async () => {
    const env = fakeEnv();
    const response = await handle(post(VALID, { Origin: "https://evil.example" }), env, NOW);
    expect(response.status).toBe(403);
    expect(await errorOf(response)).toBe("ORIGIN_NOT_ALLOWED");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect((env.LIMITER as ReturnType<typeof fakeLimiter>).keys).toEqual([]);
  });

  it("answers the preflight of an allowed origin", async () => {
    const request = new Request("https://w.example/feedback", {
      method: "OPTIONS",
      headers: { Origin: SITE, "Access-Control-Request-Method": "POST" },
    });
    const response = await handle(request, fakeEnv(), NOW);
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("POST");
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe("Content-Type");
  });

  it("limits each client, keyed by IPv6 /64", async () => {
    const limiter = fakeLimiter(2);
    const env = fakeEnv({ LIMITER: limiter });
    const statuses = [];
    for (const ip of ["2001:db8:1:2::1", "2001:db8:1:2::ffff", "2001:db8:1:2:a:b:c:d"]) {
      statuses.push((await handle(post(VALID, { "CF-Connecting-IP": ip }), env, NOW)).status);
    }
    expect(statuses).toEqual([204, 204, 429]);
    expect(new Set(limiter.keys)).toEqual(new Set(["2001:db8:1:2::/64"]));
  });

  it("answers 429 RATE_LIMITED with Retry-After and CORS", async () => {
    const env = fakeEnv({ LIMITER: fakeLimiter(0) });
    const response = await handle(post(VALID), env, NOW);
    expect(response.status).toBe(429);
    expect(await errorOf(response)).toBe("RATE_LIMITED");
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
  });

  it("stops at the daily cap until midnight UTC, and starts again the next day", async () => {
    const env = fakeEnv({ DAILY_LIMIT: "2", LIMITER: fakeLimiter(100) });
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await handle(post(VALID), env, NOW)).status);
    expect(statuses).toEqual([204, 204, 429]);

    const capped = await handle(post(VALID), env, NOW);
    expect(await errorOf(capped)).toBe("DAILY_LIMIT");
    expect(capped.headers.get("Retry-After")).toBe(String(2.5 * 3600));

    const tomorrow = new Date("2026-12-13T00:00:01Z");
    expect((await handle(post(VALID), env, tomorrow)).status).toBe(204);
    expect(env.DB.sqlite.prepare("SELECT count(*) AS n FROM feedback").get()).toEqual({ n: 3 });
  });

  it("stops one client at its own daily cap, by IPv6 /48, and forgets it the next day", async () => {
    const env = fakeEnv({ CLIENT_DAILY_LIMIT: "2", LIMITER: fakeLimiter(100) });
    const send = async (ip: string, now = NOW) =>
      (await handle(post(VALID, { "CF-Connecting-IP": ip }), env, now)).status;

    expect(await send("2001:db8:1:1::1")).toBe(204);
    expect(await send("2001:db8:1:2::1")).toBe(204);
    expect(await send("2001:db8:1:3::1")).toBe(429);
    expect(await send("203.0.113.9")).toBe(204);
    // What was refused does not use up the day.
    expect(env.DB.sqlite.prepare("SELECT received FROM feedback_days").all()).toEqual([
      { received: 3 },
    ]);

    expect(await send("2001:db8:1:3::1", new Date("2026-12-13T00:00:01Z"))).toBe(204);
    expect(env.DB.sqlite.prepare("SELECT day FROM feedback_clients").all()).toEqual([
      { day: "2026-12-13" },
    ]);
  });

  it("stores nothing without the key of the hash", async () => {
    const env = fakeEnv({ CLIENT_KEY: "" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await handle(post(VALID), env, NOW)).status).toBe(503);
    log.mockRestore();
  });

  it.each([
    ["malformed JSON", post("{"), 400, "INVALID_REQUEST"],
    ["an invalid payload", post({ ...VALID, verdict: "maybe" }), 400, "INVALID_REQUEST"],
    [
      "a body that is not JSON",
      post(VALID, { "Content-Type": "text/plain" }),
      415,
      "INVALID_REQUEST",
    ],
    [
      "a body over the limit",
      post({ ...VALID, comment: "a".repeat(MAX_BODY_BYTES) }),
      413,
      "PAYLOAD_TOO_LARGE",
    ],
    ["another path", post(VALID, {}, "/admin"), 404, "NOT_FOUND"],
  ])("refuses %s", async (_, request, status, code) => {
    const env = fakeEnv();
    const response = await handle(request, env, NOW);
    expect(response.status).toBe(status);
    expect(await errorOf(response)).toBe(code);
    expect(env.DB.sqlite.prepare("SELECT count(*) AS n FROM feedback").get()).toEqual({ n: 0 });
  });

  it("refuses a body that is not UTF-8", async () => {
    const request = new Request("https://w.example/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: SITE },
      body: new Uint8Array([0x7b, 0xff, 0x7d]),
    });
    expect((await handle(request, fakeEnv(), NOW)).status).toBe(413);
  });

  it("refuses other methods with 405", async () => {
    const request = new Request("https://w.example/feedback", { headers: { Origin: SITE } });
    const response = await handle(request, fakeEnv(), NOW);
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });

  it("answers 503 when D1 fails, logging no payload", async () => {
    const env = fakeEnv();
    env.DB.failNext();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handle(post(VALID), env, NOW);
    expect(response.status).toBe(503);
    expect(await errorOf(response)).toBe("UNAVAILABLE");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Brance");
    log.mockRestore();
  });

  it("turns an unexpected failure into a 500 in the API's shape", async () => {
    const env = fakeEnv({
      LIMITER: {
        limit: () => Promise.reject(new Error("boom")),
      },
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await worker.fetch(post(VALID), env);
    expect(response.status).toBe(500);
    expect(await errorOf(response)).toBe("INTERNAL");
    log.mockRestore();
  });
});

describe("clientKey", () => {
  it.each([
    ["203.0.113.9", "203.0.113.9"],
    ["::ffff:203.0.113.9", "203.0.113.9"],
    ["2001:0db8:0001:0002:0003:0004:0005:0006", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    [null, "unknown"],
  ])("%s → %s", (ip, key) => {
    expect(clientKey(ip)).toBe(key);
  });
});

describe("secondsUntilUtcMidnight", () => {
  it("counts to the next UTC midnight, at least 1", () => {
    expect(secondsUntilUtcMidnight(new Date("2026-12-12T23:59:59Z"))).toBe(1);
    expect(secondsUntilUtcMidnight(new Date("2026-12-12T00:00:00Z"))).toBe(86_400);
  });
});

describe("the schedule", () => {
  it("calls the API's status, never reads the body and forgets the clients of past days", async () => {
    const env = fakeEnv();
    await handle(post(VALID), env, new Date("2026-01-01T12:00:00Z"));
    const cancel = vi.fn();
    const fetch = vi.fn(async () => new Response(new ReadableStream({ cancel })));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await worker.scheduled(null, env);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }

    expect(fetch).toHaveBeenCalledWith("https://cblolz.onrender.com/api/status", expect.anything());
    expect(cancel).toHaveBeenCalledOnce();
    expect(env.DB.sqlite.prepare("SELECT * FROM feedback_clients").all()).toEqual([]);
  });
});
