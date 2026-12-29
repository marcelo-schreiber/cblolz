/**
 * D1 is SQLite: the fake runs the real migrations on Node's built-in SQLite, so the SQL the Worker
 * sends is executed for real. The rate limiter counts calls per key.
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1, D1Statement, Env, RateLimit } from "../src/index";

const MIGRATIONS = new URL("../migrations/", import.meta.url);

class Statement implements D1Statement {
  constructor(
    readonly sqlite: DatabaseSync,
    readonly sql: string,
    readonly values: unknown[] = [],
  ) {}

  bind(...values: unknown[]): D1Statement {
    return new Statement(this.sqlite, this.sql, values);
  }

  async first() {
    const row = this.sqlite.prepare(this.sql).get(...(this.values as SQLInputValue[]));
    return (row as Record<string, unknown> | undefined) ?? null;
  }
}

export interface FakeD1 extends D1 {
  sqlite: DatabaseSync;
  /** The next batch throws, like D1 past its daily limits. */
  failNext(): void;
}

export function fakeD1(): FakeD1 {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS).sort()) {
    sqlite.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
  }
  let fail = false;
  return {
    sqlite,
    failNext() {
      fail = true;
    },
    prepare: (sql) => new Statement(sqlite, sql),
    async batch(statements) {
      if (fail) {
        fail = false;
        throw new Error("D1_ERROR: fake failure");
      }
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => {
          const { sql, values } = statement as Statement;
          const result = sqlite.prepare(sql).run(...(values as SQLInputValue[]));
          return { meta: { changes: Number(result.changes) } };
        });
        sqlite.exec("COMMIT");
        return results;
      } catch (cause) {
        sqlite.exec("ROLLBACK");
        throw cause;
      }
    },
  };
}

export function fakeLimiter(limit = 5): RateLimit & { keys: string[] } {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    async limit({ key }) {
      keys.push(key);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= limit };
    },
  };
}

export function fakeEnv(overrides: Partial<Env> = {}): Env & { DB: FakeD1 } {
  return {
    DB: fakeD1(),
    LIMITER: fakeLimiter(),
    READ_LIMITER: fakeLimiter(60),
    ALLOWED_ORIGINS: "https://cblolz.netlify.app, http://localhost:5173",
    DAILY_LIMIT: "500",
    CLIENT_DAILY_LIMIT: "20",
    CLIENT_KEY: "test key",
    SHARE_DAILY_LIMIT: "300",
    SHARE_KEY: "a share key of the tests, 32+ chars",
    ...overrides,
  } as Env & { DB: FakeD1 };
}
