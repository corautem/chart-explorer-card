# Development

The card is written in TypeScript with [Lit](https://lit.dev/). Debian's npm 9.2 fails to install the dependencies, so use npm 10 through npx:

```bash
npx npm@10 install
npm run dev        # test page with made-up entities at http://127.0.0.1:5173/
npm test           # unit tests, run in four time zones
npm run check      # headless Chromium: screenshots and scripted clicks (needs chromium)
npm run check:lang # headless Chromium: lists any text the translations do not cover
npm run lang       # rewrite src/lang/en.json from the English in the code
npm run build      # type check, build the card and the editor to dist/, print file sizes
npm run maker      # the effect maker as a test page
npm run build:maker                # the effect maker as one file, dev-output/effect-maker/effect-maker.html
node tools/effect-maker/check.mjs  # headless Chromium: makes an effect in the built page (run build:maker first)
```

The build workflow publishes the effect maker on the repository's GitHub Pages site with each push to `main`. It is not a release file, because HACS copies every file of a release into each install.

The test page takes query parameters: `theme=dark`, `width=390`, `delay=4000` (slow replies), `fail=1` (failed replies), `only=1` (one card), `perf=1` (load check with eight sensors), `editor=1` (the visual editor beside the first card, with simple stand-ins for Home Assistant's form fields), `set={"corner_radius":0}` (a JSON object merged into every card's config and the editor's, so a setting shows without editing the page).


The language files and how to correct them are described in [Translating](translating.md).
