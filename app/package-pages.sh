#!/bin/sh
# Packages the site for Cloudflare Pages: static files, _routes.json and one bundled Worker (_worker.js).
#   sh app/package-pages.sh         prints the path of a zip for a dashboard upload
#   sh app/package-pages.sh <dir>   builds into <dir> (deploy-pages.sh does this and removes it afterwards)
set -eu
# Oldest esbuild this Worker bundle was checked with (2026-12-20).
min=0.28.2
v=$("${ESBUILD:-esbuild}" --version 2>/dev/null) || { echo "esbuild not found: brew install esbuild" >&2; exit 1; }
case $v in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "Can't read the esbuild version ($v)." >&2; exit 1;; esac
if [ "$(printf '%s\n%s\n' "$min" "$v" | sort -V | head -n 1)" != "$min" ]; then
  echo "esbuild $v is older than $min: brew upgrade esbuild" >&2
  exit 1
fi
w=$(wrangler --version 2>/dev/null) || w='not installed'
echo "esbuild $v · wrangler $w" >&2
if [ $# -gt 0 ]; then
  out=$1
else
  out=$(mktemp -d)
  trap 'rm -rf "$out"' EXIT
fi
node app/build-static.mjs "$out" >&2
printf '%s' '{"version":1,"include":["/api","/api/*"],"exclude":[]}' > "$out/_routes.json"
"${ESBUILD:-esbuild}" app/pages-worker.mjs --bundle --format=esm --platform=browser --outfile="$out/_worker.js" --log-level=warning
(cd "$out" && zip -qr "$out.zip" .)
echo "$out.zip"
