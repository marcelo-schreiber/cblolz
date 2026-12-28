---
paths:
  - "api/src/main/java/com/cblolz/ingest/**"
  - "api/src/test/java/com/cblolz/ingest/**"
  - "api/src/main/java/com/cblolz/transform/**"
  - "api/src/test/java/com/cblolz/transform/**"
  - "api/src/main/java/com/cblolz/leaguepedia/**"
  - "api/src/test/java/com/cblolz/leaguepedia/**"
  - "api/src/main/java/com/cblolz/replay/**"
  - "api/src/test/java/com/cblolz/replay/**"
  - "api/src/main/resources/db/**"
  - "api/src/main/resources/application-ingest.yml"
  - "api/src/main/resources/application-transform.yml"
  - "api/scripts/**"
  - ".github/workflows/data-refresh.yml"
---

## Data

- **In the database** (Release `data-cblol-v6`, 2,075 games): CBLOL 2018–2024, LTA South 2025, CBLOL 2026 (Cup, Split 1, Split 2, playoffs) and the promotions for 2018 Split 2 to 2020, 2026 and 2027 (the one for 2018 Split 1 was played in 2017: with 14.5). Also `tournament_results` (placings, titles), `awards` (only 2023 S2, LTA South 2025 S2/S3 and 2026), `player_teams` (every stint since ~2013), `players.retired`, and YouTube links in `media.game_vods`. There is no "CBLOL 2025": that was the LTA South, which includes Isurus and Leviatán (not Brazilian). `CBLOL/2027 Season/Cup` is configured and enters with its first games (2027-01-23).
- **Goal** (user decision): every CBLOL from 2016 on, LTA South 2025 and 2026 onwards, only games with Riot JSON + timeline. Promotion series are their own competition. Brazilians at Worlds/MSI later; other regions and Academy out. Also in scope: Leaguepedia tables that don't grow with games and a curated subset of dropped Riot fields. `Standings` and `TournamentRosters` left out (user decision): wins and losses come from `games`; revisit `Standings` for the bo2 years (14.5). No new code tied to one year or league (configuration: `application-ingest.yml`, `transform.stages`).
- The database ships in the image: measure size, image, transform memory and query time at `--cpus 0.1` before widening.
- **Releases**: `data-cblol-vN` with `raw-cblol.tar.zst`, `.duckdb` and `SHA256SUMS`. The tag and SHA-256 live only in the `Dockerfile` (`ci.yml`, `evals.yml` and `fetch-data.sh` read them there, and the pinned tag's raw data must have that hash; the workflow's token cannot edit workflow files).
- **Data refresh** (`data-refresh.yml`, user decision 2026-12-21: the workflow publishes the Release, the user merges): Mondays and Tuesdays 9:17 in Brasília, or by hand (`dry-run`, `force`). No new games: stops after a few requests. Otherwise downloads only the new games, builds database and image, opens (or adds to) the PR on `data/refresh` and publishes the next Release; nothing reaches the site before the merge. `Completeness` compares the schedule with the scoreboards: a finished series without all its games, or a game without Riot data, publishes nothing (red run; the next one tries again). VOD links, placings and awards come later without new games: run with `force`. The Leaguepedia login is in environment `data` (only `main`), in a job that cannot write; the job that writes has no login. A tournament's first games: the PR says to update the site copy. The PR also lists what changed in the data that was already there (`data-changes.jq`; the first 15 per table, all in `changes.txt` of the run's artifact): the wiki is open to anyone, so **read it before merging** (SC-001). A change to the results, awards, series or games (players and draft too) of a tournament that ended more than 30 days before is held (2026-12-28, `held-changes.sh`): nothing is built, the run is red, and its summary gives a code for the `accept-changes` input that accepts exactly that list. `publish-data.sh` ignores pull requests from forks.
- Licenses: code MIT, data CC BY-SA 3.0 (Leaguepedia), plus Riot's fan-project notice.

## Leaguepedia facts (verified)

