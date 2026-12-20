# Same Table: UI design

Status: 2026-12-12. **Decided: the app uses the green design of the pilot in `app/`** (`app/public/style.css`). The tokens below are that design. The first clickable mock-up (https://claude.ai/artifact/5a7yoJVywEEJG3yN91enaQ, red accent) is kept only for its screen flow; its colours and fonts are replaced.

## Idea in one sentence
One person, one place, one time nearby. When both say yes, the table is set.

## Principles
- **One standout moment, everything else calm.** The only loud moment is the "Table set" card when both said yes. All other screens use neutral surfaces, soft shadows and one accent colour for the main button.
- **Colour has one meaning each.** Deep green = main action. Stamp green = "Table set". Warm yellow = notices and the "hold up your phone" card. Everything else is neutral.
- **No real photos.** People appear as simple, child-like drawings made from their photo (see below).
- **Never shown:** exact location, age, ratings.

## Design tokens

| Token | Value | Use |
|---|---|---|
| Paper | `#F8F7EF` | page background |
| Card | `#FFFFFF` | cards, buttons |
| Ink | `#193F34` | text, icons |
| Primary | `#204E3D` | main button, selected nav (light green `#E8EFDF` behind) |
| Muted | `#485E54` | secondary text |
| Line | `#E1E4D9` | dividers, outlines |
| Notice | `#FFF0C1` on `#593F00` text | install and notification reminders |
| Warm card | `#FFE4AC` | "hold up your phone" card |
| Stamp | `#11633E` | "Table set" stamp |
| Brand | `#38190D` with the red plate logo | wordmark |

- **Type:** wordmark in Cooper Black (Georgia fallback); headings in Georgia serif, weight 500, tight letter spacing; body in the phone's system font (15–17 px).
- **Shape:** radius 14–20 px for cards and buttons, pills for tags. Soft shadow `0 1px 2px rgba(0,0,0,.05), 0 6px 20px rgba(0,0,0,.06)` instead of borders. Selected options get a 2 px ink outline.
- **Touch targets:** at least 44 px; main buttons 54 px.
- **Motion:** press feedback `scale(0.97)` in 120 ms. Only one orchestrated animation (below). All motion is skipped when the phone asks for reduced motion.

## Avatars (designed by the user, no photos)
- No photos at all. Each user builds a simple, child-like avatar: **hair style** (short, long, bun, curly, none), **hair colour** (6), **skin tone** (6), **facial hair** (none, stubble, beard; drawn in the hair colour), **glasses**, **top colour** (6). Live preview while choosing.
- Others only ever see the avatar. It is enough to spot someone in a restaurant ("look out for the red hair and green top").
- The person you are waiting for is shown greyed out until they say yes.
- Reachable from the Profile tab and the avatar at the top of the Today screen.

## Screens

| # | Screen | Purpose | Key elements |
|---|---|---|---|
| 0 | Add to home screen | First start: install the PWA so notifications work | iPhone/Android switch, 3 steps each (Share → Add to Home Screen → allow notifications), "Done, open the app", "Later (no notifications)" |
| 0a | Sign in / Create account | Get into the app | Landing: headline, "Preview cafés near me" (outlined), "How it works" in 3 steps, trust line "Conversation, not dating · Drawn avatars, no photos or ratings · Optional same-gender filter". Sign in: "Username or email" + password, "Forgot password?" (only with email codes on), "or" → "Sign in with a passkey", "Continue with Google". Create account: tabs Password · Passkey (default when the device supports it) · Google; "Create account" is the only solid button. On phones the card comes right after the headline |
| 0b | Design your avatar | Create the avatar others will see | Live preview, hair style chips, colour swatches (44 px) for hair, skin and top, facial hair chips (None · Stubble · Beard), glasses, "Save avatar" |
| 1 | Find a table | Post your free time or join a table | **When & where** bar: Today/Tomorrow, From/Until (24 h, quarter hours), walking distance, "● Location on · Update", "Your gender: Man · Change" (R4), "Only people of my gender". **Find company** card: one line "Food: Asian · 🌱 Vegetarian · Change" (or "Food: anything · Change"; Change opens the profile), "Who picks the café?" (I pick · 3 cafés near us both / The app picks · closest café for us both) and one green button "Find someone · 19:30–20:30 →". **Tables & cafés nearby** card: open tables with Join, then nearby cafés with "Open here" (each café: Map ↗ · cuisine · 🌱 when vegetarian or vegan · walk · hours) and "Choose from all nearby cafés →" (the only way to open a table). On phones open tables come first when there are any |
| 1a | Profile | Tabs **Profile · Settings** (same switch as Today/Tomorrow; Profile in the header opens the Profile tab). Settings (only you): Sign-in, This device (Install guide, Sign out), Your data (Download my data, Delete account). Profile tab: what other diners see | Avatar, first name, what you do, topics, gender; "What do you like? (optional)" pills (Anything is fine · ☕ Coffee & cake · Austrian · Italian & pizza · Asian · Other; Anything clears the others) and a Diet switch (Anything · Vegetarian · Vegan), note "Only sorts cafés and company, never hides anyone. The person you meet sees it." At sign-up the food part is folded under "Food preferences (optional)". Other people's cards add "Likes Asian, Italian & pizza · Vegetarian" when set |
| 2a | Suggestion (you pick) | Choose the place for a suggested person | Steps Found someone → Both say yes → Table set; avatar, name, job, topics, shared time; 3 places with your walk and whether theirs is similar, longer or shorter; "Yes, count me in" / "Not this time" (the only way out). The other person sees "Reni is choosing a café in your area. Then you say yes or no." |
| 2a′ | Waiting | After your yes, before theirs | Your avatar, dots, their greyed-out avatar; plan summary; what happens on "no"; Withdraw |
| 2c | Your seat is open / Looking for company | After opening a seat or starting a search | Icon in the title, your avatar · blinking dots · empty dashed seat (+ or magnifier), three steps with icons (Table created ✓ → Waiting for a guest → Table set), place, Cancel plan. While searching: one line "Searching until 19:30." and "Open tables at your time" with "Join instead" |
| 2b | Finished plan | You only say yes or no | "Lunch with Anna at 13:00?", person, place, time; note who picked ("Anna picked and already said yes" / "we picked") |
| 3 | Table set | Both said yes (signature moment) | Ticket-style card "Table for two" with both avatars, time, place, "Table set" stamp; Open in maps; ready-made messages; "Lunch done? Tell us how it went"; Cancel (under 30 min counts) |
| 4 | Free seats nearby | Join someone spontaneously | List of open seats with avatar, name, job, walking time, time; one-tap Join → "You're in" |
| 5 | Nobody near you yet | Empty state | Simple table drawing, "Be the first", button to post |
| 6 | After lunch | Private feedback | All good / did not show up / felt like a date attempt / something was off; optional text; "Only our team sees this" |

## Everywhere
- **Logo:** tapping the plate and "Same Table" goes back to the start screen.
- **Location dot:** a blinking green dot before "Vienna · Live" while the app has your current location.
- **Confirmation message:** a short green message slides up after each action ("Table created · GO!Wien · 12:00", "Plan cancelled", "Passkey saved") and disappears after 4 seconds.
- **Share box:** QR code at the bottom of every page; tapping it shows a large code to scan from another phone.

## The signature moment ("Table set")
- **When:** once, the moment both people have said yes.
- **What:** the two avatars slide together (≈420 ms), then a round green "Table set" stamp lands on the card (≈320 ms). Total under 1 second.
- **Ends in** a card worth a screenshot: both avatars, time and place.
- **Reduced motion:** shows the final card without movement.

## Still to design
- Rest of the profile (name, job, topics, same-gender option)
- Sign in with Apple (needs the paid Apple Developer Program)
- Notifications ("Anna said yes", "Someone joined your table")
- Same-gender option in the profile or when posting
