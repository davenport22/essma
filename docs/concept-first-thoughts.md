# Same Table: concept, decisions and open questions

Status: updated after the fourth discussion on 2026-12-12. Points under **Decided** are agreed for the first version.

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
- **A. Suggest someone:** the app suggests one person whose time overlaps. **The person who posted first picks the place**; the other person sees it and only says yes or no. *(Solves "what if both pick a different place".)*
- **B. Plan it all for me:** the app picks the person and the place. Both say yes or no.
- **Joining (tables nearby):** you see people near you with a free seat and tap **"Join"**. **No approval from the host**: posting an open table already counts as the yes. *(This replaces the earlier decision that the host approves every request: too much friction.)* Someone who has already started can tick "join for coffee OK".
- **Saying no:** "No, next one" is limited to **2–3 times per day**.
- **Pre-planned, not a surprise:** a post can be short notice (e.g. 1 hour before), but nobody should turn up unannounced in the middle of a meal unless the host ticked "join for coffee OK".

### What you see of the other person
- First name, one photo, what they do, 2–3 conversation topics. **No age, nothing about looks.**
- The shared time and the place with walking time. **Never their exact location.**

### Not dating
- Profile as above. Wording is "lunch" and "table", never "match" or "date".
- Report reason "this felt like a date attempt"; repeated reports lead to removal.
- **Same-gender option:** you can choose to meet only people of your own gender (e.g. women-only for women).

### After both say yes
- **No free chat.** Only ready-made messages: "I'm here", "Running 5 min late", "Got a table inside", "Need to cancel". (As in the mock-up.)

### Registration and safety
- Account required: sign in with Apple or Google plus contact details. **No ID check.**
- Public places only. Block and report.
- **No visible ratings** (not like Uber's 4.7 stars). Nobody rates people.
- **No-shows:** each no-show gives a hidden point. After **5 points within a set period**, the person is **flagged internally**. Other users never see points or flags.

## Still open
1. **No-shows in detail:** how long is the period for the 5 points (a month? three months?), and what happens when someone is flagged (shown less, paused for a while, removed)? Does a late cancellation count?
2. **Joining without approval:** can the host still remove someone who joined, before the meal (e.g. a person they blocked before)? Blocked people should at least never see your table.
3. **Same-gender option:** how do we know someone's gender without an ID check? (Self-declared in the profile, plus reports.)
4. **Empty map:** with no launch area, the first users may find nobody nearby. What does the app show then? (For example "Nobody near you yet. We'll notify you when someone posts.")
5. **Reference:** look at the Too Good To Go app together (David to show), as a model for the feel and flow.

## Outdated
- The README still describes dinner and a single browse flow. Update it next.

## Handover
- **Changed in this update:** decided profile, same-gender option, ready-made messages only, safety and no-show points, no launch area, the poster picks the place, limit of 2–3 "no"s per day, today or tomorrow, and joining without host approval (replaces the earlier approval rule).
- **Unresolved:** the five points under "Still open".
- **Next action:** Claude updates the README and the mock-up to these decisions (mock-up stays outside the repo). David shows Too Good To Go as a reference.
