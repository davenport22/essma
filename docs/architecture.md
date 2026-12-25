# Same Table: technical architecture

Status: built and live, updated 2026-12-23. This describes the app in `app/` as it runs at
[sametable.pages.dev](https://sametable.pages.dev/). Based on [requirements.md](requirements.md)
(R-numbers below). Setup and deployment: [app/README.md](../app/README.md) → Production.

## Constraint: running costs must be zero (except the domain)
Decided 2026-12-12 (R38). Every service runs on a free plan. The only paid item is the domain (about €10–15 per
year). So places come from **OpenStreetMap**, **Sign in with Apple waits** (it needs the paid Apple Developer
Program, $99/year), and **avatars are drawn on the phone** instead of made by a paid AI service.
Free plans change; check the limits again before launch and when usage grows.

## What is built

```
 Phone (PWA)                              Cloudflare (free plan)                    External
 ───────────                              ──────────────────────                    ────────
 index.html + ui.js + app.js   ── GET ──► Pages: static files from app/public
 sw.js (offline shell)
 polling POST /api every 3–15 s ───────►  one Worker: /api, /api/google ──────────► Overpass, Nominatim (OSM places)
                                           │  app/api.mjs + app/model.mjs  ─────────► Google OAuth (optional)
                                           ▼                               ─────────► Resend (email codes, optional)
                                          D1 (SQLite): state, accounts, sessions,
                                          passkeys, codes, map tiles, limits
```

- **Front end:** a plain JavaScript PWA with no framework, no build step and no dependencies: `index.html`,
  `ui.js` (avatar drawing, dialogs), `app.js` (screens and requests), `style.css`, a manifest and a hand-written
  service worker (`sw.js`). The service worker serves the saved copy only when offline and never caches the API.
  After a deploy it takes over at once, and open pages reload into the new version at a calm moment.
  No inline scripts or handlers: the Content Security Policy allows scripts from our own site only.
- **Hosting:** Cloudflare Pages serves the static files. One Worker (`app/pages-worker.mjs`, bundled as
  `_worker.js`) answers `/api` and `/api/google`. `functions/` holds the same handlers for a Git-connected Pages
  project. Locally, `app/server.mjs` runs the same API on Node's built-in SQLite.
- **Data:** one **D1** database (Cloudflare's SQLite). All meal state (seats, searches, suggestions, messages,
  blocks, points, reports) is **one JSON row**. Every change reads it, applies the change in `model.mjs` and writes
  it back with a **version check**; if someone else wrote in between, it tries again. That is how two people can
  never get the same seat (R16–R20). Old meals are trimmed so the row stays small. Accounts, sessions, passkeys,
  email codes, map tiles and rate limits are separate tables.
- **Sign-in, all in our own code (R1):** username and password (PBKDF2 in WebCrypto), **passkeys** (WebAuthn,
  checked with WebCrypto), **Google** (code flow with PKCE, only when its secrets are set) and 6-digit **email codes**
  through Resend once a domain exists. Codes, not login links: on iPhone a link opens in Safari, which does not
  share sign-in with the app on the home screen. Sessions are an HttpOnly cookie. Requests must come from our own
  page with JSON (CSRF guard); sign-in and place lookups are rate-limited per address.
- **Places (R11, R24, R39):** loaded **live from OpenStreetMap** around each person: Overpass for a tile of about
  2 × 2 km, Nominatim as a quick first answer. Tiles are kept 7 days and shared by everyone. Only the tile leaves our
  system, never the person's location. Walking time is estimated from straight-line distance. No weekly map
  download (it can be switched on locally with `OSM_WEEKLY=1`).
- **Location privacy (R6, R33):** the phone sends its position only after a tap; it is rounded to about 100 m on
  the phone and again on the server, and never shown to anyone. Others see walking minutes only.
- **Updates:** the open app asks the server every 3 seconds while a plan is under way and every 15 seconds
  otherwise, never while it is in the background. Notifications are shown by the page while it is open; changes that
  concern the other person also go out as Web Push (`app/push.mjs`, VAPID, encrypted), so they arrive with the app closed.
- **Avatars (R3):** no photo. People pick features in an avatar builder; the app draws its own SVG. Only the
  feature numbers are stored.
- **Safety (R23–R30):** blocks work both ways, hidden points (5 in 30 days close the account), private feedback.
  The team sees reports on `review.html`, protected by `REVIEW_KEY`.

Free-plan limits that matter: 100,000 Worker requests a day (polling is the main cost), D1 5 million rows read and
100,000 written a day, Overpass fair use (about 10,000 requests a day).

## Decided technical questions
1. **Places provider:** OpenStreetMap, because operations must be free. Google stays an option only with budget.
2. **Notification fallback:** email, once there is a domain. No SMS for now.
3. **Search radius:** people choose it (5 / 10 / 15 / 20 min walk).
4. **Answer timeout:** the other person can answer until 15 minutes before the meal starts, and only while the
   place is open then.
5. **First prototype:** the single-file `index.html` prototype was replaced by the app and removed.

## Later options
- **Realtime instead of polling:** when request counts near the free limit, Durable Object WebSockets (Cloudflare)
  or Supabase Realtime.
- **Split the state row** into tables per seat, search and person before real traffic; the single row is simple
  and safe but every change rewrites all of it.
- **Server push (built 2026-12-25, `app/push.mjs`; the timed reminder is still open):** reminders and "Anna said yes" while the app is closed. On iPhone only after
  "Add to home screen" (iOS 16.4 or newer).
- **The first proposal, Supabase:** a React + Vite PWA with a Supabase backend in the EU (Postgres with PostGIS for
  "nearby and free at the same time" in one query, Auth, Realtime, Edge Functions, `pg_cron` for timeouts). Dropped
  for the pilot because one free provider (Cloudflare) with plain JavaScript and SQLite was enough. Supabase Free
  pauses after 7 days without activity and has no automatic backups, so it would also need a daily ping and our own
  backups.
- **Paid places data:** Google Places API (New) has 5,000 free Nearby Search Pro calls a month (needs a billing
  account, a hard daily quota of about 160, and no storing of place data); Foursquare is the cheaper plan B. Both
  only with an explicit decision (R38).
- **Native apps:** better push and background location, but app-store work. The PWA can be wrapped later (for
  example with Capacitor) if iPhone push becomes the bottleneck.
- **Sign in with Apple:** when there is budget for the Apple Developer Program.

## Open technical questions
- Who owns the Cloudflare account and the domain, and under which email?
- Backups of the D1 database (export on a schedule to a private place) before real users rely on it.
