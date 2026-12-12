# Same Table: first thoughts and open questions

Status: updated after the second discussion on 2026-12-12. Points marked **Decided** are agreed for the first version. Everything else is still open.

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

## Matching or posting: leaning towards simple matching (please confirm)

This was the main question in the discussion: more control (browse posts and choose) or less effort (the app tells you who you are eating with).

The discussion ended with "do the simple one". **Our reading:**
1. You set **when** you are free today (time window) and **where** (area).
2. The app finds **one** person nearby with an overlapping window and suggests: "Anna, 12:30, near Mariahilfer Straße. Lunch together?"
3. **Both** tap yes or no. Only if both say yes is the lunch on.
4. If one says no, the app looks for the next person.

That keeps effort low and still gives each person a yes/no, but no browsing.
Browsing a feed and asking to join (the "I'm in the area and hungry" case) could come later.

**To confirm:** is that what "the simple one" means, or did you mean browsing a list of posts?

## Still open

### 2. Where do you eat?
- a) Each person sets only an area, and the app suggests a restaurant in between
- b) The person who posted names the restaurant
- c) The two people agree on a place in a short chat after both say yes

### 5. Location and privacy
- GPS is used to find people nearby. What does the other person see before both say yes?
- Proposal: only the district or a rough area. The exact place is shown only once both have said yes.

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
- **Changed in this update:** decisions on 1, 3, 4, 6 (registration), 10 and 11 added. "Matching vs. posting" written up as our reading of "the simple one", which still needs confirming.
- **Unresolved:** confirm simple matching; questions 2, 5, 7, 8, 9 and the rest of 6.
- **Outdated:** the README still describes dinner, a fixed restaurant and browsing. Update it once matching is confirmed.
- **Next action (owner: David and co-founder):** confirm the matching reading and decide 2 (where to eat) and 8 (chat). Claude then updates the README and writes the first user flow: set time and area → get a suggestion → both say yes → meet.