- `https://lol.fandom.com/api.php` `action=cargoquery` (500 rows per page, `offset`); `action=raw` is blocked. Aggressive rate limit: log in with a Bot Password (`LEAGUEPEDIA_BOT_USER/PASSWORD`), ≥ 5 s between requests (anonymous: ~20 s). `action=query&prop=revisions` takes 10 titles. List fields need `__full`; cargo aliases fields with `_`.
- Riot match-v5 JSON at `PostgameJsonMetadata.StatsPage` (`V5 data:<id>`), timeline at `TimelinePage`.
- **Riot's player role is wrong** in pro play: use `ScoreboardPlayers.Role`, linking participants by (game, side, champion). Summoner spells from `ScoreboardPlayers`; names from Data Dragon `summoner.json`, which must match. No skins.
- Draft order only in `PicksAndBansS7` (from 2017 S1; Team1 = blue; missed ban `None`; some 2026 Cup rows are reversed, `DraftRows.swapSides`).
- Nicknames change (`PlayerRedirects`); teams rename (`TeamRenames`/`TeamRedirects`); "LØS" normalizes to "ls"; patch strings (`5.24`, `14.x`, `25.S1.2`, `26.x`) don't sort as text. `Tournaments.SplitNumber` is unreliable: `games.split` comes from the page name.
- Timeline: one frame per minute, last one mid-minute; a dead player's frame position is where they died. In `BUILDING_KILL`/`TURRET_PLATE_DESTROYED`, `teamId` **lost** the structure. `killerId` 0 = execution or minions; a death to monsters only is nobody's kill (`game_events.team_id` NULL). Since 2024, untaken grubs/herald have `killerTeamId` 300, and some 2026 purchases have `participantId` 0: both left out and logged.
- `ITEM_UNDO`: `afterId` 0 undoes a purchase, `beforeId` 0 takes back the latest sale (401 follow no sale: counted, left out). `LEVEL_UP` goes 2.. `champLevel`. Spell casts: `spell1Casts`..`spell4Casts` = Q..R, `summoner1Casts`/`summoner2Casts` for `spell1Id`/`spell2Id`.
- **Wards are left out**: `WARD_PLACED` has no position, many are champion objects, and timelines miss placements in ~40% of games; `WARD_KILL` over-counts. Only the game totals in `player_game_stats`.
- A remade game may have two Riot games for one `GameId`: keep the scoreboard's `RiotPlatformGameId`. Unexplainable Riot errors go in `transform.accepted-mismatches` with a reason (an accepted game that passes every check stops the build).
- **VODs**: `MatchScheduleGame` `Vod` (one video per game, older years), `VodGameStart` (broadcast at the game's start; the time is written as `t=499`, `t=484s`, `#t=9m19s` or `youtu.be/ID&t=499`, and `VodLinks` makes them all `t=<seconds>`), `VodPB`, `VodPostgame`; some say `http://`. Coverage is patchy in 2023–2024.
- `TournamentResults`: place 1 of a regular-season page is not the champion; ties are `5-6` (`Place_Number` 5); promotion pages say `Q`/`NQ`/`Qualified`; prizes too patchy. `IndividualAchievements`: sparse, `Player` is a page name (or a team for Coaching Staff), `Team` freely abbreviated, All-Pro tiers in `Display`. `Tenures`: `Player` is the name at the time (join `PlayerRedirects` on `AllName`), renewals are consecutive rows, open `DateLeave` = still there. `Players.NationalityPrimary` mostly empty (not used). `MatchScheduleGame.MVP` empty for 2025.

### match-v4 (2018–2021, `MatchV4`)

- `MatchV4` turns v4 into the v5 shape before anything else reads it; the rest of the transform knows one format. What v4 never had is an explicit JSON `null` (NULL in the database, with the year in the COMMENT); a *missing* field still stops the build.
- **Link by champion, never by order**: Riot's participant order differs from the scoreboard's in 5 games, and the draft names the lane played, not the player's role, in the lane swaps of 2018–2019.
- `kill_participation` is ours, (kills + assists) / the team's kills: Riot's divides by the opponents' kills in patches 12.3–12.14 (up to 6.5) and does not exist before.
- `dragon_soul` = type of a team's 4th elemental dragon from version 9.23 on (same as Riot's event in 581 of 581 games; the event is missing in 11).
- First blood after an execution: whoever the match JSON says; if nobody, the execution.
- v4's `firstBloodAssist` is always false: it comes from the kill in the timeline.
- v4 timelines stop at the last whole minute: the adapter adds the end frame.
- Promotions held per split ("Split 2 Promotion") are `competition = 'promotion'` with `split` NULL.

### For the older years (14.5)

- Riot JSON: none in 2014–2015; partial in 2016 (96/147) and 2017 (regular seasons, 112/136); all from 2018. 2016–2021 are **match-v4** (`participants[].stats`, names in `participantIdentities`, flat team kills, no `challenges`/heals on allies/time dead/objectives stolen/`championName`; 2016–17 masteries instead of runes). v4 timelines lack `championStats`, soul, level-up, pause and plate events; 2016 dragons have no `monsterSubType`. v5 `challenges` only from patch 12.3; `horde` from 2024, `atakhan` from 2025.
- Regular seasons were bo2 (2014–2017, 1–1 possible), bo3 (2018, 2026), bo1 (2019–2025).
- `PlayoffStages` will stop on: `Tiebreakers` tabs (2014/2015), `Relegation` tabs in 2016 playoff pages, old promotion tabs, 2026 showmatch pages (leave out). In 2014 Regional Finals and 2015 S1 playoffs/S2 promotion, scoreboard `GameId` doesn't match the schedule's: must fail loudly.
- Numbers are checked against gol.gg (its "FB %" is participation; its player list gives averages; split 3 2025 is one tournament). Liquipedia refuses automated reads.

## Data pipeline

