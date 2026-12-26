# 熨斗 Noshi

A bilingual Japanese/English web app for generating *noshi* (熨斗) — the decorative paper bands printed on Japanese gift envelopes (*noshigami*).

**Live:** [noshi.moab.jp](https://noshi.moab.jp)

---

## What it does

1. Choose the occasion (*omotegaki*) — e.g. 御祝、御礼、内祝. A suitable cord is picked for you
2. Enter the giver's name(s)
3. Pick a design and paper size (A4/B5, landscape, or portrait with three strips)
4. Drag the text if you like, then download a 300 dpi JPEG or print it

No account needed; the noshi is made entirely in your browser. Signing in lets
you save noshi and share designs.

---

## Tech

- **Ruby 4.0 / Rails 8** — thin server, SQLite for optional accounts
- **Stimulus + Turbo** — live preview and export on a canvas
- **Tailwind CSS 4** — styling
- **Importmap** — no Node.js, no bundler
- **Kamal 2** — deployed to a VPS via Docker

---

## Development

```bash
bin/setup   # install gems
bin/dev     # start local server (https://noshi.localhost)
bin/rails test
```

Requires Ruby 4.0.

---

## Deployment

```bash
kamal deploy
```

Requires:
- `config/ssl/cert.pem` and `config/ssl/key.pem` (Cloudflare origin cert, gitignored)
- `.kamal/secrets` populated (gitignored — see `.kamal/secrets` comments for what's needed)
- 1Password CLI signed in, AWS CLI configured

See [AGENTS.md](AGENTS.md) for full infrastructure and agent context.
