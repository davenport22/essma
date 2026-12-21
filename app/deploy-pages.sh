#!/bin/sh
# Test, package and deploy Same Table to Cloudflare Pages (project same-table, production).
# Needs esbuild (brew install esbuild) and wrangler logged in. Run: sh app/deploy-pages.sh
set -eu
cd "$(dirname "$0")/.."
branch=$(git branch --show-current)
[ "$branch" = main ] || { echo "Deploy from main only (now on ${branch:-a detached HEAD}): production shows what main holds."; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first: only committed code is deployed."; exit 1; }
ahead=$(git rev-list --count origin/main..HEAD 2>/dev/null) || ahead=unknown
[ "$ahead" = 0 ] || echo "Note: main is $ahead commit(s) ahead of origin/main. Deploying anyway; push when the work is done."
node --test 'app/*.test.mjs'
out=$(mktemp -d)
trap 'rm -rf "$out" "$out.zip"' EXIT
sh app/package-pages.sh "$out" >/dev/null
wrangler pages deploy "$out" --project-name "${PAGES_PROJECT:-sametable}" --branch main --no-bundle \
  --commit-hash "$(git rev-parse HEAD)" --commit-message "$(git log -1 --format=%s)"
