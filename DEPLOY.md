# Deploy Same Table on your own Cloudflare account

Free plan, no install on your computer. Cloudflare builds from GitHub: after this one-time
setup, every push to `main` runs the tests and goes live by itself. About 15 minutes.

> **Live setup (2026-12-23):** Cloudflare Pages project `sametable` (https://sametable.pages.dev/),
> connected to GitHub `davenport22/essma`, D1 database `sametable` bound as `DB`. A push to `main`
> runs the tests and deploys. Steps 1–3 below are done; step 4 (`REVIEW_KEY`) is still open.
> In today's dashboard, Pages is behind the small link "Looking to deploy Pages? Get started"
> under Workers & Pages → Create; the main path creates a Worker instead.

## 1. Database (D1)

Cloudflare dashboard → **Storage & Databases** → **D1 SQL Database** → **Create**.
Name: `sametable`. Location: Western Europe. Create.
The tables are created by the app on its first request.

## 2. Pages project connected to GitHub

**Workers & Pages** → **Create** → tab **Pages** → **Connect to Git**.

- Connect your GitHub account (davenport22) and allow Cloudflare to read the repository
  `essma`.
- Project name: `sametable` (the address becomes `sametable.pages.dev`, or with a short
  suffix if that name is taken).
- Production branch: `main`
- Framework preset: **None**
- Build command: `node --test 'app/*.test.mjs' && node app/build-static.mjs _site`
- Build output directory: `_site`
- **Save and Deploy.** The `.node-version` file pins Node 22; a failing test stops the deploy.

The first deploy shows the site but says "Database not connected" until step 3.

## 3. Connect the database

Pages project → **Settings** → **Bindings** → **Add** → **D1 database**:
variable name `DB`, database `sametable`. Save.
Then **Deployments** → newest deployment → **⋯** → **Retry deployment**.

## 4. Secrets (Settings → Variables and Secrets, type Secret)

| Name | Needed | What |
|---|---|---|
| `REVIEW_KEY` | yes, for the team review page `/review.html` | at least 24 random characters |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | only for "Sign in with Google" | Google Cloud OAuth client, type web application, redirect URI `https://<your address>/api/google` |
| `RESEND_API_KEY`, `MAIL_FROM` | only for email codes ("Forgot password?") | needs an own domain verified at Resend |

Without the optional ones, sign-in works with username + password or passkey.
After changing secrets, retry the newest deployment once.

## 5. Check it works

1. Open `https://<your address>/`: the header says **Vienna · Live**.
2. Create an account, share your location: real cafés nearby appear within a few seconds.
3. With a second browser or phone: open a seat with one account, join with the other.

## 6. QR code

The share QR code (`app/public/app-qr.svg`) must open your address. Once you know it, ask
Claude to regenerate it, or run (needs Python):

```bash
python3 -m pip install qrcode
python3 -c "import qrcode,sys;q=qrcode.QRCode(border=4);q.add_data(sys.argv[1]);q.make_image().save('qr.png')" https://<your address>/
```

## Free-plan limits

100,000 function requests a day (an open app asks every 3–15 seconds), D1: 5 million rows
read and 100,000 written a day. Enough for a test with a few hundred people.
