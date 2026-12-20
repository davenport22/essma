# Same Table: requirements (first version)

Status: 2026-12-12. Derived from the decisions in [concept-first-thoughts.md](concept-first-thoughts.md) and the UI in [ui-design.md](ui-design.md). IDs are stable: add new ones, don't renumber.

## Accounts and profile
- **R1** Users sign up with a username and choose **password, passkey** (Face ID, fingerprint or screen lock) **or Google** (decided 2026-12-12). Sign-in with username or email. Once the project has a domain, sign-up confirms the **email with a 6-digit code**, and "Forgot password?" works with an email code. Apple later. No ID check.
- **R2** Profile: first name, self-designed avatar, what you do, 2–3 conversation topics, self-declared gender. No age, no looks, no ratings.
- **R3** Avatar: **no photo at all.** Each user designs a simple drawn avatar on the phone by choosing hair style, hair colour, skin tone, facial hair (none, stubble, beard), glasses and top colour. It can be changed any time. Other users only see this avatar.
- **R4** Same-gender option: a user can choose to be matched with or joined by people of their own (self-declared) gender only. Gender can be edited before posting.

## Posting free time
- **R5** A user posts a free **time window** for **today or tomorrow** (e.g. 13:00–14:00). Any time of day is allowed.
- **R6** The app uses the device location only to search nearby. **The walking distance is adjustable** (5 / 10 / 15 / 20 min, default 10). Other users never see a user's exact location.
- **R7** When posting, the user chooses "I pick the place" or "Plan it for me".
- **R8** Every meal is **one-on-one** (two people).

## Matching
- **R9** The app suggests **one** person nearby whose time window overlaps.
- **R10** Exactly one person picks the place:
  - I pick + Plan it for me → I pick
  - both want to pick → whoever posted first
  - both "Plan it for me" → the app picks
- **R11** The picker sees the person and **3 real public places** near both, with walking time for each, picks one and says yes.
- **R12** The other person then gets the finished plan (person, place, time) and says yes or no.
- **R13** The meal is confirmed only when **both** said yes.
- **R14** "Not this time" looks for the next person **3 times per user per day**; after that it only ends the suggestion. A "no" counts toward the skips of the person who said it.
- **R15** The other person can answer **until 15 minutes before the meal starts** (and only while the place is open at that time). Until then nobody else is proposed for that picker. After that the suggestion expires and the picker gets the next one.

## Joining (free seats nearby)
- **R16** Users see open posts nearby (place, time, avatar, first name, job, walking time).
- **R17** Tapping **Join** confirms immediately, without host approval. The first person to join gets the seat; the post disappears for everyone else.
- **R18** A host can tick "join after I've started (e.g. for coffee) is OK".
- **R19** A host can remove the person who joined; this gives the host a point (R25).
- **R20** If nobody is nearby, the app shows an empty state that encourages the user to post ("Be the first").

## After both say yes
- **R21** Both see the confirmation ("Table set") with place, time, map link and both avatars.
- **R22** No free chat. Only ready-made messages: "I'm here", "Running 5 min late", "Got a table inside", "Need to cancel".
- **R23** Users can cancel. Cancelling **less than 30 minutes** before the start gives a point.

## Safety and trust
- **R24** Meals only at public places (restaurants, cafés, canteens).
- **R25** Hidden points for: no-show, cancelling < 30 min before, host removing a joiner. Users never see points.
- **R26** **5 points within 30 days removes the account permanently.** No unlock.
- **R27** Blocking works both ways: blocked users never see each other's posts.
- **R28** After each meal, private feedback: all good / did not show up / felt like a date attempt / something was off, with optional text. The other person never sees it. No public ratings.
- **R29** Flags and reports are reviewed by an agent of the operator (a team member, possibly supported by AI), who decides on removal.
- **R30** Wording never uses dating terms ("match", "date"); the product talks about lunch, meals and tables.

## Install and notifications (PWA)
- **R34** On first start, the app explains **how to add it to the home screen**, with separate steps for iPhone (Safari → Share → Add to Home Screen) and Android (Chrome → menu → Install app), and **why**: without it there are no notifications.
- **R35** After installing, the app asks for permission to send notifications, explaining what they are for ("someone said yes", "someone joined your table", reminder before the meal).
- **R36** Users who skip installing can still use the app, but see a reminder that they will miss notifications. The install guide stays reachable from the profile.
- **R37** Email as a fallback for important notifications **once the project has its own domain**.

## Operations
- **R38** Running costs are **zero except the domain**: only free plans (see [architecture.md](architecture.md)). Any paid service needs an explicit decision.
- **R39** Restaurants come from **OpenStreetMap** data, with attribution in the app. **Places are loaded live for the area around each user** when they open the app or share a location; only a coarse map tile (about 2 × 2 km) is sent to the map service, never the exact location.

## Food
- **R40** Cafés show their **cuisine** from OpenStreetMap (e.g. "Japanese") and a 🌱 when OSM marks vegetarian or vegan food. The profile has **optional food preferences** (Coffee & cake · Austrian · Italian & pizza · Asian · Other, default "Anything is fine") and a diet (Anything / Vegetarian / Vegan). Preferences **only sort** cafés and suggested company, they never hide a café or a person. The person you meet sees them on your profile card ("Likes Asian · Vegetarian") (decided 2026-12-20).

## Quality (non-functional)
- **R31** Text contrast at least 4.5:1 (3:1 for large or bold text); touch targets at least 44 × 44 px.
- **R32** Respect the phone's reduced-motion setting; the only larger animation is the "Table set" moment (under 1 s).
- **R33** Location is processed only to find people and places nearby and is never shown to other users.

## Out of scope for now
- Business model and payments
- Group meals (more than two people)
- Posting further ahead than tomorrow
- SMS notifications

## Backlog (owner, 2026-12-20; not now)
- Show people who are searching nearby (e.g. "2 people are looking for company 19:00–20:00 near you"), without revealing who or where they are (R33).
- Tell people that someone is looking for a table at their time, so they can open one. Needs background notifications (planned on the owner's VPS, R35).
- Sign in with Apple (the owner has the Apple Developer Program).
- Passwordless only: drop password sign-up once email codes work (needs a domain).
