# Same Table

Don't eat alone. Find someone nearby to share a meal with.

You are free for lunch between 13:00 and 14:00. You say so in the app. It finds one person close by who is free at the same time, and you meet at a real place to eat together. It is not a dating app: it is about company and a good conversation.

## How it works

- **Set a time window** for today or tomorrow (for example 13:00–14:00). The app uses your location only to search nearby.
- **Get matched:** the app suggests one person nearby with the same time. You say whether you want to pick the place or "plan it for me". Exactly one person picks the place (if both want to, whoever posted first; if neither, the app). The picker says yes first, then the other gets the finished plan and says yes or no.
- **Tables nearby:** see people near you with a free seat and tap Join. The first person to join gets the seat.
- Once both say yes, you see the place and time and can send short ready-made messages ("I'm here", "Running 5 min late").

## First version

- One-on-one meals at public places only, any time of day.
- Profiles: first name, a drawn avatar you design yourself (no photos), what you do, a few conversation topics. No age, no ratings, never your exact location.
- Option to meet only people of your own gender (self-declared).
- Sign in with Google or an email link (Apple later). Block (works both ways) and report. No-shows and late cancellations give hidden points; 5 points in 30 days removes the account for good.
- After each meal, private feedback if someone was weird. No public ratings.

## Try it

The pilot app is in [app/](app/README.md): `node app/server.mjs` with Node 22 or newer, then open http://127.0.0.1:4173. Cafés and restaurants around you load live from OpenStreetMap. A browser-only demo is published with Cloudflare Pages from main.

## First test

Can a newcomer post a time window, get matched with someone nearby, and actually meet for a meal the same day?

- Concept, decisions and open questions: [docs/concept-first-thoughts.md](docs/concept-first-thoughts.md)
- Requirements for the first version: [docs/requirements.md](docs/requirements.md)
- UI design and screens: [docs/ui-design.md](docs/ui-design.md)
- Technical architecture (proposal, PWA): [docs/architecture.md](docs/architecture.md)
