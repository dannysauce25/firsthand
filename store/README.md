# Chrome Web Store assets

- `screenshots/`: five 1280×800 listing screenshots (example data only).
- `promo/`: small promo tile (440×280) and marquee (1400×560).
- `node store/render.cjs` makes all of them again from the real extension (needs Playwright).
- Build the upload zip with `scripts/package.sh` (writes `dist/firsthand-<version>.zip`,
  manifest at the root, no tests or source art).
