# Same Table: go-to-market

Status: draft from 2026-12-23 (Claude with David). Owner: David.

## The one problem to solve

Same Table only works when two people are near each other and free at the same time. With ten
users spread over a city, nearly every search ends with "Nobody was free nearby". That feels like a
broken app, and people don't come back.

So growth is not about reach. It is about **density**: enough people in one area, at one time, for
a match to happen. Every step below concentrates people in place and time until that works, and
only then widens.

## Website or native app

Stay with the website. It works on a phone (it can be added to the home screen) and on a PC. There
is nothing to install before the first try, and a link in a chat opens it right away. Consider a
native app only when there is a concrete reason, for example push notifications on iPhones that
don't add the site to their home screen.

## Phase 0: ready to invite people (about 1–2 weeks)

| Step | Why | Who |
| --- | --- | --- |
| Test on two real phones, ideally one iPhone and one Android | First impressions only happen once | David |
| Imprint and privacy: name, address, email | Required by law before public launch | David → Claude updates the text |
| Set REVIEW_KEY (moderation of reports) | Safety with strangers must work from day one | David |
| Buy a domain and connect it | Short link, trust, QR codes on paper | David buys → Claude connects |
| **Share link for an open seat** ("Lunch at Trattoria 12:30, join me") for WhatsApp, Instagram or Slack | The most important growth loop: every open seat advertises the app to people nearby | Claude builds |
| Count usage without tracking people (Cloudflare Web Analytics, free, no cookies) and count searches, matches and meals in the database | Without numbers you can't tell whether a phase works | Claude builds |
| Check that notifications work on the phone (someone joins, a match, 15 minutes before) | Nobody keeps a page open all day | Claude + David test |

## Phase 1: one area, one time (about 4–6 weeks)

**Pick one area, not one city.** For example one district in Vienna with many offices, students or
coworking spaces (around the university, Neubau, or one office cluster).

**Pick one time slot.** Weekday lunch, 12:00–13:30, is the easiest: everyone eats, it's short and
low-risk, and it happens daily. Say it out loud everywhere: "Same Table lunch, weekdays at 12:15".
That puts everyone in the same window.

**Pick groups who want new contacts and are open to it:**
- Expats and people new in town: InterNations, "Expats in Vienna" groups, r/wien, Meetup
- Exchange students: ESN / Erasmus groups, student unions, dorms
- Coworking spaces: their Slack or newsletter, a poster with QR code in the kitchen
- Solo workers and remote workers who eat alone at lunch

**Bring places on board (free for them).** Ask 3–5 places in the area (café, kebab, ramen) for a
"Same Table" sticker with a QR code at the counter. Pitch to the place: two extra guests at lunch,
nothing to pay, nothing to do. For guests it's a signal that the place is real and public.

**Run it like a small event first.** For the first weeks, one fixed "Same Table Tuesday" at two or
three places nearby. People who don't trust a stranger app trust an event. The app does the pairing.

**Goal of phase 1:** at least half of all searches at the lunch slot in that area end with a meal.

## Phase 2: widen what works

- Add the next area next to it, or the evening slot in the same area, never both at once
- Personal stories: two people who met over a kebab. Short videos or posts, with their permission
- Press and newsletters in Vienna (city magazines, local newsletters): "the anti-dating app for lunch"
- Companies: "lunch with a colleague you don't know yet" inside one company or one office building.
  Good for density (many people, one place, one time). It could later become a paid version if
  running costs ever appear.

## What to watch each week

| Number | Meaning |
| --- | --- |
| Searches and open seats per day in the area | Is there demand at all? |
| Share of searches that end in a match | Density: the main number |
| Share of matches where both show up (feedback) | Trust and quality |
| People who come back within 14 days | Was it worth it? |
| Reports and blocks | Safety |

## What not to do yet

- Ads across a whole city or country: they bring people to an empty app
- Launch in several cities at once
- Native apps before the website works in one area
