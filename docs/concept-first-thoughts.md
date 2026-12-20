# Same Table: concept, decisions and open questions

Status: updated after the eighth discussion on 2026-12-12. Points under **Decided** are agreed for the first version.

## The core idea

- People say when they are free to eat (today or tomorrow), within a time window, near where they are.
- The app connects two people nearby whose time windows overlap so they can eat together at a real place.
- It is **not a dating app**. The point is not to eat alone and maybe have a good conversation.

UI mock-up (5 phone screens, clickable, kept outside the repo): https://claude.ai/artifact/5a7yoJVywEEJG3yN91enaQ

## Decided

### Basics
- **One-on-one only.** Two people per meal.
- **Any time of day.** Lunch is the main case, but breakfast, dinner and late night are allowed.
- **Today or tomorrow.** You can post for today or tomorrow, nothing further ahead.
- **Always a concrete time window** (for example 13:00–14:00).
- **Always a real public place** (restaurant, café, canteen), never just an area.
- **Available everywhere** from the start. No launch city, district or company.
- **Business model:** not now.

### How you find someone
Both start the same way: you set a time window and the app uses your GPS to look nearby.
- **"I pick the place"** or **"Plan it for me"**: this is just each person's answer to "do I want to choose the place?"
- **Exactly one person picks the place; the other says yes or no to a finished plan.** Who picks:

  | You | The other person | Who picks |
  |---|---|---|
  | I pick | Plan it for me | You |
  | Plan it for me | I pick | The other person |
  | I pick | I pick | Whoever posted first |
  | Plan it for me | Plan it for me | The app |

- **Order:** the picker sees the person and 3 places nearby, picks one and says yes. Only then does the other person get the finished plan and say yes or no. Meanwhile the picker sees "Waiting for Anna". If the other says no, the picker gets the next suggestion, and the "no" counts toward the skips of the person who said it.
- When the app picks (both chose "plan it for me"), both get the finished plan and both must say yes.
- **Joining (tables nearby):** you see people near you with a free seat and tap **"Join"**. **No approval from the host**: posting an open table already counts as the yes. *(This replaces the earlier decision that the host approves every request: too much friction.)* Someone who has already started can tick "join for coffee OK".
- **First come, first served:** a post is for one other person. The first person who joins gets the seat and the post disappears for everyone else.
- **Host can remove the person who joined** (plans change, changed their mind), but **this gives the host a point**, so it can't be done often.
- **Saying no:** "No, next one" is limited to **2–3 times per day**.
- **Pre-planned, not a surprise:** a post can be short notice (e.g. 1 hour before), but nobody should turn up unannounced in the middle of a meal unless the host ticked "join for coffee OK".

### What you see of the other person
- First name, a self-designed avatar (see below), what they do, 2–3 conversation topics. **No age, nothing about looks.**
- The shared time and the place with walking time. **Never their exact location.**

### Avatars instead of photos (Decided)
- **No photos.** Each user designs a simple, child-like avatar on the phone: hair style and colour, skin tone, glasses, beard, top colour.
- Others see only the avatar: enough to spot you at the restaurant. Fits "not dating".

### Not dating
- Profile as above. Wording is "lunch" and "table", never "match" or "date".
- Report reason "this felt like a date attempt"; repeated reports lead to removal.
- **Same-gender option:** you can choose to meet only people of your own gender (e.g. women-only for women). **Gender is self-declared** in the profile, no ID check.

### After both say yes
- **No free chat.** Only ready-made messages: "I'm here", "Running 5 min late", "Got a table inside", "Need to cancel". (As in the mock-up.)

