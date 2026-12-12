#!/usr/bin/env bash
set -e

LINKS_FILE=__ingest_links.tmp

ts-node -r tsconfig-paths/register \
  --project tsconfig.scripts.json \
  scripts/ingest.ts "$@" -l "$LINKS_FILE" > /dev/null 2>&1

node --disable-warning=ExperimentalWarning scripts/check-links.mjs < "$LINKS_FILE"
rm -f "$LINKS_FILE"
