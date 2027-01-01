#!/usr/bin/env bash
# Builds the next data Release from the latest one: downloads its snapshot, adds the games
# Leaguepedia has gained since, builds the database (with every cross-check) and packages both.
# Publishes nothing: scripts/publish-data.sh does. The "Data refresh" workflow runs both; they also
# work from this machine if Leaguepedia ever refuses GitHub's servers.
#
#   ./mvnw package -DskipTests && scripts/refresh-data.sh            # only if there are new games
#   scripts/refresh-data.sh --force                                  # also without them (VOD links,
#                                                                    # placings and awards come later)
#
# Leaves in OUT (default: build/refresh/out): status (ready | unchanged | waiting | held) and, when
# ready, tag, SHA256SUMS, the two archives, summary.md (the PR's text), changes.txt (what Leaguepedia
# changed in the data that was already there), new-names.txt and release-notes.md. Exits with 0 for ready and
# unchanged, 3 for waiting (games played that Leaguepedia does not have yet), 4 for held: it changed
# the results of a tournament that ended long ago (scripts/held-changes.sh). held.md then lists the
# changes and gives the code that accepts exactly those: ACCEPT_CHANGES=<code>.
#
# Optional variables: WORK, OUT, REPO (owner/name), JAR, ALLOW_REMOVED=true (go on when games of the
# last Release are gone from Leaguepedia), ACCEPT_CHANGES (above). LEAGUEPEDIA_BOT_USER/PASSWORD from
# the environment or .env.
set -euo pipefail
cd "$(dirname "$0")/.."

FORCE=false
case ${1:-} in
  "") ;;
  --force) FORCE=true ;;
  *) echo "usage: scripts/refresh-data.sh [--force]" >&2; exit 2 ;;
esac
WORK=${WORK:-build/refresh}
OUT=${OUT:-$WORK/out}
for tool in gh jq java zstd; do
  command -v "$tool" >/dev/null || { echo "Missing program: $tool" >&2; exit 1; }
done
JAR=${JAR:-$(ls target/cblolz-*.jar 2>/dev/null | head -n 1)}
[[ -f $JAR ]] || { echo "No jar in target/: run ./mvnw package -DskipTests" >&2; exit 1; }
REPO=${REPO:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}

# The latest Release, not the Dockerfile's: a data PR may still be waiting for its merge.
last=$(gh release list --repo "$REPO" --limit 200 --json tagName --jq '.[].tagName' \
  | sed -n 's/^data-cblol-v\([0-9]\+\)$/\1/p' | sort -n | tail -n 1)
[[ -n $last ]] || { echo "No data-cblol-vN Release in $REPO" >&2; exit 1; }
tag="data-cblol-v$((last + 1))"

