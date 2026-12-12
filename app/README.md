# Same Table local pilot

Run from the repository root with Node 26.13.1. No package install or credentials required.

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
centre (location rounded to about 100 m and never shown), 16 Vienna cafés from
OpenStreetMap with credit, three places near both people for the picker, auto mode
picks the closest, open seats with late join, host can remove a guest, Table set
screen with "Find each other" help (description of the other avatar, show your avatar
full size, map link, six quick messages), hidden points for late cancels, no-shows
and removals, five points in 30 days close the account, blocking, private feedback,
install guide on first start, reminder banner and notifications while the page is open.

Not yet: Google or email login (R1), Web Push in the background (R35), email (R37),
opening hours (R15), the OpenStreetMap import for all places (R39), production hosting.
