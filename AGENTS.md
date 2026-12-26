# Noshi — Agent Context

> Last updated: 2026-05-07. Reference alongside README.md.

## What this app is

**Noshi.moab.jp** is a bilingual (Japanese/English) web app for generating *noshi* — the decorative folded paper bands traditionally attached to Japanese gift envelopes (*noshigami*, *熨斗紙*). The user fills in a gift type (*omotegaki*, e.g. 御祝), recipient names, and a visual style, then downloads a JPEG to print and attach.

**The core flow is still client-side and account-free** — anyone can generate
and download a noshi with no sign-in; the live preview and JPEG render entirely
in the browser. On top of that there is now an optional accounts layer:

- **Google OAuth sign-in** (OmniAuth) backed by a SQLite database.
- **Saved noshi** — signed-in users save a design's *settings* (re-applied
  client-side to regenerate). A paid tier (Stripe subscription) additionally
  stores the rendered JPEG via ActiveStorage.
- **Community backgrounds** — users upload background images that, after admin
  moderation, appear in a public gallery (1–5 star ratings) and in the
  generator's design picker.

> **History:** the app was originally zero-persistence (no DB, no accounts).
> That was intentionally reversed to add the features above; ActiveRecord,
> ActiveStorage, ActiveJob, and ActionMailer are re-enabled in
> `config/application.rb`. The "What was removed" list further down predates
> this and is no longer accurate for the data layer.

---

## Stack

| Concern | Choice |
|---|---|
| Language | Ruby 4.0.0 (`.ruby-version`) |
| Framework | Rails 8.0 |
| Frontend | Importmap + Stimulus + Turbo + Tailwind v4 (no Node/Webpack) |
| Assets | Propshaft (not Sprockets) |
| Server | Puma + Thruster (static asset serving/compression in prod) |
| Deployment | Kamal 2, Docker, private registry `escalante.tailabd61f.ts.net:5555` (`moab/noshi`, Tailscale-only, HTTP) |
| Hosting | Shared moab server (`5.223.44.132`, `ssh moab`), proxied by kamal-proxy |
| Domain | `noshi.moab.jp`, Cloudflare proxied, CF origin cert for TLS |
| CI/CD | None — `kamal deploy` from local machine |

---

## Rails configuration

`config/application.rb` loads the data-layer railties (ActiveRecord,
ActiveStorage, ActiveJob, ActionMailer) alongside the original
controller/view/model stack. **ActionCable is still not loaded.**

- **Database:** SQLite (`config/database.yml`), stored in `storage/` which is a
  Kamal persistent volume in production. Run `bin/rails db:prepare` after pulling
  schema changes; the Docker entrypoint runs it automatically on boot.
- **Files:** ActiveStorage Disk service on the same volume (`config/storage.yml`).
  Swap in S3/R2 there later if needed (add `aws-sdk-s3`).
- **No `config/credentials.yml.enc`** — secrets come from env.

`SECRET_KEY_BASE` is required (cookie/CSRF signing). The accounts features add
optional env vars (blank = feature degrades gracefully): `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`,
`STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`. See `.env.example`; production values
live in `.kamal/secrets` and are listed under `env.secret` in `config/deploy.yml`.

### Accounts & data layer (cheat sheet)

- **Models:** `User` (OAuth identity + `stripe_customer_id` + `admin`),
  `Subscription` (Stripe sub → `image_storage?` entitlement), `SavedNoshi`
  (settings JSON + optional attached render), `Background` (uploaded image +
  moderation `status` + rating tallies), `Rating` (1–5, unique per user/bg).
- **Auth:** OmniAuth Google. Routes (`auth/*`, `stripe/webhook`) live **outside**
  the `(/:locale)` scope for stable callback/webhook URLs. `current_user` /
  `user_signed_in?` / `require_login` / `require_admin` in `ApplicationController`.
- **Billing:** `BillingController` (Stripe Checkout + portal + webhook). Webhook
  is CSRF-exempt and syncs `customer.subscription.*` via
  `Subscription.upsert_from_stripe`.
