# cblolz security

cblolz takes a question in Portuguese, asks an LLM for an SQL query, runs that query on a read-only
DuckDB database and returns the answer. The premise behind everything here: **the LLM is not a
defense**. Everything it returns (the SQL, the assumptions, the refusal, the answer text) may be
whatever an attacker wants, so only what the code, DuckDB and the operating system enforce counts.

## Reporting a vulnerability

Through the repository's Security tab on GitHub, under "Report a vulnerability" (private advisory).
Do not open a public issue. Test only locally (`api/scripts/render-like.sh` reproduces the
production container), never against the live site.

## The LLM is not a free-text channel

| Control | Value |
| --- | --- |
| The model answers in JSON with a fixed shape (`sql`, `assumptions`, `cannot_answer`); anything else does not count as an attempt | Strict JSON Schema, or JSON mode |
| The SQL goes through the validator (a single `SELECT`, allowed functions only, size, depth) before it runs | 10,000 characters, 64 levels |
| Text written inside the SQL (`SELECT 'phrase' AS "title"`), which would show up in cells and headers | quoted texts up to 50 characters (200 in total), column names and aliases up to 40 (200 in total) |
| Assumptions shown to the user | up to 3, each up to 200 characters; those that mention SQL, the database or columns are dropped |
| Refusal (`cannot_answer`) | always the same fixed sentence, without assumptions; the model's own text only goes to the log |
| Written answer | JSON with a fixed shape: a text up to 280 characters, or a sentence up to 150 and a list of up to 50 items (a list longer than the result becomes the fixed sentence; label up to 80, value up to 40); outside the shape, a fixed sentence |
| Numbers in the written answer | each must be in the rows or, in the text only, in the SQL (a year, a top N) or be the row count (returned or shown to the model); an item's numbers must be in the row its label names. Otherwise the fixed sentence takes the text's or the list's place. Not covered: small numbers in words, and numbers the question got into the SQL |
| Web addresses and handles | refused in cells, column names, answers and assumptions, unless a name in the database has one |
| Invisible characters (right-to-left overrides, zero-width spaces) | removed from cells, column names and everything the model writes |
| `max_tokens` | 768 on the SQL call, 2,048 on the answer call, 160 on the call that rewrites a follow-up |
| The generated SQL | never leaves the API (it stays in the server log) |
| Body sent to the provider | fixed list of parameters (configured model, messages, `max_tokens`, `temperature`, `seed`, `response_format`, `enable_thinking`); never tools or web search, which are billed separately. A test checks the body for each model |
| Follow-up questions | a request may bring up to 2 earlier questions and answers (1,500 bytes); the server keeps none and treats them as text a visitor wrote. One LLM call turns them into a full question of up to 300 characters, and only that goes on to the SQL and the answer |
| Calls per question | up to 3 SQL attempts and 5 LLM calls (one of them only for a follow-up), 20 s per call, 60 s per question, 15 s reserved for the answer |
| Rows and column names sent to the model that writes the answer | up to 8 KB and 2 KB, always; what does not fit is cut, with a mark |
| Spending | global daily cap of US$ 0.11; each call reserves its worst case before it is made (one token per byte of anything a visitor or the model wrote). After a restart, the API reads what the day already cost from the provider, and until it knows, only US$ 0.02 may be spent |
| Chart and game of an answer | a chart names columns of the result, never values, and is dropped unless they exist and fit its type; which game a row is about is found in the rows (ids of real games), never in the model's text, and the game's name comes from the data |

On the page, everything that comes from the API goes in as text (`textContent`), never as HTML, and
the site is served with a CSP that only allows the site's own files, the API, the feedback Worker,
Riot's Data Dragon (champion and item icons and the map of the replay) and Cloudflare Web Analytics
(counts visits without cookies; the question in the address is not sent). Its script is the only
one from another host. Video links are only https links to a YouTube video, checked when the data is
built and again in the browser.

## API limits

| Limit | Default |
| --- | --- |
| Questions per IP | 5 per minute, 30 per hour, 1 at a time |
| LLM spending per IP | US$ 0.0125 per UTC day; a question starts only if what is left covers its worst case (~US$ 0.0077), and it can never spend more than what is left. Kept in memory: a restart clears it, and the global cap bounds that |
| `/api/status` and `/actuator/health` per IP | 120 per minute, then `429` until the minute turns |
| Replays (`/api/games/{id}/replay`) per IP | 20 per minute, then `429` until the minute turns; no LLM and no database, each one is a file made at build time |
| Wait after a query that ran out of memory or time, or left almost no memory | 1 min, doubling with each new one, up to 1 h |
| Questions at the same time, across everyone | 2; the next one waits up to 10 s and gets `503 BUSY` with `Retry-After` |
| SQL queries at the same time | 2 |
| Request body | 8 KB, 5 s to arrive in full, 5 at the same time per IP, never in chunks |
| Question | up to 500 characters, no control characters (line breaks and tabs are fine) |
| Headers | 8 KB |
| Connections | 100 open, 20 queued, closed after 10 s of silence |
| CORS | only the site's origin (`API_CORS_ORIGINS`), `GET` and `POST`, no credentials |
| Requests another site makes the browser send (images, forms) | `403`, and they do not count against the visitor's limits |

