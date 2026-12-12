#!/bin/sh
set -eu
out=$(mktemp -d)
node app/build-static.mjs "$out"
printf '%s' '{"version":1,"include":["/api","/api/*"],"exclude":[]}' > "$out/_routes.json"
"${ESBUILD:-esbuild}" app/pages-worker.mjs --bundle --format=esm --platform=browser --outfile="$out/_worker.js"
(cd "$out" && zip -qr "$out.zip" .)
echo "$out.zip"
