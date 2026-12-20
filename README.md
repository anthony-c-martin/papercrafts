# Snowflake Maker

A small offline-capable PWA for making paper snowflake templates for kids.

- Pick 3, 4 or 6 points, start from a preset design or a blank sheet.
- Draw cuts on the **folded paper** (left) and see the **unfolded snowflake** update live (right).
- When a cut separates the folded paper, the largest piece stays and the smaller pieces are discarded. Undo brings them back.
- **Print template** or **Save PDF** to get a page with a folding square, the cut lines, folding steps and a preview.

## Develop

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
