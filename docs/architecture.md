# Same Table: technical architecture (proposal)

Status: proposal, 2026-12-12. Not decided yet; the answers to the first open questions are below. The app itself will be built in another environment; this repo keeps the documentation. Based on [requirements.md](requirements.md) (R-numbers below). Constraint: the app is a **PWA** (installable web app, no app store).

## Recommendation in one line
A mobile-first **React + Vite PWA** on a **Supabase backend in the EU** (Postgres with PostGIS, Auth, Realtime, Storage, Edge Functions), with **Web Push** for notifications, a **places API** for restaurants, and **drawn avatars rendered as SVG** from attributes a vision model reads from the photo.

## Why this shape
- The hard parts are **"who is nearby and free at the same time"** (geo + time overlap) and **"first person wins the seat"** (no double booking). Both are database problems; Postgres with PostGIS does them in one query and one transaction.
- A managed backend means a small team ships auth, database, realtime and storage without running servers.
- EU hosting keeps location and personal data in the EU (GDPR).

## Components

```
 Phone (PWA)                          Supabase (EU region)                    External
 ───────────                          ────────────────────                    ────────
 React + Vite + TypeScript   ───────► Auth (Apple, Google)
 Service worker (Workbox)    ◄──────► Postgres + PostGIS  ◄── pg_cron jobs
 Web Push subscription       ◄─────── Realtime (match / join updates)
 Geolocation (search only)   ───────► Edge Functions ───────────────────────► Places API (restaurants)
                                       │                ───────────────────────► Vision model (avatar attributes)
                                       │                ───────────────────────► Web Push services (Apple, Google, Mozilla)
                                      Storage (temporary photo, deleted after avatar)
 Admin web app (internal)    ───────► same database (moderation queue)
```

### 1. Frontend (the PWA)
- **React + Vite + TypeScript**, `vite-plugin-pwa` (Workbox) for the service worker, manifest and offline shell. Tailwind for the design tokens in [ui-design.md](ui-design.md); Motion only for the "Table set" moment.
- Mobile-native basics from the design doc (safe areas, 16 px inputs, `100dvh`, no tap flash).
- Hosting: any static host with an EU edge (Vercel, Netlify or Cloudflare Pages).
- **Important PWA limit on iPhone:** push notifications only work once the app is **added to the home screen** (iOS 16.4 or newer). Onboarding must explain how to install it (R34–R36); otherwise they never hear "Anna said yes". Fallback: email once there is a domain (R37); no SMS for now.

### 2. Auth and profiles (R1–R4)
- Supabase Auth with **Sign in with Apple** and **Google**. Contact email comes from the provider; phone optional.
- `profiles` table: first name, job, topics, self-declared gender, same-gender preference, avatar attributes. Row-level security so users only read the public fields of others.

### 3. Posting and matching (R5–R15)
- `posts` table: user, `time_window` as a **tstzrange**, coarse location as PostGIS `geography(Point)`, mode (I pick / plan for me), status, `allow_late_join`.
- **Location privacy (R6, R33):** the phone sends its position only when posting or searching; the server stores it **rounded to ~100–200 m** and never returns coordinates to other users, only walking minutes.
- **Matching query:** posts within ~800 m (`ST_DWithin`) whose windows overlap (`&&` on tstzrange), not blocked either way, same-gender rule respected, not already skipped by this user today. Runs in a Postgres function when a post is created, plus a `pg_cron` sweep every minute for open posts.
- **Suggestion state machine:** `suggested → picker_yes → confirmed`, or `→ declined / expired`. Skips counted per user per day (max 3, R14). Answer timeout (R15, still open) is just a column plus the cron sweep.
- **Who picks (R10)** is a small pure function on both modes and post timestamps, easy to unit-test.

### 4. Joining free seats (R16–R20)
- "Join" calls one database function that, inside a transaction, **locks the post row** and only succeeds if the seat is still free (or uses a unique constraint on `post_id` in `bookings`). First come, first served without double bookings.
- Realtime channel removes the post from everyone else's list instantly.