- **Client** (`leaguepedia`): minimum interval, backoff with `Retry-After`, re-login, cache in `.cache/leaguepedia/`; tests use `FakeMediaWiki`/`FakeTime`.
- **Ingest** (`ingest`): `cargo/<table>.json`, `games/`, `timelines/`, `ddragon/<version>/{en_US,pt_BR}/`, `manifest.json`, atomically. Games, timelines and Data Dragon files already in the output folder are kept (delete one to fetch it again); Cargo tables come from the cache if there is one. Data Dragon version from the match's `gameVersion`. `team_renames` is queried until no new name appears; WHERE lists go 50 values at a time. `tournament_results` and `awards` per page, `tenures` per player; team redirects and renames cover every team those name.
- **Transform** (`transform`): `Transformer` keeps the order of the build and each game's checks; `DataDragon`, `TeamRows`, `PlayerRows`, `StatsRows`, `TimelineRows`, `DraftRows` and `HistoryRows` make the rows, `Values` reads single values. Schema in `db/schema.sql` (COMMENTs for the LLM; each statement ends with `;` at end of line, texts never use `;`). `db/derived.sql` then builds `team_frames` and `kill_participants` as tables (views were too heavy at 0.1 CPU). Rows typed by `Tables` (`Column<T>`, schema order); **change both together** (`DuckDbWriterTest`). The Appender does not convert types. Raw file names in `RawFiles`. Cross-checks every game (champions, winner, picks, timeline vs match JSON). Temp file `<db>.building`; the worker uses `temp_directory=''`.
- **What the wiki may write** (SC-002, SC-004, SC-008): Riot's data only from a `V4 data:`/`V5 data:` page whose id is the scoreboard's; a text over 80 characters stops the build (items apart), invisible characters are removed; the COMMENT of `awards` names tournaments by page, never by the wiki's `Name`.
- **Competitions**: `games.league` = page name before the slash, `year` = the season in it; `split` = "Split N" (NULL for Cup and promotion); `competition` = `split|cup|promotion` (else the build stops). A promotion's `year` is the season it is for (played the year before); `tournament_results.split` does say which split a promotion was for (`splitOfPlacings`); promotion games are not playoffs; the Cup's play-in and bracket are. `PlayoffStages`: on a non-playoffs page the tab decides (`transform.stages`); any tab other than "Week N"/"Day N" must be listed; an unused configured tab stops the build once the tournament is over (its Leaguepedia end date, against the manifest's `fetchedAt`).
- **History** (`HistoryRows`, `TeamNames`): a page's `phase` is `promotion`, `playoffs` or `regular_season`; `champion` = place 1 of a `playoffs` page. A results team that played no game on its page stops the build. An award's team is the one the player played for there. `player_teams` merges stints at a team less than 45 days apart.
- **Teams**: one row per name a team played under; `leaguepedia_page` is today's redirect target; `organization` groups a club (`TeamRenames`: `rename`/`rebrand` keep it, `acquire` is another club, other verbs stop the build), named after its latest-playing page; overrides `Flamengo MDL` and `Flamengo Esports` (`transform.organizations`; the 2019 champion is not LØS, user decision 2026-12-23). Answers about one tournament show `teams.name`, the name of the time ("KaBuM! Esports" in 2018); totals go by `organization`. `short_name` only on the current name. `all_names` = the name and its club in lower-case letters and digits ("vorax liberty"), so the SQL finds a team by any name with a plain LIKE (stored as written, the model forgot to normalize and "%pain%" missed "paiN": evals 88% → 79%).
- The transformer appends "Torneios no banco: ..." to the `games` COMMENT (promotions listed apart, with season and year played); `SqlPrompt`'s scope rule points there; the FAQ says the same.
- **Replays** (`replay.ReplayExport`): the transform also writes one gzip JSON per game (~12 KB) to `replays/` next to the database, in batches of 50 games, and `ReplayFiles` serves them. No worker, no cache (RT-021/BB-004): at 0.1 CPU, 16 IPs at the replay limit took an innocent question from 0.2 s to 2.2 s before, and not at all since.
- Timeline tables: `game_events`, `player_frames` (with positions), `item_purchases`, `item_sales`, `level_ups`; `spell_casts` from the match JSON. Columns that save the model a join or a rule in the prompt (2026-12-27): `games.series_winner_team_id` (the schedule's winner, the same as our count in all 1,422 series), `player_frames.enemy_half`, `kill_participants.solo`. Prefer a column or a COMMENT at the point of use to one more rule. New tables have no primary key (an index cost ~10 MB).
- **`media` schema** (not for the LLM): `media.game_vods` (YouTube videos only, rewritten as `https://www.youtube.com/watch?v=ID&t=N`, `VodLinks`). The prompt and `SqlValidator` read only `main`, and `WebAddress` refuses links the SQL or the writer makes up (PI-005); only fixed queries read `media`.
- **Data traps** (in the COMMENTs): team kills can be 1 above the players' sum (execution; the sum is right); dragon soul = first to 4 elemental dragons; `teams` has one row per name.
- SQL examples inside COMMENTs are executed by tests (`TimelineAndDraftTest`). DuckDB rejects `GROUP BY` with `unnest` in one SELECT.
- Fixture: `fixtures/raw-mini` (one real game), `make_raw_mini.py`.
