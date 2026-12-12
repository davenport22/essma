# Same Table: UI design

Status: 2026-12-12. The clickable mock-up lives outside the repo: https://claude.ai/artifact/5a7yoJVywEEJG3yN91enaQ (10 phone screens). This file describes the ideas behind it so the UI can be rebuilt from here.

## Idea in one sentence
One person, one place, one time nearby. When both say yes, the table is set.

## Principles
- **One standout moment, everything else calm.** The only loud moment is the "Table set" card when both said yes. All other screens use neutral surfaces, soft shadows and one accent colour for the main button.
- **Colour has one meaning each.** Tomato red = main action. Basil green = confirmed / yes. Everything else is neutral.
- **No real photos.** People appear as simple, child-like drawings made from their photo (see below).
- **Never shown:** exact location, age, ratings.

## Design tokens

| Token | Value | Use | Contrast |
|---|---|---|---|
| Surface | `#F5F5F3` | page background | – |
| Card | `#FFFFFF` | cards, buttons | – |
| Ink | `#18181B` | text, icons, selected state | 17:1 on white |
| Muted | `#5B5B63` | secondary text | 6.8:1 on white |
| Line | `#E6E5E1` | dividers, unselected outlines | – |
| Accent | `#C8361C` | main button, links | 5.3:1 white on it |
| Accent tint / dark | `#FCEBE6` / `#9F2A15` | "why you pick" note, cancel link | > 7:1 |
| Signal | `#16794A` | "you both said yes", "Table set" stamp | 5.4:1 white on it |
| Neutral tint | `#EEEEEA` | tags, segmented control | – |

- **Type:** headings in Bricolage Grotesque (700–750, 26–34 px); body in Inter (15–16 px); smallest text 11–12 px, never thin.
- **Shape:** radius 14–20 px for cards and buttons, pills for tags. Soft shadow `0 1px 2px rgba(0,0,0,.05), 0 6px 20px rgba(0,0,0,.06)` instead of borders. Selected options get a 2 px ink outline.
- **Touch targets:** at least 44 px; main buttons 54 px.
- **Motion:** press feedback `scale(0.97)` in 120 ms. Only one orchestrated animation (below). All motion is skipped when the phone asks for reduced motion.

## Avatars (designed by the user, no photos)
- No photos at all. Each user builds a simple, child-like avatar: **hair style** (short, long, bun, curly, none), **hair colour** (6), **skin tone** (6), **extras** (glasses, beard), **top colour** (6). Live preview while choosing.
- Others only ever see the avatar. It is enough to spot someone in a restaurant ("look out for the red hair and green top").
- The person you are waiting for is shown greyed out until they say yes.
- Reachable from the Profile tab and the avatar at the top of the Today screen.

## Screens

| # | Screen | Purpose | Key elements |
|---|---|---|---|
| 0 | Add to home screen | First start: install the PWA so notifications work | iPhone/Android switch, 3 steps each (Share → Add to Home Screen → allow notifications), "Done, open the app", "Later (no notifications)" |
| 0b | Design your avatar | Create the avatar others will see | Live preview, hair style chips, colour swatches (44 px) for hair, skin and top, extras (glasses, beard), "Save avatar" |
| 1 | Today | Post your free time | Today/Tomorrow switch, 4 time windows, "near you, walking" with adjustable minutes (5/10/15/20), "Who picks the place?" (I pick / Plan it for me), main button "I'm free today 13:00–14:00", bottom bar Today · Nearby · Profile |
| 2a | Suggestion (you pick) | Choose the place for a suggested person | Avatar, name, job, topics, shared time; note why you pick; 3 places with walking time for both; "Next one" (skips left) / "Yes, let's eat" |
| 2a′ | Waiting | After your yes, before theirs | Your avatar, dots, their greyed-out avatar; plan summary; what happens on "no"; Withdraw |
| 2b | Finished plan | You only say yes or no | "Lunch with Anna at 13:00?", person, place, time; note who picked ("Anna picked and already said yes" / "we picked") |
| 3 | Table set | Both said yes (signature moment) | Ticket-style card "Table for two" with both avatars, time, place, "Table set" stamp; Open in maps; ready-made messages; "Lunch done? Tell us how it went"; Cancel (under 30 min counts) |
| 4 | Free seats nearby | Join someone spontaneously | List of open seats with avatar, name, job, walking time, time; one-tap Join → "You're in" |
| 5 | Nobody near you yet | Empty state | Simple table drawing, "Be the first", button to post |
| 6 | After lunch | Private feedback | All good / did not show up / felt like a date attempt / something was off; optional text; "Only our team sees this" |

## The signature moment ("Table set")
- **When:** once, the moment both people have said yes.
- **What:** the two avatars slide together (≈420 ms), then a round green "Table set" stamp lands on the card (≈320 ms). Total under 1 second.
- **Ends in** a card worth a screenshot: both avatars, time and place.
- **Reduced motion:** shows the final card without movement.

## Still to design
- Rest of the profile (name, job, topics, same-gender option)
- Sign in (Apple / Google) and the rest of onboarding
- Notifications ("Anna said yes", "Someone joined your table")
- Same-gender option in the profile or when posting
