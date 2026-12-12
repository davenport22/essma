# Same Table: first thoughts and open questions

Status: updated after the third discussion on 2026-12-12. Points marked **Decided** are agreed for the first version. Everything else is still open.

## The core idea

- People say when they are free to eat **today**, within a time window, near where they are.
- The app connects two people nearby whose time windows overlap so they can eat together.
- It is **not a dating app**. The point is not to eat alone and maybe have a good conversation.
- Nobody is put into a meal without saying yes.

## Decided for the first version

| # | Topic | Decision |
|---|---|---|
| 4 | Group size | **One-on-one only.** Two people per meal. |
| 1 | Planned or spontaneous | **Planned ahead**, but that can be short notice (for example 1 hour before). Reason: if someone turns up after you have started, you are no longer eating together. |
| 3 | Approval | **You always say yes before anyone joins you.** Joining after the meal has started is an **optional tick box** on the post ("happy for someone to join after I've started, e.g. for coffee"), and those requests also need your yes. |
| 10 | Which meal | **Any time of day.** Lunch is the obvious main case, but breakfast, dinner and late night are allowed. No meal types in the app, just a time window. |
| 6 | Registration | **Everyone needs an account.** Sign in with Apple or Google, plus contact details (at least phone or email). **No ID check**, because it is too much friction. |
| 11 | Business model | **Not now.** |
| – | Time | **You always give a concrete time window** (for example 13:00–14:00), never just "today". |
| 2 | Where you eat | **Always a real place, never just an area** ("near Mariahilfer Straße" is too vague to meet). In mode A the app suggests a few places near both people and you pick one. In mode B the app picks the place. |
| 5 | What you see before yes | Not the district: both people are close by anyway (GPS). You see first name, photo, what they do, topics, the shared time and the suggested place(s) with walking time. Your exact location is never shown. |

## How you find someone: two modes plus joining (Decided)

Both modes start the same way: you set a **time window** today and the app uses your GPS to look **nearby**.

- **A. Suggest someone, I pick the place:** the app suggests one person whose time overlaps. You see the person and **3 places** close to both of you, pick one, and say yes or no.
- **B. Plan it all for me:** the app picks the person **and** the place. You only say yes or no.
- **Joining (tables nearby):** you see people near you who still have a free seat and tap "Ask to join". The other person decides. Someone who has already started can tick "join for coffee OK".

In every case both people say yes before the meal is on.

UI mock-up of this flow (5 phone screens, clickable, kept outside the repo): https://claude.ai/artifact/5a7yoJVywEEJG3yN91enaQ

## Still open

### 7. Keeping it from feeling like dating (marked as important)
Ideas to decide on:
- Profile shows first name, one photo, what you do, and 2–3 conversation topics. No age, no looks.
- Words like "lunch" and "table", never "match" or "date"
- Report button with a "this felt like a date attempt" reason, and removal after repeated reports
- Do we allow filters such as gender? (helps people feel safe, but feels more like dating)

### 8. Chat after both say yes (explained)
This means: once both people have said yes, can they send messages to each other? For example "I'm the one in the red jacket" or "running 5 minutes late".
- a) A short chat that is only open on the day of the meal and closes afterwards
- b) No chat. The app only shows the time, place and the other person's photo.
- c) Only a few ready-made messages ("I'm here", "running 5 min late", "need to cancel")

### 6. Safety (beyond registration)
- Public places only, block and report, a penalty for no-shows. Not yet discussed in detail.

### 9. Who goes first
- One district in Vienna, or one company, campus or co-working space. Not yet discussed.

## Handover
- **Changed in this update:** decided the time window, real places (2), what you see before yes (5), and the two modes plus joining. Added a link to the first UI mock-up.
- **Unresolved:** 7 (not dating, marked important), 8 (chat: the mock-up shows ready-made messages only), the rest of 6 (safety), 9 (who goes first).
- **Outdated:** the README still describes dinner and a single browse flow.
- **Next action (owner: David and co-founder):** review the mock-up and comment on it. Then decide 7 and 8. Claude then updates the README.
