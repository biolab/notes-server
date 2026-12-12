#!/usr/bin/env bash
set -e

if [[ $# -gt 1 ]]; then
  echo "Usage: yarn check-links [project]" >&2
  exit 1
fi

ARGS=()
if [[ $# -gt 0 ]]; then
  ARGS=(-p "$1")
fi

LINKS_FILE=__ingest_links.tmp

ts-node -r tsconfig-paths/register \
  --project tsconfig.scripts.json \
  scripts/ingest.ts "${ARGS[@]}" --force -l "$LINKS_FILE" > /dev/null 2>&1

node --disable-warning=ExperimentalWarning scripts/check-links.mjs < "$LINKS_FILE"
rm -f "$LINKS_FILE"
