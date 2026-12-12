# Same Table: concept, decisions and open questions

Status: updated after the fifth discussion on 2026-12-12. Points under **Decided** are agreed for the first version.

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
- **First come, first served:** a post is for one other person. The first person who joins gets the seat and the post disappears for everyone else.
- **Host can remove the person who joined** (plans change, changed their mind), but **this gives the host a point**, so it can't be done often.
- **Saying no:** "No, next one" is limited to **2–3 times per day**.
- **Pre-planned, not a surprise:** a post can be short notice (e.g. 1 hour before), but nobody should turn up unannounced in the middle of a meal unless the host ticked "join for coffee OK".

### What you see of the other person
- First name, one photo, what they do, 2–3 conversation topics. **No age, nothing about looks.**
- The shared time and the place with walking time. **Never their exact location.**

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
- **Points:** a no-show gives a hidden point, and so does a host removing someone who joined. Other users never see points.
- **Lock:** **5 points within 30 days locks the account.** To be unlocked, the person sends a short explanation (e.g. by email) and is then reactivated.

## Empty map (Decided)
If nobody near you has posted, the app does not just show an empty list. It encourages you to act: "Nobody near you yet. Be the first: post your free time." and takes you straight to posting.

## Still open (small)
1. Does a **late cancellation** (e.g. less than 1 hour before) also give a point?
2. **Unlocking:** who reads the explanation and reactivates the account, and how fast? Can someone be locked a second time for good?
3. Blocked people should never see your posts, and you never see theirs. (Proposal, not discussed yet.)

## Outdated
- Nothing. README updated to match (PR #4).

## Handover
- **Changed in this update:** decided the lock (5 points in 30 days, unlock by explanation), first come first served with the post disappearing, host can remove the joiner but gets a point, gender self-declared, empty map encourages people to post. Too Good To Go dropped as a reference.
- **Unresolved:** the three small points under "Still open".
- **Next action (owner: David and co-founder):** answer the three small points, then decide what to build first (for example a clickable prototype for a first user test). The mock-up does not yet show the empty-map screen.
