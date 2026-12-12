# Same Table local pilot

Run from the repository root with Node 22.5 or newer (tested on 22 and 26). No package install or credentials required.

```sh
node app/server.mjs
```

Open [Same Table](http://127.0.0.1:4173/) in a normal window and
[Same Place](http://127.0.0.1:4173/same-place) in a private window.
Both use the same plate artwork, Vienna cafés and database. The second URL
previews alternate branding only. Use different browser profiles for different people.

1. Make a sample profile and design an avatar in each window.
2. Open a seat in one window and join from the other. Send a quick message.
   Leave both pages visible for refreshes every three seconds.
3. Cancel and try overlapping windows with at least 30 minutes in common.
   Choose a time more than 15 minutes away. Have one person pick a café
   and the other confirm. Both can also delegate the choice to the app.

Run the tests from the root with `node --test app/app.test.mjs`.
The client smoke test uses a small DOM stub. The SQLite test uses an in-memory
database and invokes the HTTP handler without opening a network socket.

## Online (Cloudflare Pages + D1)

Online the app runs on Cloudflare's free plan: Pages serves the site, a Pages Function
(`functions/api.js`) runs the same API as the local server (`app/api.mjs`), and a **D1**
database (Cloudflare's SQLite) keeps accounts, sessions and the shared state. Different
phones see each other. Writes use a version check, so two people can never get the same seat.

One-time setup in the Cloudflare dashboard:
1. Storage & Databases → D1 → Create database, name `same-table`.
2. Workers & Pages → Create → Pages → Connect to Git → this repository, production branch
   `main`, framework preset None, build command
   `node --test app/app.test.mjs && node app/build-static.mjs _site`, build output `_site`.
3. The Pages project → Settings → Bindings → Add → D1 database: variable name `DB`,
   database `same-table`. Then redeploy (Deployments → Retry deployment).
The tables are created on the first request. `.node-version` pins Node 22; a failing test
stops the deploy. No map download happens during the build.

Free-plan limits to watch: 100,000 function requests a day (the open app asks every
3 seconds, so roughly 80 hours of app use a day), D1 5 million rows read and 100,000
written a day. Optional variables: `PASSWORD_ITERATIONS` (default 100000; lower it only if
sign-up fails with a CPU limit error) and `LIVE_PLACES=0`.

A browser-only demo without a database is still possible: `node app/build-static.mjs out --demo`
(data stays in one browser; two tabs = two people).

## Accounts

Username and password only (no email yet). Passwords are stored as PBKDF2-SHA256 hashes with
a random salt; a session cookie lasts 180 days. Ten wrong passwords lock sign-in for 15 minutes.
A forgotten password cannot be reset: the person creates a new account. Known gap: someone
whose account was closed (R26) can sign up again under a new name.

## Live places

Cafés and restaurants around each person load live from OpenStreetMap through the public
Overpass API (`live-places.mjs`): when someone opens the app or shares a location, the
server (or, in the browser demo, the browser) asks for the 2 × 2 km map tiles around them
in one request. Only the tile area is sent, never the exact location. If Overpass has not
answered after 2.5 seconds, OpenStreetMap's Nominatim search starts too and the first usable
answer is shown (Nominatim results are searched again after a day; a later full Overpass
answer is still saved). For a new area the server waits up to 9 seconds before answering,
so the first screen already lists real places (about 5 seconds when Overpass is down). Tiles are kept in
the state for 7 days and shared by everyone; if Overpass fails, the known places stay and
the next try waits 10 minutes. The built-in cafés and an imported `vienna.json` still work
without network. Set `LIVE_PLACES=0` to switch live loading off (the tests do).

## Operator review

Online and locally: open `/review.html` and enter the review key. It lists people with
reports or hidden points from the last 30 days and can close an account for good (R26, R29).
Set the key as `REVIEW_KEY` (at least 24 random characters): on Cloudflare under the Pages
project → Settings → Variables and secrets (type Secret), locally as an environment variable.
Without a key the review is switched off. `node app/review.mjs` does the same for the local database.

## Location, offline and updates

- **GPS:** the app needs the real location. Until someone shares it, the home screen only asks
  for it: no seats, no cafés, no posting. After one tap on "Share my location", the app refreshes the position each time it opens (at most every
  5 minutes) and only sends it when it moved more than about 200 m. Rounded to about 100 m.
  Phones only allow location on https (Cloudflare) or on the local computer.
- **Offline and install:** `sw.js` keeps a copy of the app, so it opens without network and
  can be installed (PNG icons for Android, apple-touch-icon for iPhone). The API is never cached.
- **Updates:** the app asks the server every 3 seconds while a plan is under way or right after
  a change, otherwise every 15 seconds, never in the background, and at once when it comes back.

## Scope

Loopback only. Keep the server private and use sample data. Sign in with a username and
password (see Accounts). The server stores
the local pilot state in meals.sqlite in the app directory. Set DB to a
separate file or :memory: to change this. The whole state is one transactional
record for small local trials. It has no automated retention or backup.

Covered from `docs/requirements.md`: profile and avatar builder, editable gender and the "Only people of my gender" option (R4: filters seats, joins and matches),
today or tomorrow windows, walking distance 5–20 min from your location or the city
centre (location rounded to about 100 m and never shown), 16 fallback Vienna cafés from
OpenStreetMap with credit, three places near both people for the picker, auto mode
picks the closest, open seats with late join, host can remove a guest, Table set
screen with "Find each other" help (description of the other avatar, show your avatar
full size, map link, six quick messages), hidden points for late cancels, no-shows
and removals, five points in 30 days close the account, blocking, private feedback,
install guide on first start, reminder banner and notifications while the page is open.

Not yet: Google or email login (R1), Web Push in the background (R35), email (R37),
full holiday and seasonal hours, pedestrian routing, production hosting.

## Vienna venues and meal windows

The server and static app share one matching engine. The client rounds coordinates
before sending them. There is no city-centre fallback.
Each person sets a walking limit. For overlapping windows of at least 30 minutes,
the engine keeps venues within both limits, uses the intersection of the windows
for opening hours, then prioritises scheduled-open venues and the shortest maximum
walk. The midpoint breaks ties. The picker sees up to three options and the
automatic flow takes the first. Both must confirm. Open seats keep the posted time
and are checked again at join. Walks are estimates, not pedestrian routes.

The local server and static build automatically download the Geofabrik Austria
extract when app/vienna.json is missing or at least seven days old. Allow 2 GB
of temporary space. A clean Pages build downloads the extract on each build.
The build waits for import. The local server starts immediately with the previous
snapshot or 16 fallback cafés and checks daily in the background. Set
`OSM_WEEKLY=0` for offline builds or local runs using only existing data.
Browsers only receive the Vienna catalogue. No user coordinates go to Geofabrik. A failed
download or import retains the prior catalogue. Confirmed plans retain a snapshot.
For a one-time update before a static build run

```sh
node app/refresh.mjs
node app/build-static.mjs _site
```

To import an existing Geofabrik file offline use
`node app/import-osm.mjs austria-latest.osm.pbf`. The output is app/vienna.json.
Builds without that file use the fallback cafés. Static hosting serves a snapshot
and does not run the weekly job. The static demo shares data only within one
browser profile. Do not enter real locations on a shared device.

Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under ODbL, via [Geofabrik Austria](https://download.geofabrik.de/europe/austria.html).
The generated venue catalogue is available under ODbL in catalogue.mjs in static
builds. The reader targets sorted, zlib or raw PBF blocks with default offsets.
It includes named café, restaurant and canteen nodes and closed ways within
the Vienna bounding box. Way positions use mean vertices. Relations and
non-public access are excluded. Check venue access before leaving.

The Vienna-time parser handles 24/7, weekly day ranges, split and overnight
intervals and days off. It rejects known closures during the meal. Missing
hours and unsupported schedules (for example public holiday exceptions)
are labelled **Check hours**. Never treat a schedule as a live opening guarantee.

## Direct upload

Run `sh app/package-pages.sh` with the installed esbuild on PATH. The zip contains a public
sample at /demo/ with in-memory meals, the app at / and the waitlist page at /waitlist.
The QR code on the start page (`app-qr.svg`) opens the app at https://same-table-90w.pages.dev/.
For this deployment WAITLIST is the D1 binding for signup emails. The pilot uses DB
when configured, otherwise separate tables in WAITLIST. Demo state resets on reload.
