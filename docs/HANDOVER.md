# Handover: Same Table (solo)

Status: 2026-12-23. Owner: David. This file is the checkpoint for anyone (person or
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

- Not deployed on David's Cloudflare yet: follow [DEPLOY.md](../DEPLOY.md) (owner: David).
- QR code still opens the co-founder's address until regenerated for the new one.
- Repository is public (David's choice, 2026-12-23) before the co-founder agreement exists:
  get that agreement in writing soon, or set the repository to private until it does.
- Not tested on two real phones.
- Imprint and privacy pages (`app/public/imprint.html`, `privacy.html`) still say the app is run
  by "both founders" and have no name, address or email yet. Austrian law requires them
  before a public launch (owner: David).

## Next concrete action

David: create the D1 database and the Pages project as in DEPLOY.md, then send the new
address to Claude to regenerate the QR code and test sign-up, places and a join on the live site.
