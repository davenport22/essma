# Handover: Same Table (solo)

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

- Cloudflare (2026-12-23): David connected GitHub `essma` to a Cloudflare **Worker** named `essma`
  (Workers Builds, deploy command `npx wrangler deploy`). Claude added `wrangler.jsonc` (build
  command, assets `_site`, `/api` Worker, D1 `sametable` id 5d203157-457e-425f-8e0f-949a4e29d178).
  Address: https://essma.davenport-agent-marketplace.workers.dev/ ; QR code points there.
  Claude has an API token (Pages Edit, D1 Edit, read for the rest) saved as a network secret
  of the cloud environment "same-table". It cannot change Workers Builds settings, and a
  direct upload from the cloud session fails (the proxy replaces Cloudflare's upload token).
- **Live check (2026-12-23, commit f1d115c, Cloudflare build success):** in a browser as two new
  people near Hauptbahnhof: password sign-up, profile, location, real cafés on the first screen
  (Espresso Joschi, Ringsmuth, Das Lokal im Hof), host opens a seat, guest sees and joins it, both
  see "Table set" with each other's name. QR code decodes to the live address. Test accounts and
  plans were deleted from the live database afterwards (place cache kept).
- Open: a nicer address (own domain, or rename the workers.dev subdomain
  "davenport-agent-marketplace", which other Workers of David share).
- Repository is public (David's choice, 2026-12-23) before the co-founder agreement exists:
  get that agreement in writing soon, or set the repository to private until it does.
- Not tested on two real phones.
- Imprint and privacy pages (`app/public/imprint.html`, `privacy.html`) still say the app is run
  by "both founders" and have no name, address or email yet. Austrian law requires them
  before a public launch (owner: David).

## Next concrete action

David: open https://essma.davenport-agent-marketplace.workers.dev/ on two phones and do one real
meal flow; add the secret `REVIEW_KEY` (Cloudflare → Workers & Pages → essma → Settings →
Variables and Secrets); fill in name, address and email on the imprint and privacy pages.
Then decide on an own domain. Claude (next session): update imprint/privacy text once David
gives the details; connect a custom domain via the API once it is on Cloudflare.
