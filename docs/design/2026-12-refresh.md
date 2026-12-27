# Noshi refresh, December 2026

**Why:** the site worked but looked dated, and the export depended on screen
size. Goal: something simple and modern we are proud of. Approved 2026-12-26.

**Not changing:** Rails + Stimulus + importmap, accounts, billing, the JSON API,
existing URLs, saved noshi. No new framework, no external requests.

## Approach

Considered: (a) restyle only, which keeps the export bugs; (b) a new frontend
framework, which adds nothing here; (c) **chosen**: keep the stack, rewrite the
preview, restyle everything.

- `noshi_canvas.js` draws a noshi on a canvas. The preview, the download, the
  print sheet and saved-noshi thumbnails all call it, so they always match.
- Downloads are exact 300 dpi: B5 3035×2150, A4 3508×2480, on any device.
- Text is drawn, never inserted as HTML, so links cannot inject markup.
- The form is the only state. Position sliders hold the text positions;
  "auto" until moved. Positions are now saved (`omotegaki_y`, `names_y`).
- `NoshiCatalog` knows each design's knot and each occasion's usual knot. A new
  occasion picks a matching design, or shows a note if the user chose their own.
- `ntype` is 1-based everywhere (the form used to show design n+1).
- The mincho font is split by `unicode-range`; a second small font holds its
  vertical glyphs, because canvas has no vertical writing mode.
- Look: white, ink, one vermilion from the mizuhiki. Tailwind 4.

## Order

Fonts and artwork → catalog and model → canvas and controller → main screen →
other pages → tests → docs. Gate: `bin/rails prebuild`.
Untouched: auth and permission checks, Stripe code, schema (no migration).
