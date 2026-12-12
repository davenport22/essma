#!/bin/sh
# Test, package and deploy Same Table to Cloudflare Pages (project same-table, production).
# Needs esbuild (brew install esbuild) and wrangler logged in. Run: sh app/deploy-pages.sh
set -eu
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first: only committed code is deployed."; exit 1; }
node --test app/app.test.mjs
zip=$(sh app/package-pages.sh | tail -n 1)
wrangler pages deploy "${zip%.zip}" --project-name same-table --branch main --no-bundle \
  --commit-hash "$(git rev-parse HEAD)" --commit-message "$(git log -1 --format=%s)"
