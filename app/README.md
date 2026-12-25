# Bissn

Run from the repository root with Node 22.5 or newer (tested on 22 and 26). No package install or credentials required.

```sh
node app/server.mjs
```

Open [Bissn](http://localhost:4173/) in a normal window and
[Same Place](http://localhost:4173/same-place) in a private window.
Use `localhost`, not `127.0.0.1`: browsers refuse passkeys on an IP address.
Start with `LOCAL_MAIL=1 node app/server.mjs` to try email codes; the server prints each code.
Both use the same plate artwork, Vienna cafés and database. The second URL
previews alternate branding only. Use different browser profiles for different people.

1. Make a sample profile and design an avatar in each window.
2. Open a seat in one window and join from the other. Send a quick message.
   Leave both pages visible for refreshes every three seconds.
3. Cancel and try overlapping windows with at least 30 minutes in common.
   Choose a time more than 15 minutes away. Have one person pick a café
   and the other confirm. Both can also delegate the choice to the app.

Run the tests from the root with `node --test 'app/*.test.mjs'`.
The client smoke test uses a small DOM stub. The SQLite test uses an in-memory
database and invokes the HTTP handler without opening a network socket.

## Production

The app runs on Cloudflare Pages (free plan) with a D1 database. Step-by-step setup on your
own Cloudflare account: [DEPLOY.md](../DEPLOY.md). With the Git setup, every push to `main`
deploys by itself after the tests pass.

Visitors can check their area without registering. The browser requests location
only after a tap, rounds the fix and sends it to the API. Only a coarse area goes
to the map service. An anonymous search returns venue information only.
A Bissn account is required to share a seat or plan. The QR code on the start page
(`app-qr.svg`) must point to the live address; regenerate it when the address changes (DEPLOY.md).

`sh app/deploy-pages.sh` is the manual alternative (needs esbuild and `wrangler login`): it
uploads a package to the Pages project named in `PAGES_PROJECT` (default `sametable`).

## Alternative Pages setup with Git integration

Online the app runs on Cloudflare's free plan: Pages serves the site, a Pages Function
(`functions/api.js`) runs the same API as the local server (`app/api.mjs`), and a **D1**
database (Cloudflare's SQLite) keeps accounts, sessions and the shared state. Different
phones see each other. Writes use a version check, so two people can never get the same seat.

One-time setup in the Cloudflare dashboard:
1. Storage & Databases → D1 → Create database, name `same-table`.
2. Workers & Pages → Create → Pages → Connect to Git → this repository, production branch
   `main`, framework preset None, build command
   `node --test 'app/*.test.mjs' && node app/build-static.mjs _site`, build output `_site`.
3. The Pages project → Settings → Bindings → Add → D1 database: variable name `DB`,
   database `same-table`. Then redeploy (Deployments → Retry deployment).
The tables are created on the first request. `.node-version` pins Node 22; a failing test
stops the deploy. No map download happens during the build.

Free-plan limits to watch: 100,000 function requests a day (the open app asks every
3 seconds, so roughly 80 hours of app use a day), D1 5 million rows read and 100,000
written a day. Optional variables: `PASSWORD_ITERATIONS` (default 100000; lower it only if
sign-up fails with a CPU limit error) and `LIVE_PLACES=0`. Email codes need the secrets
`RESEND_API_KEY` and `MAIL_FROM` (for example `Bissn <hello@your-domain>`), which work
only once a domain is verified in Resend. Google sign-in needs `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` from a Google Cloud OAuth client (type web application, redirect URI
`https://<site>/api/google`; add `http://localhost:4173/api/google` to try it locally with the
same variables). Without these secrets the matching buttons stay hidden.

A browser-only demo without a database is still possible: `node app/build-static.mjs out --demo`
(data stays in one browser; two tabs = two people).

## Accounts

Three ways in, each with its own username: **password**, **passkey** or **Google**.
- **Password:** at least 12 characters, PBKDF2-SHA256. Sign in with username or email.
  Ten wrong tries on one typed username or email lock it for 15 minutes, counted the same way
  for names that have no account; one IP address gets at most 30 tries per 15 minutes. Every failure says "Wrong username
  or password." A new password needs the current one or a sign-in in the last 15 minutes, and
  signs out every other device.
- **Passkey:** Face ID, fingerprint or screen lock, synced by iCloud Keychain or Google
  Password Manager. The server checks passkeys itself with WebCrypto (ES256 and RS256, no
  attestation, no package). After a password sign-in the app offers to add one.
  Profile → Sign-in lists each passkey with its device (for example "iPhone · Safari"), date
  added and last use, and can remove it. The last way to sign in cannot be removed. After a
  removal the browser's password manager is told (`signalUnknownCredential`, where supported);
  otherwise people delete it in the phone's Passwords app.
- **Google:** code flow with PKCE, no Google script on our pages. Bissn asks only for
  `openid email`. A Google account with a confirmed email joins an account that already
  confirmed that address; otherwise it gets a new account and a username made from the email.

With email on, sign-up first confirms the address with a 6-digit code (10 minutes, five tries,
one code a minute and five an hour per address and IP address). "Forgot password?" signs in with a code and
then asks for a new password. The code answer never reveals whether an address has an account;
an address with no account gets no mail, and a mail that fails to send looks the same as a sent
one (the server logs the failure without the address). Changing an email that is already set needs a sign-in
in the last 15 minutes or the current password, and the old address gets a notice. Without email
a forgotten password cannot be reset; a passkey added in the profile is the backup.
A session cookie lasts 180 days. Closing an account (R26) signs it out everywhere.
Per IP address, sign-ups are limited to 20 an hour and email codes to 20 an hour (429 "Too many
tries").

Profile → Your data (GDPR Art. 15, 17, 20). **Download my data** (`export`, 10 an hour per
account) saves a JSON file with the account (no password hash, tokens, codes or passkey keys),
profile, location, own meals and messages, feedback given, reports about you (code and date only)
and points; other people appear only by first name. **Delete account** (`delete-account`) needs a
sign-in in the last 15 minutes or the current password. It ends open seats and plans like a
closure (joined seats reopen, partners go back to searching), then erases the profile, location,
sign-in methods, sessions, codes and safety records about the person. Meals shared with someone
stay in the partner's history (up to 30 days) as "Deleted account"; feedback written about someone
else stays without the writer's id. The username and email are free again afterwards.

Passkeys belong to the web address. Moving to an own domain later needs the new address
listed in `/.well-known/webauthn` on the old one (related origins; Chrome 128+, Safari 18+),
or people add a new passkey after signing in with an email code. Known gap: someone whose
account was closed (R26) can sign up again under a new name.

## Live places

Cafés, restaurants and fast-food places around each person load live from OpenStreetMap through the public
Overpass API (`live-places.mjs`): when someone opens the app or shares a location, the
server (or, in the browser demo, the browser) asks for the 2 × 2 km map tiles around them
in one request. Only the tile area is sent, never the exact location. If Overpass has not
answered after 2.5 seconds, OpenStreetMap's Nominatim search starts too and the first usable
answer is shown; a later full Overpass answer is still saved. For a new area the server waits
up to 9 seconds before answering, so the first screen already lists real places. The server caches public map data in separate osm_tiles rows for
seven days. Nominatim-only results count for one hour and never replace a full Overpass tile.
A failed search backs off for 90 seconds. The search lease, the backoff and the Nominatim limit
(one search every 2.3 seconds for the whole app) live in the database, so they hold across
Worker instances. Live search covers the Vienna box only, and one IP address can search
30 times a minute without an account.
No prebuilt venues are served in production. The seed list lives only in tests. Set `LIVE_PLACES=0` to switch live loading off (the tests do).

## Food

Each café shows its OpenStreetMap cuisine ("Japanese") and a 🌱 when OSM marks vegetarian or
vegan food (R40). The profile has optional food preferences (Coffee & cake, Austrian, Italian &
pizza, Asian, Other; default "Anything is fine") and a diet (Anything, Vegetarian, Vegan); at
sign-up they stay folded. They only sort: cafés that suit both people come first, and a search
prefers the partner who shares most food groups. No café or person is ever left out because of
them. The person you meet sees "Likes … · Vegetarian" on your card, and the Find company card
shows your own choice with a Change link. They are part of Download my data.

## Operator review

Online and locally: open `/review.html` and enter the review key. It lists people with
reports or hidden points from the last 30 days and can close an account for good (R26, R29).
Set the key as `REVIEW_KEY` (at least 24 random characters): on Cloudflare under the Pages
project → Settings → Variables and secrets (type Secret), locally as an environment variable.
Without a key the review is switched off. `node app/review.mjs` does the same for the local database.

## Errors

When something breaks in a browser, the app sends a short report: the error message, the file and line,
the page path (never its query) and the browser name; at most 5 different errors per page load, and the
server logs at most 20 an hour per address. When the API itself fails it logs the action name and the error,
never what was sent. Online, both appear in Cloudflare's real-time logs:
`wrangler pages deployment tail --project-name sametable --environment production`. Locally they print in
the server terminal. Nothing is stored.

## Location, offline and updates

- **GPS:** the app needs the real location. Until someone shares it, the home screen only asks
  for it: no seats, no cafés, no posting. After one tap on "Share my location", the app refreshes the position each time it opens (at most every
  5 minutes) and rounds it to about 100 m. After 30 minutes it requires a fresh fix on the next visit unless there is an active meal.
  Phones only allow location on https (Cloudflare) or on the local computer.
- **Offline and install:** `sw.js` keeps a copy of the app, so it opens without network and
  can be installed (PNG icons for Android, apple-touch-icon for iPhone). The API is never cached.
- **Updates:** the app asks the server every 3 seconds while a plan is under way or right after
  a change, otherwise every 15 seconds, never in the background, and at once when it comes back.

- **Notifications (R35):** `push.mjs` sends Web Push alerts, also while the app is closed: someone joined, a suggestion,
  table set, a quick message, a cancellation. German or English per device. No secret to set up: the key pair is made on
  first use and stays in the database (`push_keys`). iPhone needs the app on the home screen; Android and computers do
  not. The "Meal in 15 minutes" note still needs the app open, because Pages has no timer.

## Scope

The local development server is loopback only. Use sample data locally. Sign in with a
password or a passkey (see Accounts). The server stores
the local pilot state in meals.sqlite in the app directory. Set DB to a
separate file or :memory: to change this. The whole state is one transactional
record. Each change prunes it: meals with another person stay 30 days after their end,
everything else 48 hours; points, feedback and reports 30 days; skips reset daily.
Each account can post at most 20 times in 24 hours. There is no automated backup.

Covered from `docs/requirements.md`: profile and avatar builder, editable gender and the "Only people of my gender" option (R4: filters seats, joins and matches),
today or tomorrow windows, walking distance 5–20 min from your location, live venues from
OpenStreetMap with credit, three places near both people for the picker, auto mode
picks the closest, open seats with late join, host can remove a guest, Table set
screen with "Find each other" help (description of the other avatar, show your avatar
full size, map link, six quick messages), hidden points for late cancels, no-shows
and removals, five points in 30 days close the account, blocking, private feedback,
install guide on first start, reminder banner and notifications while the page is open.

When a guest cancels a seat they joined (or their account closes), the seat opens again for
others and the host sees "Your guest cancelled. Your seat is open again."; once the meal has
started, a seat without late join is cancelled instead. Matched plans still cancel for both.

Not yet: email codes in production (they need a domain), Google login in production (needs
the OAuth client), Apple login (R1), the 15-minute reminder with the app closed (R35), email (R37),
full holiday and seasonal hours, pedestrian routing.

## Vienna venues and meal windows

The server and static app share one matching engine. The client rounds coordinates
before sending them. There is no city-centre fallback.
Each person sets a walking limit. For overlapping windows of at least 30 minutes,
the engine keeps venues within both limits, uses the intersection of the windows
for opening hours, then prioritises scheduled-open venues and the shortest maximum
walk. The midpoint breaks ties. The picker sees up to three options and the
automatic flow takes the first. Both must confirm. Open seats keep the posted time
and are checked again at join. Walks are estimates, not pedestrian routes.
During a suggestion each person sees only whether the other's walk is similar, longer or
shorter, never the other person's minutes.
A search stays open until 15 minutes before its start or one hour before its end, whichever
is later. Suggestions start at least 30 minutes ahead when the window allows it. If nobody
answers in time, both searches go back to waiting and that pair is not suggested again that
day (R15). Declining a suggestion you never said yes to costs no point.
"Not this time" is the only way out of a suggestion; after 3 skips a day it ends the
suggestion instead of looking for the next person (R14).
Searches and open tables see each other: while searching, the screen lists open tables
that share at least 30 minutes with the search ("Join instead"), and the start page keeps
its Join buttons. Joining a table ends your own search. A suggestion or a confirmed plan
still blocks joining.

Production queries OpenStreetMap at runtime. Optional local imports and the
browser-only development build are separate from the release package.

To import an existing Geofabrik file offline use
`node app/import-osm.mjs austria-latest.osm.pbf`. The output is app/vienna.json.
There is no bundled venue list. Static hosting serves a snapshot
and does not run the weekly job. The static demo shares data only within one
browser profile. Do not enter real locations on a shared device.

Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under ODbL, via [Geofabrik Austria](https://download.geofabrik.de/europe/austria.html).
The generated venue catalogue is available under ODbL in catalogue.mjs in static
builds. The reader needs a sorted PBF (Geofabrik extracts are; otherwise run `osmium sort`)
with zlib or raw blocks and default offsets, and refuses anything else.
It includes named café, restaurant and canteen nodes and closed ways within
the Vienna bounding box. Way positions use mean vertices. Relations and
non-public access are excluded. Check venue access before leaving.

The Vienna-time parser handles 24/7, weekly day ranges, split and overnight
intervals and days off. It rejects known closures during the meal. Missing
hours and unsupported schedules (for example public holiday exceptions)
are labelled **Check hours**. Never treat a schedule as a live opening guarantee.


## Design

`public/style.css` holds the design system (tokens at the top, contrast figures in comments).
Display font: Bricolage Grotesque (variable weight, Latin subset, `public/display.woff2`), by
Mathieu Triay, SIL Open Font License 1.1, from the npm package `@fontsource-variable/bricolage-grotesque`.
Signature moment: the "Table set" ticket (`tiles()` and `flapIn()` in `public/app.js`), once per meal.