- **Uploads:** `BackgroundsController` (gallery/upload/mine/rate),
  `Admin::BackgroundsController` (moderation). Approved uploads are appended to
  the generator picker after the 21 built-ins (indices 21+).

---

## Model

`app/models/noshi.rb` — a plain Ruby object with `ActiveModel::Model`:

- `Noshi.from(hash)` turns link params or saved settings into a safe object:
  unknown keys dropped, numbers clamped, names capped at 5.
- `ntype` is 1-based and matches `noshi<n>.jpg`; community designs start at 22.
- `omotegaki_y` / `names_y` are thousandths of the paper height; `nil` = automatic.

`app/models/noshi_catalog.rb` holds the occasions, each design's knot
(`DESIGN_KINDS`) and the usual knot for each occasion (`occasion_kinds`).
**Adding a design or occasion means updating it there**, plus
`editor.occasion_groups` in both locale files for a new group.

Never persisted. All rendering is client-side.

---

## Routes

```
GET  /           → noshis#index   (main generator page)
GET  /noshis/new → noshis#new     (same page, filled in from /:ntype/:names/:omotegaki)
POST /noshis     → noshis#create  (returns 204, no-op — form is client-side only)
GET  /about      → noshis#about
GET  /up         → rails/health#show
```

All routes are scoped under `(/:locale)` supporting `ja` (default) and `en`.

---

## Frontend architecture

Everything is drawn in the browser on a `<canvas>`:

- `app/javascript/noshi_canvas.js` — layout and drawing. The preview, download,
  print sheet and saved-noshi thumbnails all use `render()`, so they match.
  `toJPEG()` always exports 300 dpi (B5 3035×2150, A4 3508×2480).
- `app/javascript/controllers/noshi_controller.js` — the editor. The form in
  `app/views/noshis/_form.html.erb` is the only state.
- `app/javascript/controllers/noshi_thumb_controller.js` — thumbnails on 保存した熨斗.

User text is only ever drawn on the canvas or set as a form value. Never insert
it with `innerHTML`: links carry names, so that would be an injection hole.

**Styles:** `app/assets/tailwind/application.css` (theme colours at the top).
Tailwind 4 needs no config file.

**Fonts:** the mincho used on the noshi is split into `noshi-mincho-*.woff2` so
visitors only download the characters they use. `noshi-vertical.woff2` holds the
vertical forms of ー、（）etc. Rebuild with `script/build_fonts.py` (instructions
at the top); it writes `app/assets/tailwind/fonts.css`. See
`app/assets/fonts/README.md` for the licence.

**Bootstrap gotcha (do not reintroduce):** `app/javascript/application.js` must NOT
bootstrap the preview from a `turbo:load` listener alone. Because the app loads
as a deferred importmap module, in production Turbo often finishes starting
*after* the document has loaded and never dispatches the initial `turbo:load` —
which previously left the site with no working JavaScript. The Stimulus
controllers' `connect()` does the setup, which does not depend on `turbo:load`. The smoke test guards this by rendering the page with
`turbo:load` suppressed.

Noshi background images are in `app/assets/images/noshi/` (full-size) and `app/assets/images/noshi/thumbs/` (thumbnails).

---

## Localisation

`config/locales/ja.yml` and `en.yml`. Japanese is the default locale. All user-facing strings should use `t()` helpers.

---

## Deployment

### Infrastructure

- Runs as a container on the existing moab server alongside moab.jp
- `kamal-proxy` routes `noshi.moab.jp` → this service (no additional proxy config needed)
- Cloudflare origin cert covers `*.moab.jp` — shared with moab.jp

### Secrets (all gitignored, never commit)