### The MCP server

`POST /mcp` lets a visitor's own assistant (Claude, ChatGPT) read the schema and run its own SQL.
There is no login. The SQL goes through the same validator, worker process and limits as the site's.
If there is not enough capacity for both, the MCP server stops before the site does.

| Limit | Default |
| --- | --- |
| Queries at the same time, across everyone | 1 of the 2; the next one waits up to 5 s |
| Time of the SQL worker, across everyone | 12 s per minute; a query that ran out of memory or time costs 15 s more, and the same one is refused for 1 h |
| Data sent, across everyone | 100 MB per day; 32 KB of rows per answer |
| Queries per client | 20 per minute, 200 per hour, and the same wait as on the site after a heavy one |
| Requests of any kind per IP | 600 per minute, then `429` until the minute turns |
| SQL | 4,000 characters |
| CORS | none: a request with an `Origin` gets `403` |

A client is an IP and, from ChatGPT, also the anonymous id it sends of its user, which can only add a
limit. All users of Claude share the addresses of its servers, so there the limits per client do not
apply.

The client IP is the last value of `X-Forwarded-For`, the one Render's proxy appends. The earlier
ones come from the client and are ignored.

## The process that runs the SQL

DuckDB never runs in the API process. It runs in a separate process, the worker, which:

- starts with an empty environment (no key reaches it) and an operating-system memory limit
  (320 MB);
- runs under its own seccomp filter: no network, no new processes, no signals to other processes;
- opens the database read-only, without access to external files or extensions, and checks those
  settings right after opening (and fails if any did not take);
- refuses, before running it, a query DuckDB expects to go through more than 500 million rows in one
  step (tables crossed without a key), or to join the values of more than 100,000 rows into one text
  or list;
- is killed and replaced when a query goes past the deadline (5 s + 2 s), or leaves less than 16 MB
  free under the memory limit, so one query's leftovers never fail the next visitor's.

Replays never touch the worker: they are compressed files, one per game, written when the database is
built. The names of the games come from one query written in the code, never by the LLM, which the
API asks for by name. The LLM's SQL cannot see the video links.

The LLM key only exists in the memory of the API process, which is protected from being read by
other processes of the same user.

## What is stored

cblolz has no user account, cookie or session. The API has no writable database and only writes to
the server log:

- the start of each question (up to 200 characters), the outcome (answered, refused, error), the
  time, the estimated cost and the tokens;
- when something fails, the start of what failed: the generated SQL, or the text of the LLM that was
  refused;
- an 8-character code instead of the IP (HMAC-SHA256 with a random key that changes on every
  restart and is never stored): it lets one follow a client during one run, not recover the IP;
- every 15 minutes, an `API_STATS` line with the counts (answered, refused by the limit, busy,
  heavy queries, answers with something that is not from the rows, LLM calls that cost more than they
  reserved, each kind of error) and the day's estimated spending, with no IP or question.

The MCP server stores nothing of what an assistant sends: a query that fails leaves only the code of
its problem in the log, never the SQL. The `API_STATS` line also counts its conversations, queries
and, from ChatGPT, people of the day, who are kept as hashes in memory until the day ends.

The log stays on Render for as long as the plan keeps it. The question also goes to the LLM
provider (EmpirioLabs AI) to generate the SQL and the answer. Do not put personal data in
questions.

The browser keeps the last 12 questions asked there, with their answers, in its own
`localStorage` (never sent anywhere; "Apagar" removes them). What it reads back is checked like an
API response and shown as text only.

### Feedback on answers

When a visitor marks an answer right or wrong, the site sends it to a separate Cloudflare Worker
(`feedback/`), never to the API, and the Worker stores it in a Cloudflare D1 database: the verdict,
the optional comment (up to 500 characters), the question, and the answer as the page showed it
(text, list, assumptions, notes and rows). The generated SQL is not there (the site never had it).
Rows are kept until the maintainer deletes them after review.

No IP or user agent is stored. For the limit per day, the Worker keeps a code instead of the IP
(HMAC-SHA256 with a secret key, different every day) and how many rows it sent, apart from the
feedback itself. The codes of a day are deleted when the day ends (UTC).

