# Snowflake Maker

A small offline-capable PWA for making paper snowflake templates for kids.

- Pick 3, 4 or 6 points and start with Star, Fern, Lace, Spiky, or a blank sheet. Preset cuts start from an edge, so there's no need to pierce the middle of the paper.
- Choose **Random** for a new angular design with edge cuts and enough space between them to hold the snowflake together. Undo restores your previous design.
- Draw cuts on the **folded paper** (left) and see the **unfolded snowflake** update live (right).
- **Lines** is the default tool: click or tap to place sharp corners and cut exactly along the path. A cut applies only when it frees a piece. Tap the first point to close a loop, or use **Cancel cut** to discard the draft. Choose **Freehand** for rounded cuts with adjustable widths.
- When a cut separates the folded paper, the largest piece stays and the smaller pieces are discarded. Undo brings them back.
- **Print template** or **Save PDF** to get a page with a folding square, the cut lines, folding steps and a preview.
- **Share link** copies (or, on phones, shares) a link with the design stored in the URL hash. Opening it loads the points, cuts and paper size.

## Develop

The web UI uses Tailwind CSS through Vite. Custom CSS handles the drawing surfaces and print layout.

```sh
npm install
npm run dev       # local dev server
npm run build     # type-check + production build into dist/
npm run preview   # serve dist/ (service worker / offline mode only runs in this build)
```

On Node 22.18 or newer, run `node --test` to check the cut geometry.

## Deploy to GitHub Pages

Push to `main` on GitHub, then in **Settings → Pages** set **Source** to **GitHub Actions**.
The workflow in `.github/workflows/deploy.yml` builds and publishes `dist/`. The build uses relative
paths, so it works from a project sub-path such as `/papercrafts/`.
