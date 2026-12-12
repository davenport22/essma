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

## Online demo (Cloudflare Pages)

Cloudflare Pages builds the browser-only demo from main on every push (free plan).
There is no server online: the same `model.mjs` runs in the browser and keeps its data in
`localStorage`. All tabs of one browser share it, and each tab is one person, so open two
tabs to try joining or matching. Different phones do not see each other; that needs the
Supabase backend from `docs/architecture.md`.

One-time setup in the Cloudflare dashboard: Workers & Pages → Create → Pages →
Connect to Git → this repository, production branch `main`, framework preset None,
build command `node --test app/app.test.mjs && node app/build-static.mjs _site`,
build output directory `_site`. `.node-version` pins Node 22. A failing test stops the deploy.
Try the build locally with `node app/build-static.mjs _site` and any static file server.

## Live places

Cafés and restaurants around each person load live from OpenStreetMap through the public
Overpass API (`live-places.mjs`): when someone opens the app or shares a location, the
server (or, in the browser demo, the browser) asks for the 2 × 2 km map tiles around them
in one request. Only the tile area is sent, never the exact location. Tiles are kept in
the state for 7 days and shared by everyone; if Overpass fails, the known places stay and
the next try waits 10 minutes. The built-in cafés and an imported `vienna.json` still work
without network. Set `LIVE_PLACES=0` to switch live loading off (the tests do).

## Operator review

`node app/review.mjs` lists people with reports or hidden points.
`node app/review.mjs close <id>` closes an account for good (R26, R29).

## Scope

Loopback only. Keep the server private and use sample data. A browser cookie
identifies a profile for 30 days. Clearing it loses access. The server stores
the local pilot state in meals.sqlite in the app directory. Set DB to a
separate file or :memory: to change this. The whole state is one transactional
record for small local trials. It has no automated retention or backup.

Covered from `docs/requirements.md`: profile and avatar builder, same-gender option,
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
before sending them. Reset to Stephansplatz with **Use city centre instead**.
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
