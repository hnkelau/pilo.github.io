# pilo.ai

Static site on GitHub Pages (served as-is from `main`, `.nojekyll`, custom domain via `CNAME`). Pushing to `main` deploys; the Pages cache is 10 min.

## Files

| path | what |
|---|---|
| `content.js` | `CONTENT`: all page copy and font sizes (desktop + mobile ≤599px). Edit this, not the HTML. Sizes become CSS vars `--desktop-*` / `--mobile-*`. |
| `index.html` | Markup with empty slots, filled from `CONTENT` by an inline script. Page CSS, typewriter, PostHog init. `<title>`/meta/OG tags stay hard-coded (social scrapers don't run JS). |
| `pipeline.js` / `pipeline.css` | Lineage background animation and settings menu. See `docs/lineage.md`. |
| `404.html` | Standalone. |

## Run locally

```sh
python3 -m http.server 8000
```

`?seed=N` makes the layout reproducible.

## Conventions

- No build tooling, no dependencies, no comments in code.
- Nothing logged to the console.
- Animate only `transform` and `opacity` (WAAPI). Use `later()` instead of `setTimeout` in the scene, so it pauses with the tab.
- Analytics: PostHog with `autocapture` off. Explicit events are `cv_downloaded`, `menu_opened`, `menu_closed`, `menu_scheme_changed`, `menu_influx_changed` and `menu_level_changed`.
