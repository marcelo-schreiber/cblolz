# The names no table had before, new games included: what a stranger could have written on the wiki
# and would reach the visitors. One line per name, whole. What a reader could not see (invisible
# characters, look-alike spaces) is written as <char N>. Reads the same two objects as
# data-changes.jq.
#
#   jq -rn --slurpfile before before.json --slurpfile after after.json -f scripts/new-names.jq

# The free texts the transform writes to the database.
def fields: {
  tournaments: ["Name", "OverviewPage"],
  match_schedule: ["Tab", "MatchId"],
  scoreboard_games: ["Team1", "Team2", "Patch", "MatchId"],
  scoreboard_players: ["Link"],
  players: ["ID", "Name", "Country", "OverviewPage"],
  teams: ["Name", "OverviewPage", "Short", "Location"],
  team_redirects: ["AllName", "Page"],
  team_renames: ["OriginalName", "NewName"],
  tournament_results: ["Team"],
  awards: ["Display", "Player"],
  tenures: ["Team"]
};

# Some letters (the Hangul fillers) show nothing either.
def shown:
  gsub("(?<c>[^\\p{L}\\p{N} .,:;'’!?()/+&\"@_=#%*\\[\\]{}|$~^-]|[\\x{115F}\\x{1160}\\x{3164}\\x{FFA0}])";
    "<char \(.c | explode[0])>");

def names:
  . as $tables
  | fields | to_entries[] | .key as $table | .value[] as $field
  | $tables[$table][]?[$field] // empty
  # A series id is its page and tab, then numbers.
  | if $field == "MatchId" then sub("_[0-9]+$"; "") else . end
  | select(. != "")
  | {field: "\($table).\($field)", name: .};

([$before[0] | names | {key: .name, value: true}] | from_entries) as $known
| [$after[0] | names | select($known[.name] | not)]
| unique_by(.name) | sort_by(.field, .name)[]
| "\(.field): \(.name | shown)"