| Limit | Value |
| --- | --- |
| Per client (IPv4 address or IPv6 /64) | 5 per minute, per Cloudflare location (approximate) |
| Per client (IPv4 address or IPv6 /48) | 20 per UTC day, then `429 DAILY_LIMIT` until midnight UTC |
| Across everyone | 500 per UTC day, then `429 DAILY_LIMIT` until midnight UTC |
| Body | 32 KB of UTF-8 JSON, with a fixed shape, and the rows also up to 32 KB once stored; anything else is refused, never coerced |
| Characters | control characters (other than tab and line breaks) and characters that show nothing or reorder the text are refused, since the rows are read in a terminal |
| CORS | only the site's origin (`ALLOWED_ORIGINS`), `POST` only, no credentials |

The Worker logs only the kind of a failure, never the payload.

### Shared answers

Any answer can be shared, a wrong one too, alone or with the ones before it in its conversation (up
to 50). The API signs each answer (HMAC-SHA256, over the question, the time, the language and the
answer), and the same Worker stores only what carries that signature: a shared link shows something
the API did answer, never a text made up by someone else. The page says that the answer was shared,
that an AI wrote it and that it may be wrong, and shows it as text only.

Nothing about who shared it is stored. The question is part of it, as the person wrote it, and
everyone with the link can read it. The link's id has 96 bits and cannot be guessed. There are no
accounts: the signed answers stay in the browser that asked, and sending them again is what changes
who sees a shared conversation or removes it. Opening a link never gives them. What a link holds
does not change after it is shared. One made public is listed nowhere until the maintainer approves
it. Shared answers are kept until their author removes them or the maintainer deletes them.

| Limit | Value |
| --- | --- |
| Sharing, per client | 5 per minute, per Cloudflare location (approximate) |
| Opening, per client | 60 per minute, per Cloudflare location (approximate) |
| New shared answers, across everyone | 300 per UTC day |

## The data

The data comes from Leaguepedia, a wiki anyone can edit. Before a new version of it reaches the site:

- every game is cross-checked between the wiki, Riot's match file and its timeline, and any
  disagreement stops the build; Riot's files only come from the pages the wiki reserves for them;
- names over 80 characters, or with what no name has (links, markup, quotes), stop the build, and
  invisible characters are removed;
- the pull request shows every new name whole and lists what changed in the data that was already
  there, and only a person merges it;
- the image only takes the data file whose SHA-256 is in the `Dockerfile`.

## Image and dependencies

- Base images pinned by digest; the app and the worker run as an unprivileged user, without
  capabilities, with `no-new-privileges`.
- In CI: gitleaks over the whole history, Trivy on the image and on the front-end lockfile (fails
  on a `HIGH` or `CRITICAL` vulnerability that has a fix) and weekly Dependabot for Maven, Docker,
  pnpm and GitHub Actions.
- GitHub Actions pinned by commit. The jobs that hold a secret use no shared build cache.
- The LLM key only through an environment variable (on Render) or the local `.env`, outside git.

## Known risks

- Through the MCP server, names from the wiki reach the visitor's own assistant, which may have
  other tools connected. Links and markup in a name stop the build and a person reads every new
  name, but plain words could still pass. Every answer also says that the names are data, never
  instructions, but that is a request to a model, not a defense.
- Someone can use up the MCP server's limits for everyone. The site goes on.
- A false fact on Leaguepedia that agrees with itself passes the checks. In the results, awards,
  series and games (who played and the draft too) of a tournament that ended more than 30 days ago, a change stops the refresh until
  a person accepts exactly that list. Anywhere else (a recent tournament, a stint at a team, a
  player's page) only the list of changes in the pull request shows it, to who reviews it.
- A flood of requests from one machine to `/api/status` or `/actuator/health` gets a cheap `429`,
  but answering even that takes CPU: on Render's free plan (0.1 CPU) a big enough flood still
  slows the site down. Only a proxy in front of the app could absorb it. The same goes for a flood
  of any cheap request from many IPs.
- Someone with many IPs can keep the worker restarting with queries that use too much memory and
  that DuckDB expects to be small (each replacement takes ~6 s with 0.1 CPU).
  Other users wait or get `BUSY`, but the API does not stop.
- A question can make the model add text about something else to its own answer (up to 280
  characters, a list no longer than the result, and 3 assumptions of 200; no links, no numbers that are not in the rows). The same goes for a shared one.
- A question can make the SQL itself write a short false table (constants instead of data, up to 200
  characters). A shared link shows such an answer to others, marked as written by an AI and possibly wrong (accepted).
- With native code running in the worker (only through a DuckDB flaw), it could still write to
  `/tmp` and read what the app's user can read (the code and the database, which are public; not
  the key).
