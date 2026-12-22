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

---

## Stack

| Concern | Choice |
|---|---|
| Language | Ruby 4.0.10 (`.ruby-version`) |
| Framework | Rails 8.1 (`load_defaults 8.0`) |
| Frontend | Importmap + Stimulus + Turbo + Tailwind v3 via `tailwindcss-rails` 2.7 (no Node/Webpack) |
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

```ruby
class Noshi
  include ActiveModel::Model
  attr_accessor :ntype, :omotegaki, :names, :paper_size,
                :font_size, :omotegaki_size,
                :omotegaki_margin_top, :names_margin_top, :names_margin_bottom
end
```

Never persisted. All rendering is client-side.

---

## Routes

```
GET  /           → noshis#index   (main generator page)
GET  /noshis/new → noshis#new     (with optional params: /ntype/:names/:omotegaki)
POST /noshis     → noshis#create  (returns 204, no-op — form is client-side only)
GET  /about      → noshis#about
GET  /up         → rails/health#show
```

Page routes are scoped under `(/:locale)`, supporting `ja` (default) and `en`. Auth, the Stripe webhook, the JSON API (`/api/v1`), `/uchujin` and `/up` are outside that scope.

---

## Frontend architecture

The noshi preview is rendered entirely in the browser. **`app/javascript/noshi_preview.js`** builds and updates the preview; **`app/javascript/controllers/noshi_controller.js`** (Stimulus) handles JPEG download, saving and panel toggling. Key libraries loaded via importmap:

- `html-to-image` — converts the DOM preview to a downloadable JPEG
- `@hotwired/turbo` and `@hotwired/stimulus`

The preview is DOM-based (no canvas) and updates as the user types. The form at `app/views/noshis/_form.html.erb` drives all input.

**Bootstrap gotcha (do not reintroduce):** `app/javascript/application.js` must NOT
bootstrap the preview from a `turbo:load` listener alone. Because the app loads
as a deferred importmap module, in production Turbo often finishes starting
*after* the document has loaded and never dispatches the initial `turbo:load` —
which previously left the site with no working JavaScript. `application.js` now
also runs setup on `DOMContentLoaded`/immediately and keeps `turbo:load` only for
subsequent Turbo visits. The smoke test guards this by rendering the page with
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

Ruby tests live in `test/controllers/`, `test/models/` and `test/integration/`.
They **never execute JavaScript**, so they cannot catch "the JS doesn't run"
regressions.

Because the entire noshi UI (live preview, design/format switching, text
positioning, and the JPEG download) is client-side, there is a browser smoke
test at `test/javascript/smoke.test.mjs` driven by Playwright (headless Chromium).
It loads the page and verifies the preview renders, the buttons work, and the
download button produces an image — including a regression guard for the
`turbo:load` bootstrap bug (see "Frontend architecture" below).

First-time setup for the JS smoke test:

```bash
npm install            # installs Playwright (dev-only; the app needs no bundler)
npm run smoke:install  # downloads the headless Chromium browser
```

`bin/rails test:smoke` boots a throwaway server on a free port and runs the smoke
test against it. Set `SMOKE_BASE_URL=https://noshi.moab.jp` to smoke-test an
already-running (e.g. deployed) site instead.

The Kamal **`pre-build` hook** (`.kamal/hooks/pre-build`) runs `bin/rails prebuild`
before every image build, so a broken preview/download aborts the deploy. The
Docker image ships no Node toolchain, which is why these JS checks run on the
deploy machine rather than inside the build. Bypass with
`SKIP_PREBUILD_CHECKS=1 kamal deploy`.

---

## Common tasks

| Task | Command |
|---|---|
| Local dev server | `bin/dev` |
| Deploy to production | `kamal deploy` |
| Rails console on server | `kamal console` |
| Tail production logs | `kamal logs` |
| Shell in the app container | `kamal shell` |
| Run tests | `bin/rails test` |
| Add a built-in noshi design (`ntype`) | Add `noshiN.jpg` and `thumbs/noshiN-thumb.jpg` under `app/assets/images/noshi/`; update the counts in `app/models/noshi_catalog.rb` and the hardcoded `21` / `14` in `_form.html.erb` (designs 1–14 are landscape, the rest portrait) |
| Add a new locale string | Edit `config/locales/ja.yml` and `en.yml` |
