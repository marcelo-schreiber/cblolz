"""Builds a small raw snapshot from a full one: one real game with only the Data Dragon entries it
uses (champions played or banned, items held, bought or sold), plus the rune and summoner spell
files whole. Run from api/, once per fixture:

    python3 src/test/resources/fixtures/make_raw_mini.py raw/cblol raw-mini LOLTMNT01_191597
    python3 src/test/resources/fixtures/make_raw_mini.py raw/cblol raw-mini-v4 ESPORTSTMNT03_1682262

raw-mini is LOUD x paiN (LTA South 2025 Split 1, game 1); raw-mini-v4 is Flamengo x Vorax (CBLOL
2021 Split 1), whose Riot JSON is match-v4.
"""
import gzip, json, os, shutil, sys

SRC, NAME, GAME = sys.argv[1:4]
DST = os.path.join(os.path.dirname(__file__), NAME)
shutil.rmtree(DST, ignore_errors=True)
load = lambda name: json.load(open(f"{SRC}/cargo/{name}.json"))
def dump(rel, data):
    os.makedirs(os.path.dirname(f"{DST}/{rel}"), exist_ok=True)
    json.dump(data, open(f"{DST}/{rel}", "w"), ensure_ascii=False, indent=1)

pg = [r for r in load("postgame_metadata") if r["RiotPlatformGameId"] == GAME]
game_id, match_id, page = pg[0]["GameId"], pg[0]["MatchId"], pg[0]["OverviewPage"]
by_game = lambda name: [r for r in load(name) if r.get("GameId") == game_id]
sp = by_game("scoreboard_players")
sg = by_game("scoreboard_games")
links = {r["Link"].lower() for r in sp}
teams = {sg[0]["Team1"].lower(), sg[0]["Team2"].lower()}
dump("cargo/postgame_metadata.json", pg)
dump("cargo/scoreboard_games.json", sg)
dump("cargo/scoreboard_players.json", sp)
for name in ["picks_and_bans", "match_schedule_games"]:
    dump(f"cargo/{name}.json", by_game(name))
dump("cargo/match_schedule.json", [r for r in load("match_schedule") if r["MatchId"] == match_id])
dump("cargo/tournaments.json", [r for r in load("tournaments") if r["OverviewPage"] == page])
# A team that renamed since has its page under the new name.
team_pages = teams | {r["Page"].lower() for r in load("team_redirects") if r["AllName"].lower() in teams}
dump("cargo/teams.json", [r for r in load("teams") if r["OverviewPage"].lower() in team_pages])
team_names = teams | {r["Name"].lower() for r in load("teams") if r["OverviewPage"].lower() in team_pages}
dump("cargo/team_renames.json", [r for r in load("team_renames")
                                 if {r["OriginalName"].lower(), r["NewName"].lower()} & team_names])
players = [r for r in load("players") if r["AllName"].lower() in links]
dump("cargo/players.json", players)
pages = {r["OverviewPage"].lower() for r in players}
results = [r for r in load("tournament_results")
           if r["OverviewPage"] == page and r["Team"].lower() in teams]
awards = [r for r in load("awards") if r["OverviewPage"] == page]
tenures = [r for r in load("tenures") if r["Page"].lower() in pages]
dump("cargo/tournament_results.json", results)
dump("cargo/awards.json", awards)
dump("cargo/tenures.json", tenures)
named = teams | {r["Team"].lower() for r in results + awards + tenures if r.get("Team")}
dump("cargo/team_redirects.json",
     [r for r in load("team_redirects") if r["AllName"].lower() in named])
for kind in ["games", "timelines"]:
    os.makedirs(f"{DST}/{kind}", exist_ok=True)
    shutil.copy(f"{SRC}/{kind}/{GAME}.json.gz", f"{DST}/{kind}/{GAME}.json.gz")

match = json.load(gzip.open(f"{SRC}/games/{GAME}.json.gz"))
timeline = json.load(gzip.open(f"{SRC}/timelines/{GAME}.json.gz"))
# Champions played and banned; items in the final inventories and every item bought or sold.
champ_ids = {str(p["championId"]) for p in match["participants"]}
champ_ids |= {str(b["championId"]) for t in match["teams"] for b in t["bans"]}
# match-v4 keeps the stats of a player in an object of their own.
item_ids = {str(p.get("stats", p)[f"item{i}"]) for p in match["participants"] for i in range(7)}
item_ids |= {str(e["itemId"]) for f in timeline["frames"] for e in f["events"]
             if e["type"] in ("ITEM_PURCHASED", "ITEM_SOLD")}
prefix = ".".join(match["gameVersion"].split(".")[:2]) + "."
version = next(v for v in os.listdir(f"{SRC}/ddragon") if v.startswith(prefix))
for lang in ["en_US", "pt_BR"]:
    base = f"{SRC}/ddragon/{version}/{lang}"
    champions = json.load(open(f"{base}/champion.json"))
    champions["data"] = {k: v for k, v in champions["data"].items() if v["key"] in champ_ids}
    dump(f"ddragon/{version}/{lang}/champion.json", champions)
    items = json.load(open(f"{base}/item.json"))
    items["data"] = {k: v for k, v in items["data"].items() if k in item_ids}
    dump(f"ddragon/{version}/{lang}/item.json", items)
    for name in ["runesReforged.json", "summoner.json"]:
        shutil.copy(f"{base}/{name}", f"{DST}/ddragon/{version}/{lang}/{name}")
print("wrote", DST)
