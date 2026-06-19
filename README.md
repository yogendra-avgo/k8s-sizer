# k8s-sizer — Kubernetes Node Sizing Tool (VKS Edition)

A browser-based tool for sizing Kubernetes worker node infrastructure across multiple clusters and node pools. Models CPU, RAM, storage, platform services, VKS add-ons, DaemonSet overhead, and bin-packing.

## Prerequisites

| Requirement | Version             |
| ----------- | ------------------- |
| Node.js     | ≥ 18                |
| npm         | ≥ 9                 |
| TypeScript  | ≥ 5 (`npm install`) |

## Setup
![alt text](image.png)
```bash
npm install
```

## Dev workflow

| Command             | What it does                                                |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev`       | Serve `src/` locally via `npx serve` — hot-reload on save   |
| `npm run build`     | Bundle `src/` → single `dist/index.html` (inlines CSS + JS) |
| `npm run watch`     | Like build, but re-runs on any `src/` change                |
| `npm test`          | Run algorithm unit tests                                    |
| `npm run typecheck` | Check JS files against `tsconfig.json` + `types.d.ts`       |

## Project layout

```
src/
  index.html          — app shell + HTML structure
  styles.css          — all styles (no inline styles in JS)
  js/
    config.js         — APP_CONFIG: platform services, VKS add-ons, templates
    state.js          — global mutable state (pools, workloads, clusters)
    clusters.js       — cluster CRUD + sidebar rendering
    pools.js          — pool CRUD + platform services / add-on DOM rendering
    workloads.js      — workload CRUD + table rendering + CSV/JSON import/export
    algorithm.js      — pure computeSizing() engine (no DOM, no globals — fully tested)
    results.js        — calculateSizing() DOM wrapper + buildComparisonTable() renderer
    gui.js            — window.onload bootstrap + minor UI helpers
    types.d.ts        — TypeScript interfaces for all shared data shapes
tests/
  algorithm.test.js   — Node.js built-in test runner, fixture-based
  fixtures/           — input/expected JSON pairs
dist/
  index.html          — self-contained build output (gitignored except .gitkeep)
```

## Architecture notes

- **`computeSizing()`** in `algorithm.js` is a pure function — no DOM, no globals. All tests run against it directly.
- All shared data shapes are declared in `src/js/types.d.ts`. VSCode resolves these automatically via `tsconfig.json`.
- `npm run typecheck` uses `tsc --noEmit` to verify JSDoc annotations and global declarations without emitting any files.
- The build step (`build.js`) is a plain Node.js script — it inlines CSS and concatenated JS into a single `dist/index.html` for easy distribution.
