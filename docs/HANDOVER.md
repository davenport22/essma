# Handover: Bissn (formerly Same Table, solo)

Status: 2026-12-23, live. Owner: David. This file is the checkpoint for anyone (person or
assistant) continuing the work. Update it at the end of each session.

## Where things stand

- **Repository:** this one (https://github.com/davenport22/essma, public; pushed 2026-12-23). Copied from the shared
  repository JustaRsearchGuy/same-table at 9b75b94 (2026-12-20), all branches.
  History was cleaned for this copy: the co-founder's Cloudflare cache files and David's
  work email address are removed, so commit IDs differ from the shared repository.
- **David continues alone** (decided 2026-12-15). About half of the code is the
  co-founder's (live places, sign-in with passkey/Google, waiting list, Cloudflare setup).
  No licence is set. **Open:** a short written agreement with the co-founder that David may
  keep using and publishing it, now that this repository is public.
- **Changes since the copy (solo):**
  - Matching: the app always picks the café (R7, R10–R12). "Open a seat" still lets the
    host choose. The co-founder's "Who picks the café?" choice (2026-12-20) is removed.
  - Test fix: Node 22 prints an "SQLite is experimental" warning that one error-log test
    counted; ignored so Cloudflare builds (Node 22) pass. 104 tests pass.
  - No links to the co-founder's site; deploy script and guide for an own Cloudflare account.
- **Kept decisions:** R4 same-gender option (David, 2026-12-12). Username + password or
  passkey sign-in; Google and email codes stay off until their secrets exist.
- **Startup council review (2026-12-15):** real need, weak cold start, no revenue yet. Most
  likely money: restaurants (guests at slow hours), then employers/co-working spaces.
  Suggested test: one or two districts, lunch only, fixed days, three partner cafés,
  30 meals, measure no-shows and "would go again".

## Not done / blockers

- **Live (2026-12-23):** https://sametable.pages.dev/ — Cloudflare Pages project `sametable`,
  created by Claude through the API, connected to GitHub `davenport22/essma` (production branch
  `main`, no preview builds), D1 `sametable` (id 5d203157-457e-425f-8e0f-949a4e29d178) bound as `DB`.
  A push to `main` runs the tests and deploys. QR code points there.
- **Live check (2026-12-23, commit 793d3fd):** two new people near Hauptbahnhof in a browser:
  password sign-up, profile, location, real cafés on the first screen, host opens a seat at
  Espresso Joschi, guest joins, both see "Table set" with each other's name. Test data deleted.
- **Redesign (2026-12-23, commit 8ae606b, live):** new design system per David's design-craft
  skill. Tokens at the top of `app/public/style.css` (sage surface, forest green actions, brass only
  for the signature; all text ≥ 6.4:1). Own display font Bricolage Grotesque (OFL). Phones: bottom tab
  bar, dialogs as bottom sheets, "Find company" first on Find a table. Landing: dark hero with a
  ticket preview. Signature: on "Table set" the café name flaps in on a split-flap board, the avatars
  meet and a brass SET stamp lands (~0.6 s, once per meal, none with reduced motion).
  References used: transitions.dev (success-check, tabs-sliding), beUI split-flap (ideas, no code
  copied). Checked locally (13 screens, before/after) and live with two people. Not yet on a real
  phone (safe areas, bottom bar under the home indicator, haptics).
  Two test accounts from the live check remain (annaiz…, bea…) with a confirmed test meal at
  Espresso Joschi today; delete via the review page or the account's "Delete account".
- **Worldwide (2026-12-23, commit 56b5fb7, live):** no Vienna-only area any more. Live places
  load wherever the person is (Overpass, Nominatim). Each person's phone time zone goes with every
  request and is stored (`users[id].tz`; older accounts fall back to Vienna). "Today/tomorrow",
  repeat-match rules and opening hours follow it. Map links use coordinates. Privacy page and data
  export list the time zone. Checked live as new users in New York and Sydney (local time, real cafés).
  Open: the public OpenStreetMap services (Nominatim: max 1 request/s, no heavy use) are fine for a
  test, not for real worldwide traffic; at scale use an own Overpass/Nominatim or a paid places API.
  The imprint still names Austrian law; other countries may need their own legal texts.
  Two more test accounts from this check exist (w…, profile name "Sam").
- **Design A "Invitation" (2026-12-23, live):** playful direction agreed with David. Tokens in
  `app/public/style.css` header: lilac-white surface, plum ink, tomato (primary, landing hero), butter
  (Find company block), mint/lilac tints. One loud block per screen; the paper invitation ticket with
  split-flap board and tomato stamp is the signature. Primary buttons have a tactile bottom edge.
  Structure: install/notification notices only while a plan is active; Find company is one line;
  place details start with walk + "Open then". Contrast: text ≥ 5.2:1 (butter on tomato only for
  large headline). Not yet checked on a real phone. Before/after images were sent to David in chat.
- **Any place to eat (2026-12-23, commit a229ee2, live):** wording says places, not cafés; the landing
  ticket flaps through Kebab Haus, Trattoria, Pho 88, Kaffeehaus, Burger Bar, Taco Loco; the Nominatim
  fallback also searches fast food.
- **Sharing (2026-12-23, commit 38e30c3, live):** "Share this seat" (open seat, primary), "Ask friends
  nearby" (search) and "Share your table" (under the ticket). Uses the phone's share sheet, else copies.
  Text: meal, place, time and the app link; never names or location (test in client.test.mjs).
- **REVIEW_KEY: left out on purpose for now** (David, 2026-12-23: first test whether people use it). Still unset (checked via API 2026-12-23: no env vars on the Pages project). Without it
  https://sametable.pages.dev/review.html (reports, hidden points, closing accounts) refuses every key.
  David sets it himself so the key never passes through chat.
- **Imprint/privacy filled (2026-12-23):** David Schneiderbauer, 1030 Wien, public contact email in imprint.html and privacy.html. Only postcode and city were given; a full street address is usually expected under § 5 ECG, so add it before a wider launch.
- **Startup council + market research (2026-12-23):** [docs/startup-council-2026-12-23.md](startup-council-2026-12-23.md). Verdict: cheap 6-week experiment in one area at weekday lunch; most likely revenue later from coworking spaces, universities and companies.
- **Reddit drafts (2026-12-23):** [docs/reddit-posts.md](reddit-posts.md), DE + EN per subreddit, problem first; Vienna posts say "from January around Schwarzenbergplatz" (no fixed date). Plan: post only in r/wien and r/vienna in early January (David); the other subreddits are a reserve.
- **Go-to-market draft:** [docs/go-to-market.md](go-to-market.md). Core idea: density first (one area,
  weekday lunch, groups open to new contacts, partner places). Phase 0 items for Claude, waiting on
  David's go: share link for an open seat, cookie-free usage counts, notification check.
- **Donations (2026-12-23):** optional Ko-fi link (https://ko-fi.com/davidschneiderbauer) in the
  footer and in Profile → Settings. Plain link, no Ko-fi script; privacy page names Ko-fi. Decided
  with David: stay simple, walking distance in the city only (no rural radius, no "opens at" hint).
- Claude has a Cloudflare API token (Pages Edit, D1 Edit, read otherwise) saved as a network
  secret of the cloud environment "same-table". A direct upload from the cloud session fails
  (its proxy replaces Cloudflare's upload token); deploys go through GitHub.
- Leftover: the Worker `essma` (https://essma.davenport-agent-marketplace.workers.dev/) from a first
  attempt in the dashboard. `wrangler.jsonc` is removed, so it no longer updates. David deletes it:
  Workers & Pages → essma → Settings → Delete (the token may not delete Workers).
- Repository is public (David's choice, 2026-12-23) before the co-founder agreement exists:
  get that agreement in writing soon, or set the repository to private until it does.
- Not tested on two real phones.
- Imprint and privacy pages (`app/public/imprint.html`, `privacy.html`) still say the app is run
  by "both founders" and have no name, address or email yet. Austrian law requires them
  before a public launch (owner: David).

- **Counting per link (2026-12-23):** a link with `?ref=<tag>` (e.g. `?ref=reddit-wien`) is remembered on
  that device; the server adds 1 per day, tag and event to table `counts` (events: `visit`, `signup` = first
  profile, `table` = seat opened, `meal` = table agreed). Totals only, no person, no cookie; visits max 5 per
  address and hour. Without a tag the source is `direct`. Privacy page says so (EN/DE). Read it in Cloudflare →
  D1 → `sametable` → Console: `SELECT * FROM counts ORDER BY day DESC, source, event;`
  (or API action `stats` with REVIEW_KEY, once set). Code: `app/api.mjs` (`sourceOf`, `tally`, `counts`),
  `app/public/app.js` (`source`), test `app/counts.test.mjs`. 108 tests pass.

- **Posted (2026-12-23):** David posted only in r/wien (German text), not in r/vienna. First numbers the
  same day: 6 visits, 1 sign-up (may be David's own test). r/vienna draft (`?ref=reddit-vienna`) still unused.

- **January challenge (2026-12-23):** page https://sametable.pages.dev/challenge ("4 Mittagessen. 4 neue
  Menschen.", stamp card, Tue & Thu 12:15 around Schwarzenbergplatz/Karlsplatz, share button). The time is
  Claude's proposal, easy to change in `app/public/challenge.html` and `flyer.html`. Its "Ich bin dabei" button
  passes the incoming tag on (`?ref=flyer` stays `flyer`, otherwise `challenge`). Link preview image
  `app/public/og-challenge.png`. Print flyer A6: https://sametable.pages.dev/flyer and
  `docs/challenge-flyer-a6.pdf` (QR → `/challenge?ref=flyer`, checked by decoding). Story image 9:16:
  `docs/challenge-story.png`. Source of both images: `og-source.html` was only a scratch file; to redo them,
  rebuild a page with the same markup. In the app, the share dialog and Profile → Settings now have
  "Send the link" (`?ref=friend`) and "Send the January challenge"; the old green QR is now ink-coloured.

- **Renamed to Bissn (2026-12-23, David):** "Same Table" felt generic; "Essma" collides with ESSMA (European
  Stadium and Safety Management Association, own app, likely essma.eu) and ESMA (EU regulator). Web searches found
  no app, place, company or trademark "Bissn"; registers (EUIPO, Austrian Patent Office) and domains (bissn.at /
  .app / .com) and @bissn handles were NOT checked (hosts blocked here) -> David checks. Trademark: file in classes 9
  and 45, not 43 ("Bissn" = a bite, may count as descriptive for food). Slogan "Auf an Bissn?". All app texts,
  manifest, imprint, privacy, challenge, flyer and images now say Bissn; app UI stays English for now (German/Viennese
  UI proposed). Live at https://bissn.pages.dev/ (see next entry).
  Docs (Reddit drafts, council notes) keep the old name as history.

- **New address bissn.pages.dev (2026-12-23):** second Pages project `bissn`, created by Claude through the API:
  same repo `davenport22/essma` (main), same build, same D1 `sametable` bound as `DB`. Every push now deploys both
  projects. `functions/_middleware.js` sends pages on sametable.pages.dev to bissn.pages.dev with a temporary 302
  (path and `?ref=` kept, `/api` not redirected); test `app/moved.test.mjs`. QR codes (`app-qr.svg`, `qr-flyer.svg`),
  flyer, story and link-preview images now show bissn.pages.dev (decoded and checked). Sessions and passkeys are per
  address, so anyone signed in on the old address signs in once more. Later, with an own domain: add it to project
  `bissn`, point the redirect there, and the `sametable` project can be deleted once nobody uses the old address.

- **German with a Viennese tone + English (2026-12-23):** app.js still renders English; `app/public/i18n.js` swaps
  every shown text (text nodes, aria-label/placeholder/title/alt, alert/confirm/prompt, shares, notifications) for
  German from `app/public/de.js` (`DE` exact texts, `DE_PATTERNS` for texts with changing parts). German is the default
  on German-language phones, else English; the choice is saved on the device (footer switch, Profile → Settings →
  "Sprache · Language"). Names, places and typed text stay as written. `<option>`s without value keep their English
  value (the server expects it). Avatar description in German in `ui.js`. Coverage: a scripted walk through all screens
  in German left only names and places in English; `app/i18n.test.mjs` checks language choice, patterns and that every
  server message has a German version. New texts in app.js need a German entry in `de.js`, else they show in English.
  Tone: Viennese in headings, buttons and short notes ("Auf an Bissn, zu zweit.", "Passt, fix!", "Setz di dazu"),
  plain German for errors, account and privacy.

- **Notifications with the app closed (2026-12-25, pull request 1, merged):** `app/push.mjs`, texts in German and
  English, guide for iPhone, Android and computer (`installHelp`). A search that is waiting again finds the next person
  without the app open. After "All good" feedback the app offers the Ko-fi link. Checked: tests (including the
  RFC 8291 example), screens, a push delivered to the service worker in Chromium. **Not** checked: a real push on a phone.
- **Imprint street (2026-12-25):** Ljuba-Welitsch-Promenade, 1030 Wien. David decided to leave out the house number
  (too personal). § 5 ECG usually expects the full address; a business or c/o address would solve both.
- **Same work in the old repository:** draft PR 36 in JustaRsearchGuy/same-table; not needed for Bissn.

- **Pro-quality pass (2026-12-26, Claude, branch `claude/pro-quality-pass`):** David asked for a level a
  professional would be impressed by, in looks, features and the whole flow.
  - Split-flap board rebuilt like a real Solari module (`app.js` `tiles/drumRun/flip/driveBoard`, `.tile` in
    `style.css`): fixed top and bottom halves, a flap that falls forward from the hinge (front = current top half,
    back = next bottom half), letters run in drum order, last flap lands with a small bounce, hinge gap and axle stubs.
    Web Animations API, so DevTools can slow it; checked frame by frame at 2-5% speed (no blank or doubled frames).
  - Stamp: SVG rubber stamp (`stamp()` in `ui.js`) with rough edges and ink gaps from SVG noise, a little different
    every time; rings get more gaps than the lettering. Same look on the challenge stamp card.
  - Avatars: new people start from a random drawing (no beard by default), so two strangers on a ticket never look
    alike; deep skin tones lighter and with catchlights so eyes, brows and glasses stay visible.
  - Find a table: heading asks the question of the hour ("Auf a Mittagessen?"), quick times Gleich / Mittag / Kaffee /
    Abend, place rows with name and button on one line, quiet "Blockieren", empty state invites sharing with someone
    nearby, leaf icon instead of the emoji, in-app footer reduced to one line.
  - Set table: "Teilen" and "In den Kalender" (an .ics file with a reminder 15 minutes before).
  - Suggestion: shows when the other person already said yes (`theyAccepted` in the model, green ring and hint).
  - Second pass after a fresh expert critique: place list in the sheet no longer squashes rows
    (`grid-auto-rows:max-content`), sorted open first then by walk; steps say done / now / next (dark check,
    tomato, outline) without repeating themselves; toasts only where the screen does not already say it (2.8 s);
    ticket stub without a second date; safety hint "Trefft euch im Lokal, nicht vorher"; no "Live" badge on the
    live site; language choice as a segmented control; lighter placeholders; same tab colour for Profil.
  - Live since commit e8150f2 (2026-12-26), cache `bissn-v20`. Screens checked in DE and EN at 390 px and 1280 px.
  - Third pass (same day, David: "fix alles, das nicht geil ist"): "Melden oder blockieren" sheet with three
    reasons and an optional note (model action `report`: a feedback row with code 2-4 for the team, then the same as
    block; review list knows code 4 "Rude or offensive"); quick message "Muss leider absagen" removed (Absagen already
    tells the other person); feedback buttons after a meal now in German; landing hero has "Los geht's" that scrolls
    to sign-up; no "Live" flash in the header while loading; an odd last button in a two-column row spans the row.
  - Not fixable here: ICS on iPhone, haptics, push and the look on real screens need real phones. The English
    profiles seen in screenshots are my test users, not product data.
  - Tests: 123 pass, including new ones for `theyAccepted` and `report`.

## Next concrete action

David: test with two phones, one with Bissn closed.

David: check and buy a Bissn domain (bissn.at/.app/.com) and @bissn handles; delete the Worker `essma`; test one real meal on two phones; in early January post in r/wien and
r/vienna with the tagged links from `docs/reddit-posts.md`, then check `counts` in the D1 console a few days
later. Later: full street address in the imprint, REVIEW_KEY, own domain, agreement with the co-founder.
Claude (next session): read `counts` via the Cloudflare API when David asks; connect a custom domain once bought.

- **January challenge works everywhere (2026-12-25, David):** `challenge.html`, `flyer.html`, the A6 PDF and
  `og-challenge.png` no longer name Vienna, Tue/Thu 12:15 or Schwarzenbergplatz, and no longer promise that
  somebody is there. David is on holiday; the fixed Vienna lunches are added later, when he gives a date.
  `docs/challenge-story.png` still shows the old dates: do not use it until it is redone.
