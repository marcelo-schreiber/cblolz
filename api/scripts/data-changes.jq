# What changed in the data that was already there: anyone can edit Leaguepedia, and every refresh
# downloads its tables again, so an old result may be another one today. Reads two objects, the
# tables before and after ({"scoreboard_games": [rows], ...}), and writes one text line per change,
# the most visible tables first. The rows of new games are left out: the pull request lists them.
#
#   jq -rn --slurpfile before before.json --slurpfile after after.json -f scripts/data-changes.jq

# What tells the rows of a table apart. A table missing here is compared by whole rows.
def keys_of: {
  tournament_results: ["OverviewPage", "Team"],
  tournaments: ["OverviewPage"],
  scoreboard_games: ["GameId"],
  match_schedule: ["MatchId"],
  postgame_metadata: ["GameId", "RiotPlatformGameId"],
  scoreboard_players: ["GameId", "Link"],
  picks_and_bans: ["GameId"],
  awards: ["OverviewPage", "Display", "Player"],
  players: ["AllName"],
  teams: ["OverviewPage"],
  team_renames: ["Date", "OriginalName", "NewName"],
  team_redirects: ["AllName", "Page"],
  match_schedule_games: ["GameId"],
  tenures: ["Page", "Team", "DateJoin"]
};

# Characters that show nothing or turn the text around would hide the change.
def shown: tostring | gsub("[\\p{Cc}\\p{Cf}`]"; "\ufffd") | if length > 80 then .[:80] + "..." else . end;

# Fields the database does not use and that change with every transfer.
def used($table):
  with_entries(select(.key | endswith("__precision") | not))
  | if $table == "players" then del(.Team, .Role, .Residency, .NativeName, .NationalityPrimary) else . end;

def by_key($table):
  (keys_of[$table]) as $keys
  | map(used($table))
  | group_by(if $keys then [.[$keys[]]] else . end)
  | map({key: (.[0] | if $keys then [.[$keys[]] | shown] | join(" | ") else tojson | shown end), value: .})
  | from_entries;

$before[0] as $before | $after[0] as $after
| ($before.scoreboard_games | map({key: .GameId, value: true}) | from_entries) as $games
| ($before.scoreboard_games | map({key: .MatchId, value: true}) | from_entries) as $series
| def old_game:
    if has("GameId") then $games[.GameId // ""] elif has("MatchId") then $series[.MatchId // ""] else true end;
  keys_of as $keys_of
| ($keys_of | keys_unsorted) as $order
| ($order + (($before + $after | keys) - $order))[] as $table
| ($before[$table] // [] | map(select(old_game)) | by_key($table)) as $old
| ($after[$table] // [] | map(select(old_game)) | by_key($table)) as $new
| ($old + $new | keys[]) as $key
| $old[$key] as $was | $new[$key] as $is
| select($was != $is)
| "\($table): \($key): " +
  if $was == null then
    "added " + ([$is[0] | to_entries[] | select(.value != "" and (.key | IN(($keys_of[$table] // [])[]) | not))
      | "\(.key) \(.value | shown)"][:8] | join(", "))
  elif $is == null then "removed"
  elif ($was | length) == 1 and ($is | length) == 1 then
    [($was[0] + $is[0] | keys[]) as $field | select($was[0][$field] != $is[0][$field])
      | "\($field) \($was[0][$field] | shown) -> \($is[0][$field] | shown)"] | join(", ")
  else "\($was | length) rows -> \($is | length) rows, not the same" end
