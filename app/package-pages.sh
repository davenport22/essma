#!/bin/sh
set -eu
out=$(mktemp -d)
node app/build-static.mjs "$out"
node app/build-static.mjs "$out/demo" --demo
cp app/showcase.mjs "$out/demo/"
sed 's/src="local.js"/src="showcase.mjs"/' "$out/demo/index.html" > "$out/demo/new.html"
mv "$out/demo/new.html" "$out/demo/index.html"
cat "$out/demo/_headers" > "$out/_headers"
rm "$out/demo/_headers"
printf '%s' '{"version":1,"include":["/api","/api/*"],"exclude":[]}' > "$out/_routes.json"
"${ESBUILD:-esbuild}" app/pages-worker.mjs --bundle --format=esm --platform=browser --outfile="$out/_worker.js"
(cd "$out" && zip -qr "$out.zip" .)
echo "$out.zip"