# A new directory every time: a leftover snapshot or cached query would pass for today's data.
rm -rf "$WORK/raw" "$WORK/data" "$WORK/cache" "$OUT"
mkdir -p "$WORK" "$OUT"
echo "Starting from data-cblol-v$last"
REPO=$REPO DEST=$WORK scripts/fetch-data.sh "data-cblol-v$last"
raw=$WORK/raw/cblol
games=$raw/cargo/scoreboard_games.json
cp "$games" "$WORK/games-before.json"
cp "$raw/manifest.json" "$WORK/manifest-before.json"
# Every table in one object: {"scoreboard_games": [rows], ...}.
tables() { jq -n 'reduce inputs as $rows ({}; .[input_filename | split("/")[-1] | rtrimstr(".json")] = $rows)' "$raw"/cargo/*.json; }
tables > "$WORK/tables-before.json"

only_new=true
$FORCE && only_new=false
java -jar "$JAR" --spring.profiles.active=ingest --ingest.output-dir="$raw" \
  --ingest.only-if-new-games="$only_new" --leaguepedia.cache-dir="$WORK/cache"

if cmp -s "$raw/manifest.json" "$WORK/manifest-before.json"; then
  echo unchanged > "$OUT/status"
  echo "No new games since data-cblol-v$last: nothing to do"
  exit 0
fi
gaps=$(jq -r '(.incomplete + .missingPages + (.unmatchedGameVersions | map("Data Dragon for " + .)))[]' "$raw/manifest.json")
if [[ -n $gaps ]]; then
  echo waiting > "$OUT/status"
  printf 'Leaguepedia does not have everything yet; try again later:\n%s\n' "$gaps" >&2
  exit 3
fi

# Names from the wiki go in a code block, without the backticks that could close it.
block() { printf '```\n%s\n```\n' "$(tr -d '`' <<<"$1")"; }
# What Leaguepedia changed in the data the last Release already had.
tables > "$WORK/tables-after.json"
jq -rn --slurpfile before "$WORK/tables-before.json" --slurpfile after "$WORK/tables-after.json" \
  -f scripts/data-changes.jq > "$OUT/changes.txt"
number_changed=$(wc -l < "$OUT/changes.txt")
# The names it has now and had nowhere before, those of the new games too.
jq -rn --slurpfile before "$WORK/tables-before.json" --slurpfile after "$WORK/tables-after.json" \
  -f scripts/new-names.jq > "$OUT/new-names.txt"

# Old results do not change by themselves: a person reads those changes before anything is built.
scripts/held-changes.sh "$OUT/changes.txt" "$WORK/tables-before.json" "$(date -u +%F)" > "$WORK/held.txt"
if [[ -s $WORK/held.txt ]]; then
  code=$(sha256sum "$WORK/held.txt" | cut -c1-12)
  if [[ ${ACCEPT_CHANGES:-} != "$code" ]]; then
    echo held > "$OUT/status"
    {
      echo "**Held: Leaguepedia changed the results of tournaments that ended long ago.** Nothing was built or published."
      echo "If all the changes below are right, run it again the same way (with \`force\`, if this run had it) and the code \`$code\` (\`accept-changes\` in the workflow, \`ACCEPT_CHANGES\` here). The code is for these changes only. If not, revert them on Leaguepedia."
      block "$(cat "$WORK/held.txt")"
    } > "$OUT/held.md"
    cat "$OUT/held.md" >&2
    exit 4
  fi
  echo "Changes to old results accepted: $code"
fi

# GameId and what a reader wants to know about it, one line per game.
list_games() {
  jq -r 'sort_by(.DateTimeUTC, .GameId)[]
    | [.GameId, .DateTimeUTC[:10], .OverviewPage, .Team1 + " x " + .Team2] | @tsv' "$1"
}
list_games "$WORK/games-before.json" | cut -f1 | sort > "$WORK/ids-before"
list_games "$games" | cut -f1 | sort > "$WORK/ids-after"
removed=$(comm -23 "$WORK/ids-before" "$WORK/ids-after")
if [[ -n $removed && ${ALLOW_REMOVED:-false} != true ]]; then
  printf 'Games of data-cblol-v%s that Leaguepedia no longer lists (ALLOW_REMOVED=true goes on):\n%s\n' \
    "$last" "$removed" >&2
  exit 1
fi
added=$(list_games "$games" \
  | awk -F'\t' 'NR == FNR { old[$1]; next } !($1 in old) { print $2 "  " $3 "  " $4 }' "$WORK/ids-before" -)
new_pages=$(comm -13 <(jq -r '.[].OverviewPage' "$WORK/games-before.json" | sort -u) \
  <(jq -r '.[].OverviewPage' "$games" | sort -u))

java -jar "$JAR" --spring.profiles.active=transform --transform.raw-dir="$raw" \
  --transform.output="$WORK/data/cblolz.duckdb"
RAW_DIR=$raw DB=$WORK/data/cblolz.duckdb OUT=$OUT scripts/package-data.sh

count=$(jq length "$games")
size=$(du -m --apparent-size "$WORK/data/cblolz.duckdb" | cut -f1)
number_added=$(grep -c . <<<"$added" || true)
{
  echo "New data: \`$tag\`, $count games ($number_added new since \`data-cblol-v$last\`), database $size MB."
  echo
  if [[ -n $new_pages ]]; then
    echo "**First games of a tournament** (listed below). Before merging, update the site copy (title and description in \`web/index.html\`, the line under the title and the FAQ in \`web/src/page/\`), \`README.md\` and \`CLAUDE.md\`. After merging, run the Evals workflow by hand."
    block "$new_pages"
    echo
  fi
  if [[ -s $OUT/new-names.txt ]]; then
    echo "**New names, all of them.** They go as they are to the page and to the assistants of the visitors: each one must be a name, not a sentence or an address."
    # All or none: a list cut short would hide the rest.
    if (($(wc -c < "$OUT/new-names.txt") > 20000)); then
      echo "**Too many to show here: read \`new-names.txt\`, in the \`data\` artifact of the workflow run, before merging.**"
    else
      block "$(cat "$OUT/new-names.txt")"
    fi
    echo
  fi
  if ((number_changed > 0)); then
    echo "**$number_changed changes to data that was already there.** Anyone can edit Leaguepedia: check that they are corrections and not vandalism before merging. Per table, then the first 15 of each (all of them in \`changes.txt\`, in the \`data\` artifact of the workflow run):"
    block "$(cut -d: -f1 "$OUT/changes.txt" | uniq -c)"
    block "$(awk -F: '++seen[$1] <= 15' "$OUT/changes.txt" | cut -c1-240)"
    echo
  fi
  if [[ -n $added ]]; then echo "Games added:"; block "$added"; echo; fi
  if [[ -n $removed ]]; then echo "Games removed:"; block "$removed"; echo; fi
  echo "To merge: approve the CI run (GitHub holds it on a pull request opened by a workflow), wait for it, merge. The site only changes then."
} > "$OUT/summary.md"
{
  echo "Dados do CBLOL até $(jq -r '.fetchedAt[:10]' "$raw/manifest.json"): $count jogos. Torneios:"
  echo
  jq -r '.[].OverviewPage' "$games" | sort | uniq -c | sed -E 's/^ *([0-9]+) (.*)$/- \2: \1 jogos/'
  echo
  echo "Para baixar e conferir: \`scripts/fetch-data.sh $tag\`. Gerado com \`scripts/refresh-data.sh\` (commit $(git rev-parse --short HEAD))."
  echo
  echo "**Licença dos dados:** CC BY-SA 3.0, derivados do [Leaguepedia](https://lol.fandom.com). Nomes de campeões e itens: Data Dragon (Riot Games). cblolz isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties."
} > "$OUT/release-notes.md"
echo "$tag" > "$OUT/tag"
echo ready > "$OUT/status"
echo "Ready: $tag in $OUT"
cat "$OUT/summary.md"