### 5. Places (R11, R24)
- Edge Function calls a places API (**Google Places API (New)** for quality in Vienna, or **Foursquare** as a cheaper alternative) with type filters for restaurants, cafés, canteens and opening hours at the chosen time.
- Pick 3 places near the **midpoint** of both people. Walking time estimated from straight-line distance (~80 m/min) to save cost; real routing later if needed.
- Cache results per area and hour to keep API costs low.

### 6. Notifications
- **Web Push (VAPID)** sent from Edge Functions: new suggestion, "Anna said yes", "someone joined your table", reminder 30 min before.
- Realtime updates while the app is open; push when it is closed.

### 7. Drawn avatars (R3)
- **Recommended:** a vision model reads simple attributes from the uploaded photo (hair style and colour, skin tone, glasses, beard), the app renders **its own SVG drawing** from them (like the mock-up), and the user can adjust it.
- The **photo is deleted immediately** after the attributes are read; only the attributes are stored.
- Why not generate an image with an image model: more expensive, less consistent, harder to keep "child-like and simple", and it keeps a derivative of the real face.

### 8. Safety, points and moderation (R23–R30)
- `points` table with timestamp and reason. A database trigger checks "5 points within 30 days" and **disables the account** (R26).
- `blocks` table (both directions filtered in every query, R27).
- `reports` table for post-meal feedback (R28). An **internal admin web app** (or Supabase dashboard at first) shows the moderation queue to an agent of the operator (R29); an LLM can pre-sort reports by urgency, a person decides.

### 9. Data protection
- EU region only. Minimal data: no exact location stored, no photo stored, no age.
- Data processing agreements with Supabase, the places provider and the vision provider. Privacy policy and deletion on request.

### Places: cost and fallbacks (checked 2026-12-12, verify before signing up)
| Option | Free | After that | Notes |
|---|---|---|---|
| **Google Places API (New)**, Nearby Search Pro | 5,000 calls per month (since March 2025, replaces the old $200 credit) | about $32 per 1,000 calls at first | Best data and opening hours. Needs a billing account. User search areas go to Google. |
| **Foursquare Places API** | about 10,000 Pro calls per month (sources differ) | about $15 per 1,000 (third-party listing) | Good restaurant coverage; plan B. |
| **OpenStreetMap**, imported into our own Postgres (Geofabrik extract for Austria, updated weekly) | free, no per-call cost | none (only our database) | Fits PostGIS directly; no user data leaves our system. Opening hours less complete; needs "© OpenStreetMap contributors" attribution. Don't use the public Overpass servers for live traffic. |

**Plan:** start with Google inside the free 5,000 calls, cache results per area and hour (one call serves many suggestions in the same area). If it gets expensive, switch to OpenStreetMap in our own database; Foursquare as a middle option.

## Data model (first draft)
`profiles`, `posts`, `suggestions`, `bookings`, `messages` (only the ready-made message codes), `points`, `blocks`, `reports`, `push_subscriptions`, `places_cache`.

## Alternatives considered
| Option | Why not (for now) |
|---|---|
| Firebase | Good realtime and auth, but geo + time-overlap queries and "first wins" transactions are clumsier than in Postgres; data model less relational. |
| Own backend (Node/NestJS + Postgres on a VM) | Full control, but more to build and run for a small team. Possible later; Supabase is plain Postgres, so moving is realistic. |
| Next.js instead of Vite | Server rendering brings little for a logged-in app; Vite keeps the PWA simpler. Next.js is fine if the team already knows it. |
| Native apps | Better push and background location, but app-store work; the decision is PWA. Can wrap later (e.g. Capacitor) if iPhone push becomes the bottleneck. |

## Decided technical questions
1. **Places provider:** try **Google Places API (New)** first.
2. **Notification fallback:** **email, once there is a domain.** No SMS for now.
3. **Search radius:** **people can change it** (5 / 10 / 15 / 20 min walk).
4. **Answer timeout:** the other person can answer **until 15 minutes before the meal starts**, and only while the place is open then. Implemented as an `expires_at` column checked by the `pg_cron` sweep.
5. **`index.html` prototype:** will be **replaced** by the app, which is built in another environment.

## Open technical questions
- Who sets up the Supabase project and Google Places API key, and under which account?
