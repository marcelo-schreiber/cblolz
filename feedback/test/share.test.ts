import { createHmac } from "node:crypto";
import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { handle, type Env } from "../src/index";
import { fakeEnv, fakeLimiter } from "./fakes";

const SITE = "https://cblolz.netlify.app";
const NOW = new Date("2026-12-29T21:30:00Z");
const SHARED = { question: "Quantos jogos?", response: { answer: "Não foram 194: 195 à noite." } };

/** As the API signs an answer (ShareTokens.java). */
function sign(shared: unknown, key: string): string {
  const body = gzipSync(JSON.stringify(shared)).toString("base64url");
  return `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`;
}

const url = (path: string) => `https://w.example${path}`;
const post = (token: unknown, env: Env, now = NOW) => send({ token }, env, now);
const send = (body: unknown, env: Env, now = NOW) =>
  handle(
    new Request(url("/share"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: SITE },
      body: JSON.stringify(body),
    }),
    env,
    now,
  );
const open = (id: string, env: Env) =>
  handle(new Request(url(`/share/${id}`), { headers: { Origin: SITE } }), env, NOW);
const idOf = async (response: Response) => ((await response.json()) as { id: string }).id;

describe("a shared answer", () => {
  it("opens from its link as the API signed it, and has one link however often it is shared", async () => {
    const env = fakeEnv();
    const token = sign(SHARED, env.SHARE_KEY);
    const first = await post(token, env);
    expect(first.status).toBe(201);
    const id = await idOf(first);
    expect(await idOf(await post(token, env))).toBe(id);

    const response = await open(id, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
    expect(await response.json()).toEqual(SHARED);
    expect(env.DB.sqlite.prepare("SELECT count(*) AS n FROM shares").get()).toEqual({ n: 1 });
  });

  it("is refused unless the API signed exactly it", async () => {
    const env = fakeEnv({ LIMITER: fakeLimiter(100) });
    const [body, signature] = sign(SHARED, env.SHARE_KEY).split(".");
    const [other] = sign({ ...SHARED, question: "Outra?" }, "x").split(".");
    for (const token of [
      sign(SHARED, "another key"),
      `${other}.${signature}`,
      `${body}.`,
      body,
      null,
      7,
    ]) {
      expect((await post(token, env)).status).toBe(400);
    }
    expect(env.DB.sqlite.prepare("SELECT count(*) AS n FROM shares").get()).toEqual({ n: 0 });
  });

  it("stops at the daily cap, but what is already shared still gets its link", async () => {
    const env = fakeEnv({ SHARE_DAILY_LIMIT: "1", LIMITER: fakeLimiter(100) });
    const token = (n: number) => sign({ ...SHARED, question: `${n}?` }, env.SHARE_KEY);
    expect((await post(token(1), env)).status).toBe(201);
    expect((await post(token(2), env)).status).toBe(429);
    expect((await post(token(1), env)).status).toBe(201);
    expect((await post(token(2), env, new Date("2026-12-30T00:00:01Z"))).status).toBe(201);
  });

  it("may be a conversation, which only who has its tokens makes public, hides or removes", async () => {
    const env = fakeEnv({ LIMITER: fakeLimiter(100) });
    const first = { ...SHARED, question: "Quem?" };
    const tokens = [first, SHARED].map((shared) => sign(shared, env.SHARE_KEY));
    const row = () => env.DB.sqlite.prepare("SELECT visibility, review FROM shares").all();

    const shared = await send({ tokens, visibility: "public" }, env);
    const { id, ...state } = (await shared.json()) as { id: string };
    expect(state).toEqual({ visibility: "public", review: "pending" });
    expect(await (await open(id, env)).json()).toEqual({ ...SHARED, earlier: [first] });

    // Approved is what was seen then: the same link never holds another conversation.
    env.DB.sqlite.exec("UPDATE shares SET review = 'approved'");
    const other = sign({ ...SHARED, question: "Outra?" }, env.SHARE_KEY);
    await send({ tokens: [other, tokens[1]], visibility: "link" }, env);
    expect(row()).toEqual([{ visibility: "link", review: "approved" }]);
    expect(await (await open(id, env)).json()).toEqual({ ...SHARED, earlier: [first] });

    // The link says what the answer is, not its signature.
    const forged = sign(SHARED, "another key");
    expect((await send({ tokens: [forged], visibility: "none" }, env)).status).toBe(400);
    expect((await send({ tokens: [forged, tokens[1]], visibility: "none" }, env)).status).toBe(400);
    expect(row()).toHaveLength(1);
    expect((await send({ tokens, visibility: "none" }, env)).status).toBe(201);
    expect((await open(id, env)).status).toBe(404);
  });

  it("takes no more turns than a conversation has, nor other choices", async () => {
    const env = fakeEnv();
    const token = sign(SHARED, env.SHARE_KEY);
    for (const body of [
      { tokens: [], visibility: "link" },
      { tokens: Array(51).fill(token), visibility: "link" },
      { tokens: [token], visibility: "approved" },
      { tokens: [token] },
    ]) {
      expect((await send(body, env)).status).toBe(400);
    }
  });

  it("answers 404 for a link that leads nowhere", async () => {
    for (const id of ["AAAAAAAAAAAAAAAA", "x", ""]) {
      expect((await open(id, fakeEnv())).status).toBe(404);
    }
  });

  it("is not stored without the key", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const env = fakeEnv({ SHARE_KEY: "" });
    expect((await post(sign(SHARED, "x"), env)).status).toBe(503);
    log.mockRestore();
  });
});
