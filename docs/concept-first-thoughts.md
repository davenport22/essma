# Same Table: first thoughts and open questions

Status: draft from the discussion on 2026-12-12. Nothing here is decided until it is marked **Decided**.

## The core idea

- People say they are free for lunch **today**, within a time window (for example 12:00–13:30), near where they are.
- The app connects people nearby whose time windows overlap so they can eat together.
- It is **not a dating app**. The point is not to eat alone and maybe meet someone interesting.
- People keep control. Nobody is put into a meal automatically: every lunch needs a "yes" from both sides.

## Two ways to find lunch (both came up in the discussion)

| | A. Matching (the app suggests) | B. Joining (you browse and ask) |
|---|---|---|
| How it works | You post a time window and area. The app suggests someone whose window and area match. | You see lunches posted near you (map or feed) and tap "Ask to join". |
| Good for | Planning ahead ("I'm free at 12 today") | Spontaneous use ("I'm in the 7th district and hungry now") |
| Risk | Not enough people nearby means no suggestions | You have to look yourself, and the feed may be empty |

**Proposal: one building block, two ways to use it.** Everything is a **lunch post**: time window, area, and optionally a restaurant. Others can browse posts and ask to join (B), and the app also suggests good matches as notifications (A). That way the app needs to understand only one thing, and pre-planned and spontaneous both work: a post can start in 3 hours or in 10 minutes.

## Open questions and options

### 1. Pre-planned or spontaneous?
- a) Pre-planned only (post in the morning)
- b) Spontaneous only (now to 60 minutes)
- c) **Both:** any post for later today, plus a "now" filter *(proposal)*

### 2. What does a post contain: area or a specific restaurant?
- a) Area only. The restaurant is agreed after matching (chat, or the app suggests one in the middle).
- b) The restaurant is required, like the README example ("ramen at 7 pm")
- c) **The restaurant is optional.** "I'm going to X at 12:15" or "Free around Mariahilfer Straße 12–13:30". *(proposal)*

### 3. Who has to say yes?
- a) **The poster approves every request; app suggestions need both people to accept** *(proposal)*
- b) The poster can turn on auto-accept ("anyone can join")
- c) No approval: first come, first served (simple, but weaker on safety)

### 4. How many people?
- a) One-on-one only (simplest, but more awkward)
- b) **The poster chooses the number of seats (1–3)** *(proposal, matches the README)*
- c) Open groups

### 5. Location and privacy
- The README says "without sharing live location", but the idea uses GPS. This needs a decision.
- a) GPS is used only to **search** nearby, and other people only ever see the district or an area of about 500 m
- b) Users pick an area or district by hand (no GPS)
- c) **a) plus: the exact restaurant appears only after you have been accepted** *(proposal)*

### 6. Safety and trust
Options, which can be combined:
- Public places only (restaurants, cafés, canteens)
- Check people's identity: phone number (minimum), LinkedIn or work email (stronger), ID (strongest, more friction)
- Block, report, and a strike for no-shows
- Short ratings after lunch ("showed up / felt comfortable"), not shown publicly
- Optional: share the plan with a friend
- Optional: a women-only setting, or a filter for whom you are open to

### 7. Keeping it "not dating"
- A profile that shows first name, one photo, what you do, and 2–3 conversation topics. No age or looks-related fields.
- Wording and design about lunch and conversation, not "match" or "date"
- Question: do we allow filters like gender or age? (useful for safety, but makes it feel more like dating)

### 8. After both say yes
- a) A short chat between the people in the lunch, which closes after the lunch *(proposal)*
- b) Only a meeting point and time, no chat
- c) The app suggests a restaurant in the middle

### 9. Who goes first (getting enough people in one place)
Lunch matching only works when enough people are free in the same place at the same time. Options:
- a) One district in Vienna with many offices (for example the 1st or 3rd district, or around a large employer)
- b) One company, campus, co-working space or university first (closed group, easier to trust)
- c) Open to the whole city from the start (risky: empty map)

### 10. Lunch, dinner or both?
- The README describes dinner. The discussion describes lunch. Proposal: **start with lunch on weekdays** (clear time window, people are already out). Add dinner later.

### 11. Business model (later)
- Free to start, then possibly a company version (employee lunches), restaurant partners, or a paid tier.

## Proposed first test
Pick one district or one company in Vienna. Over two weeks, can people who post a lunch window get at least one accepted lunch on the same day, and do they come back?

## Handover
- **Changed:** first concept notes added (this file). The README is unchanged and still describes dinner with a required restaurant.
- **Unresolved:** questions 1–11 above, especially 2 (area or restaurant), 5 (location and privacy) and 9 (who goes first).
- **Next action (owner: David and co-founder):** decide on questions 2, 3, 5 and 9. Claude then updates the README and writes a first user flow (post → request → accept → chat → lunch).
