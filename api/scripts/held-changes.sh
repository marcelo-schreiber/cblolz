#!/usr/bin/env bash
# Prints the changes nobody should publish unread: those to the results, awards, series and games
# (who played and the draft too) of a tournament that ended more than 30 days before the given date. New placings and awards arrive in
# the weeks after a tournament; after that an edit is a rare correction, or vandalism (SC-001).
#
#   scripts/held-changes.sh changes.txt tables-before.json 2026-12-28
#
# changes.txt is scripts/data-changes.jq's. The tournament's end date is read from the tables BEFORE
# the refresh, so an edit cannot reopen an old tournament.
set -euo pipefail

jq -Rr --slurpfile before "$2" --arg today "$3" '
  (($today + "T00:00:00Z" | fromdate) - 30 * 86400 | todate[:10]) as $limit
  | [$before[0].tournaments[] | select((.Date // "") != "" and .Date < $limit) | .OverviewPage
      | "tournaments: \(.): ", "tournament_results: \(.) | ", "awards: \(.) | ",
        "scoreboard_games: \(.)_", "match_schedule: \(.)_",
        "scoreboard_players: \(.)_", "picks_and_bans: \(.)_"] as $closed
  | . as $change
  | select(any($closed[]; . as $start | $change | startswith($start)))' "$1"