### Registration and safety
- Account required: sign in with Apple or Google plus contact details. **No ID check.**
- Public places only. Block and report.
- **No visible ratings** (not like Uber's 4.7 stars). Nobody rates people.
- **Points:** a hidden point for a no-show, for **cancelling less than 30 minutes before**, and for a host removing someone who joined. Other users never see points.
- **Ban:** **5 points within 30 days removes the account for good.** There is no unlock. *(Replaces the earlier idea of unlocking by sending an explanation.)*
- **Blocking works both ways:** people you blocked never see your posts, and you never see theirs.
- **Private feedback after the meal:** after each meal you can tell us privately if the other person was weird or made you uncomfortable. This is not a rating and the other person never sees it. We use it to flag people internally.
- **Who reviews flags and reports:** we, the operator of the app. An agent from our team looks at each flag or report and decides whether the account is removed.

## Empty map (Decided)
If nobody near you has posted, the app does not just show an empty list. It encourages you to act: "Nobody near you yet. Be the first: post your free time." and takes you straight to posting.

## Still open
- Nothing from the concept questions. Next is deciding what to build first.

## Outdated
- Nothing. README updated to match (PR #4).

## Handover
- **Changed in this update (2026-12-12):** the co-founder's local pilot (`app/`, branch feat/meal-planner) was checked against `docs/requirements.md` and extended, keeping its design. Fixed: a new person could not sign up while a seat was open. Added: walking distance and location, 16 Vienna places from OpenStreetMap with credit, three places near both people, host removes a guest, hidden points and the 5-in-30-days lock, operator review script, install guide and notifications while the page is open, and a bigger "Find each other" help on the Table set screen. 12 tests pass. See `app/README.md`.
- **Online (decided 2026-12-12): Cloudflare Pages**, not GitHub Pages. Cloudflare builds the browser-only demo from main (tests run first). Setup steps are in `app/README.md`. Until it is connected, the demo runs as a private Claude page: https://claude.ai/artifact/KyDYrhF5SY4SQGM4tiz1z3 (published 2026-12-12, from commit 2dcb038).
- **Blocker:** someone with access to the GitHub account JustaRsearchGuy must connect the repository in the Cloudflare dashboard (one-time, free).
- **Code sync (2026-12-12):** `feat/vienna-venue-matching` (2785ea0, OSM import, shared walks, meal hours) was merged into main together with the Cloudflare setup (PR #22, 17 tests pass). Working rule while two people code: pull main before starting, keep one feature branch each, open a PR to main, and merge main into your branch before pushing if main moved.
- **Live places and design (2026-12-12):** green design of the pilot confirmed (ui-design.md updated). Places now load live for the area around each user from OpenStreetMap (Overpass API, coarse tiles, cached 7 days), see `app/README.md` → Live places. Not checked against the real Overpass service from the build environment (blocked there; mirrors were down) — tested with a simulated reply. The co-founder connects Cloudflare Pages.
- **Accounts and database (2026-12-12):** sign-up with username and password, no reset (R1 changed). Online the app runs on Cloudflare Pages + Functions + D1 (architecture.md updated); the Austria map download is switched off, places load live. Directions open Google Maps. Setup: `app/README.md` → Online. Not yet run on real Cloudflare (tested with a D1 stand-in).
- **Review, GPS, offline (2026-12-12):** team review page `/review.html` works online (needs `REVIEW_KEY` on Cloudflare); GPS position refreshes automatically after the first tap; service worker and PNG icons for offline and install; polling 3 s during a plan, 15 s otherwise. Tested in a browser with a simulated position, not yet on a phone.
- **Fixes after first test (2026-12-12):** home screen stays reachable with a plan (it used to jump back to My table on every refresh); clearer "Find someone" buttons and waiting screen with "Pick a café now instead"; place search falls back to Nominatim when Overpass is busy. Checked with real OpenStreetMap data (79 places near Hauptbahnhof).
- **Real location only, simpler start (2026-12-12):** the Stephansplatz fallback is gone. Without a shared GPS position the home screen only asks "Where are you?"; no seats, cafés or posting until then (server enforces it too). The install guide no longer pops up over the profile form. Checked in a browser on the local server with real OpenStreetMap places: location blocked → only the location screen; open a seat → second person joins → both see Table set; "Find someone" → both get the same suggestion → both say yes → Table set. 25 tests pass.
- **Live site checked (2026-12-12, 16:00):** https://same-table-90w.pages.dev/ is up, but it serves the browser-only demo built from commit 2785ea0 (old, with the Stephansplatz fallback), not main (c7bc92e). `/api` answers 405, so no database: accounts and seats stay in each browser and two phones cannot see each other. Fix in Cloudflare: production branch `main`, build command `node --test app/app.test.mjs && node app/build-static.mjs _site` (no `--demo`), output `_site`, D1 binding `DB`, secret `REVIEW_KEY`, then redeploy (`app/README.md` → Online).
- **Live site works (2026-12-12, ~16:45):** https://same-table-90w.pages.dev/ now serves main (0871458) with the API and D1 ("Vienna · Pilot"; demo at `/demo/`). Tested in a browser as two new people near Hauptbahnhof: sign-up, location screen, real places from OpenStreetMap, open seat → second person joins → both see Table set, sign-in on a new device restores the account. Two test accounts (anna…/mia… with a plan today 16:45–17:45 at Café Goldegg) remain in the live database; close them via the review page if wanted. Deploy is a dashboard upload (`app/package-pages.sh`), so a push to main does not go live by itself.
- **R4 decided (David, 2026-12-12):** keep the same-gender option as written. Restored in PR #33 (model, screen, tests, requirements.md) after 1735e31 had removed it. Same PR: the first screen lists real places (a new area loads before answering, up to 9 s), the start-page QR code opens https://same-table-90w.pages.dev/, and no "pilot" wording in the app. 33 tests pass; checked in a browser on the local server.
- **Sign-in, feedback and sharing (2026-12-12, evening, deployed):** sign-in screens like a standard account page: username or email + password, passkey, Google (R1). Passkeys are listed in the profile and can be removed (never the last way in). Google stays hidden until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; email codes ("Forgot password?", email confirmation at sign-up) stay off until there is a domain and `RESEND_API_KEY` + `MAIL_FROM`. A green message confirms each action ("Table created"), the open seat shows both seats and three steps with icons, a blinking green dot shows the location is on, the logo goes home, the QR code enlarges on tap and shows on every page, avatars can have stubble. The waiting list is retired: page, `/api/waitlist` and its table removed (the D1 database keeps its name `same-table-waitlist`). Deploy is one command, `sh app/deploy-pages.sh`. Passkey added on a real phone by the owner; 36 tests pass. Backups before each schema change in `~/d1-backups/` on the owner's Mac.
- **Review, hardening and first real test (2026-12-20, deployed):** technical review fixed (rate limits, no account enumeration, sessions end on password change, state pruning, R15 rematch, Vienna-only places with shared Nominatim limit). Google Maps links open the exact café. Privacy and Impressum pages (EN + DE; operator details still to add), error log in Cloudflare, "Download my data" and "Delete account" in Profile, a guest cancelling reopens the seat. First live test (owner + Reni): searches and open tables could not see each other, the suggestion screen was confusing. Fixed: "Not this time" as the only way out, "Reni is choosing a café", searches list open tables with "Join instead", Join works while searching. New layout: When & where bar, "Find company", "Tables & cafés nearby"; landing page with "How it works" and passkey sign-up by default. Backlog in `requirements.md`. 95 tests pass.
- **Unresolved:** OpenStreetMap only, or Google Nearby Search Pro with a hard quota first? Whether the pilot is rebuilt on the planned stack (React, Supabase, Cloudflare) or extended. Own domain (needed for email codes; buying one before many passkeys exist avoids moving them). Background push (R35) and opening hours (R15) are still missing.
- **Next action (owner):** sign out and back in with the passkey on the phone; create the Google OAuth client (secrets listed in `app/README.md`, free-plan paragraph) if Google sign-in is wanted; decide on a domain. Test a join with two real phones near each other.