| Secret | Source | Notes |
|---|---|---|
| `SECRET_KEY_BASE` | 1Password `MOAB/Production` vault | Any 128-char hex string |
| `CLOUDFLARE_SSL_CERT_PEM` | `config/ssl/cert.pem` (local file) | CF origin cert, valid until 2040 |
| `CLOUDFLARE_SSL_KEY_PEM` | `config/ssl/key.pem` (local file) | Paired private key |
| `KAMAL_REGISTRY_PASSWORD` | 1Password | Escalante registry login (`username: kamal`) |

Gitignored paths: `/.kamal/secrets`, `/config/ssl/*.pem`, `/config/master.key`

### Deploy command

```bash
kamal deploy
```

Run from `/Users/cody/Dev/noshi`. Requires:
- 1Password CLI authenticated (`op signin`)
- AWS CLI configured (`~/.aws/credentials`, profile `default`, region `ap-southeast-2`)
- `config/ssl/cert.pem` and `config/ssl/key.pem` present locally

### `config/deploy.yml` notes

- Server IP and registry URL are hardcoded (not secrets — public infrastructure)
- SSL pems use ERB: `<%= ENV['CLOUDFLARE_SSL_CERT_PEM'] %>` — value comes from `.kamal/secrets`
- `SECRET_KEY_BASE` is in `env.secret` list — Kamal reads it directly from the secrets env

---

## Testing

```bash
bin/rails test            # Ruby controller/model tests (server-rendered HTML only)
bin/rails test:smoke      # Browser JS smoke test (preview, buttons, download)
bin/rails prebuild        # Both of the above — the pre-deploy gate
```

Ruby tests only assert on server-rendered HTML and **never
execute JavaScript**, so they cannot catch "the JS doesn't run" regressions.

Because the entire noshi UI (live preview, design/format switching, text
positioning, and the JPEG download) is client-side, there is a browser smoke
test at `test/javascript/smoke.test.mjs` driven by Playwright (headless Chromium).
It checks the preview, controls, dragging, printing, exact download size and that
markup in links stays text, and includes a regression guard for the
`turbo:load` bootstrap bug (see "Frontend architecture" above).

First-time setup for the JS smoke test:

```bash
npm install            # installs Playwright (dev-only; the app needs no bundler)
npm run smoke:install  # downloads the headless Chromium browser
```

`bin/rails test:smoke` boots a throwaway server on a free port and runs the smoke
test against it. Set `SMOKE_BASE_URL=https://noshi.moab.jp` to smoke-test an
already-running (e.g. deployed) site instead. `SMOKE_BROWSER=webkit` (or
`firefox`) runs it in another engine after `npx playwright install webkit`.

The Kamal **`pre-build` hook** (`.kamal/hooks/pre-build`) runs `bin/rails prebuild`
before every image build, so a broken preview/download aborts the deploy. The
Docker image ships no Node toolchain, which is why these JS checks run on the
deploy machine rather than inside the build. Bypass with
`SKIP_PREBUILD_CHECKS=1 kamal deploy`.

---

## What was removed (vs original Render-era app)

- ActiveRecord, ActiveStorage, ActionMailer, ActionCable, ActiveJob
- Devise (users, auth)
- Redis, Sidekiq
- PostgreSQL / SQLite
- Sprockets → replaced by Propshaft
- `config/credentials.yml.enc` → replaced by `SECRET_KEY_BASE` env var
- Render deployment files (`render.yaml`, `render-db.yaml`, `render-sidekiq.yaml`)
- `Procfile` / `Procfile_old` (Kamal manages the process)

Removed files are archived in `controllers_removed/`, `models_removed/`, `views_removed/`, `db_removed/` for reference only — they are not loaded by Rails.

---

## Common tasks

| Task | Command |
|---|---|
| Local dev server | `bin/dev` |
| Deploy to production | `kamal deploy` |
| Rails console on server | `kamal console` |
| Tail production logs | `kamal logs` |
| SSH to server | `kamal shell` |
| Run tests | `bin/rails test` |
| Add a new noshi type | Add to the noshi `ntype` list in `_form.html.erb` and handle in `noshi_controller.js` |
| Add a new locale string | Edit `config/locales/ja.yml` and `en.yml` |
