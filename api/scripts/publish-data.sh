#!/usr/bin/env bash
# Publishes what scripts/refresh-data.sh left ready: creates the GitHub Release and opens (or
# updates) the pull request that makes the Dockerfile use it. The Release alone changes nothing on
# the site; merging the pull request does.
#
#   scripts/publish-data.sh [directory]        # default: build/refresh/out
#
# Needs gh with write access. Leaves the current checkout alone: the commit is made in a temporary
# worktree. Optional variables: REPO (owner/name).
set -euo pipefail

OUT=$(realpath "${1:-$(dirname "$0")/../build/refresh/out}")
cd "$(dirname "$0")/.."
BRANCH=data/refresh
RAW=raw-cblol.tar.zst

[[ $(cat "$OUT/status") == ready ]] || { echo "Nothing ready in $OUT" >&2; exit 1; }
tag=$(cat "$OUT/tag")
[[ $tag =~ ^data-cblol-v[0-9]+$ ]] || { echo "Unexpected tag: $tag" >&2; exit 1; }
(cd "$OUT" && sha256sum --quiet -c SHA256SUMS)
sha=$(sha256sum "$OUT/$RAW" | cut -d' ' -f1)
REPO=${REPO:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}

# --head also finds branches of that name in forks: a stranger's pull request is never ours.
open=$(gh pr list --repo "$REPO" --head "$BRANCH" --state open --limit 1000 \
  --json number,isCrossRepository --jq 'map(select(.isCrossRepository | not))[0].number // empty')
# GitHub refuses a text above 65,536 characters.
body=$(mktemp)
shorten() { jq -Rrs 'if length > 60000 then .[:60000] + "\n```\n\nCut here: too long for GitHub." else . end'; }

# An open data PR may hold commits of its own (the site copy for a new tournament): add to it.
base=main
[[ -n $open ]] && base=$BRANCH
git fetch --quiet origin "$base"
tree=$(mktemp -d)
trap 'rm -f "$body"; git worktree remove --force "$tree" 2>/dev/null || true' EXIT
git worktree add --quiet --detach "$tree" FETCH_HEAD

sed -i -E "s/^ARG DATA_TAG=.*/ARG DATA_TAG=$tag/; s/^ARG DATA_SHA256=.*/ARG DATA_SHA256=$sha/" \
  "$tree/api/Dockerfile"
grep -qx "ARG DATA_TAG=$tag" "$tree/api/Dockerfile"
grep -qx "ARG DATA_SHA256=$sha" "$tree/api/Dockerfile"
# Nothing to commit when a run that failed at the Release is run again.
git -C "$tree" diff --quiet || git -C "$tree" commit --quiet -m "feat(data): use $tag" -- api/Dockerfile
commit=$(git -C "$tree" rev-parse HEAD)

# The Release comes last: the next refresh starts from the latest one, so a Release whose pull
# request failed would pass for data already on its way.
if [[ -n $open ]]; then
  git push --quiet origin "$commit:refs/heads/$BRANCH"
  { cat "$OUT/summary.md"; printf '\n---\nEarlier in this pull request:\n\n'
    gh pr view "$open" --repo "$REPO" --json body --jq .body; } | shorten > "$body"
  gh pr edit "$open" --repo "$REPO" --title "feat(data): use $tag" --body-file "$body"
else
  shorten < "$OUT/summary.md" > "$body"
  # Without a pull request, the branch is a leftover of a merged or closed one.
  git push --quiet --force origin "$commit:refs/heads/$BRANCH"
  gh pr create --repo "$REPO" --base main --head "$BRANCH" --title "feat(data): use $tag" \
    --body-file "$body"
fi

# The tag points at the commit that uses it. That commit only changes the Dockerfile: GitHub refuses
# the workflow's token a Release on a commit that changes workflow files.
gh release create "$tag" --repo "$REPO" --target "$commit" \
  --title "Dados do CBLOL ($tag)" --notes-file "$OUT/release-notes.md" \
  "$OUT/$RAW" "$OUT/cblolz.duckdb.zst" "$OUT/SHA256SUMS"
