#!/usr/bin/env bash
# Downloads the data of a GitHub Release, checks the SHA-256 and extracts it into raw/ and data/.
# This makes it possible to run the transformation (or use the database directly) without
# Leaguepedia credentials. The replays are not in the Release: the transformation writes them.
#
#   scripts/fetch-data.sh                 # the Release this commit uses (DATA_TAG in the Dockerfile)
#   scripts/fetch-data.sh data-cblol-v1
#
# Optional variables: REPO (owner/name on GitHub; default: the origin remote), BASE_URL (default:
# https://github.com/$REPO/releases/download), DEST (default: current directory). With GH_TOKEN (and
# without BASE_URL), downloads through gh, which also reads Releases of private repositories (the
# CI's case).
set -euo pipefail

DOCKERFILE=$(dirname "$0")/../Dockerfile
PINNED=$(sed -n 's/^ARG DATA_TAG=//p' "$DOCKERFILE")
TAG=${1:-$PINNED}
DEST=${DEST:-.}
USE_GH=false
if [[ -z ${BASE_URL:-} ]]; then
  if [[ -z ${REPO:-} ]]; then
    origin=$(git remote get-url origin)
    REPO=$(sed -E 's#^(https://github\.com/|git@github\.com:)##; s#\.git$##' <<<"$origin")
  fi
  BASE_URL="https://github.com/$REPO/releases/download"
  [[ -n ${GH_TOKEN:-} ]] && USE_GH=true
fi

for tool in curl tar zstd sha256sum; do
  command -v "$tool" >/dev/null || { echo "Missing program: $tool" >&2; exit 1; }
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if $USE_GH; then
  command -v gh >/dev/null || { echo "Missing program: gh (or unset GH_TOKEN)" >&2; exit 1; }
  gh release download "$TAG" --repo "$REPO" --dir "$work"
else
  curl -fsSL "$BASE_URL/$TAG/SHA256SUMS" -o "$work/SHA256SUMS"
  while read -r _ name; do
    echo "Downloading $name"
    curl -fsSL "$BASE_URL/$TAG/$name" -o "$work/$name"
  done < "$work/SHA256SUMS"
fi
(cd "$work" && sha256sum --quiet -c SHA256SUMS)
# The Release's own list says nothing if somebody replaced both: the Dockerfile's hash does.
if [[ $TAG == "$PINNED" ]]; then
  echo "$(sed -n 's/^ARG DATA_SHA256=//p' "$DOCKERFILE")  $work/raw-cblol.tar.zst" | sha256sum --quiet -c -
fi

mkdir -p "$DEST/raw" "$DEST/data"
while read -r _ name; do
  case $name in
    raw-*.tar.zst) zstd -q -d -c "$work/$name" | tar -C "$DEST/raw" -xf - ;;
    # Up to data-cblol-v6 it is called cblolz.duckdb.zst.
    *.duckdb.zst) zstd -q -d -f "$work/$name" -o "$DEST/data/gume.duckdb" ;;
    *) echo "Unexpected file in the release: $name" >&2; exit 1 ;;
  esac
  echo "Extracted $name"
done < "$work/SHA256SUMS"
