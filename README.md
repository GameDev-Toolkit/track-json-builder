<h1 align="center">
  <a href="https://gamedev-toolkit.github.io/track-json-builder/">
    <img src="assets/banner.svg?v=2" width="100%" alt="Track JSON Builder — a browser CAD editor for racing circuits" />
  </a>
</h1>

**A precision, browser-based CAD editor for racing circuits that speaks one language: the JSON point format.**

[![CI](https://img.shields.io/github/actions/workflow/status/GameDev-Toolkit/track-json-builder/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/GameDev-Toolkit/track-json-builder/actions/workflows/ci.yml)
[![Deploy](https://img.shields.io/github/actions/workflow/status/GameDev-Toolkit/track-json-builder/deploy-pages.yml?branch=main&style=flat-square&label=deploy)](https://github.com/GameDev-Toolkit/track-json-builder/actions/workflows/deploy-pages.yml)
[![Tests](https://img.shields.io/badge/tests-43%20passing-brightgreen?style=flat-square)](https://github.com/GameDev-Toolkit/track-json-builder/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache_2.0-38bdf8?style=flat-square)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22.22.2-6f7885?style=flat-square)](package.json)
[![Live demo](https://img.shields.io/badge/live-gamedev--toolkit.github.io-38bdf8?style=flat-square)](https://gamedev-toolkit.github.io/track-json-builder/)
[![Circuit catalog](https://img.shields.io/badge/catalog-global--motorsport--circuits--json-38bdf8?style=flat-square)](https://github.com/GameDev-Toolkit/global-motorsport-circuits-json)

> [!NOTE]
> This repository is an **application**, not a reusable logging package. The document below therefore follows the requested
> README skeleton — features, architecture, configuration, deployment — but every code sample, table and diagram
> describes the circuit editor that actually lives here.

Draw a track with Bezier pen tools, sketch it freehand, generate it procedurally, or import it from the community catalog —
then export strictly formatted JSON where `points[0]` is always `{"x": 0.0, "y": 0.0}`. Everything runs client-side:
no accounts, no backend, no telemetry.

> [!TIP]
> **Looking for circuit data?** Ready-made layouts live in
> **[`GameDev-Toolkit/global-motorsport-circuits-json`](https://github.com/GameDev-Toolkit/global-motorsport-circuits-json)** —
> 239 real circuits in exactly the JSON format this editor reads and writes. The editor loads that repository live, so every
> push to it appears in **Track → Ready tracks** without rebuilding the app.

---

## Table of Contents

- [Features](#features)
- [Tech Stack & Architecture](#tech-stack--architecture)
  - [Core stack](#core-stack)
  - [Project structure](#project-structure)
  - [Key design decisions](#key-design-decisions)
  - [Data flow](#data-flow)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Troubleshooting](#troubleshooting)
- [Testing](#testing)
- [Deployment](#deployment)
- [Usage](#usage)
  - [First track in 60 seconds](#first-track-in-60-seconds)
  - [The JSON contract](#the-json-contract)
  - [Import pipeline](#import-pipeline)
  - [Advanced usage](#advanced-usage)
- [Configuration](#configuration)
  - [Storage keys](#storage-keys)
  - [Hard limits](#hard-limits)
  - [Timing constants](#timing-constants)
  - [Environment variables](#environment-variables)
  - [Content Security Policy](#content-security-policy)
- [Related repositories](#related-repositories)
- [License](#license)
- [Contacts & Community Support](#contacts--community-support)

---

## Features

### Drawing and geometry

- **Bezier pen tool** — click to place anchors, drag to pull symmetric tangents, and edit `smooth` / `symmetric` / `corner`
  handle modes per node. Insert a node directly on a segment via De Casteljau subdivision, so the curve shape is preserved
  exactly (no visual snap).
- **Freehand sketching** — stroke capture with Ramer–Douglas–Peucker simplification, Chaikin corner cutting and automatic
  Catmull-Rom handle fitting. Sliders re-run the whole pipeline on the last stroke as a live preview.
- **Procedural generator** — deterministic layouts from a seed with `gp`, `technical`, `highspeed` and `street` profiles,
  configurable turn count, complexity and target length.
- **Node operations** — reverse driving direction, rotate the start/finish node, delete or nudge nodes (arrow keys),
  smooth all nodes, scale the whole circuit to an exact length in meters.
- **Anchor invariant** — `node[0]` is pinned to the world origin `(0, 0)`; every operation that would move it
  (delete, rotate, rebase) silently re-anchors the camera and the reference overlay so nothing jumps on screen.

### Import, export and interoperability

- **Strict JSON export** — two-decimal coordinates, `points[0]` always `{"x": 0.0, "y": 0.0}`, optional duplicate closing
  point, and a deterministic file slug (`Сочи Автодром` → `sochi-avtodrom.json`).
- **Tolerant JSON import** — validates types, detects loop closure from the endpoint gap, warns about moved origins, unknown
  statuses and missing fields, and offers two conversion modes: `smooth` (RDP + Catmull-Rom) and `exact` (lossless corners).
- **Live community catalog** — the `Track` menu lists circuits from
  [`GameDev-Toolkit/global-motorsport-circuits-json`](https://github.com/GameDev-Toolkit/global-motorsport-circuits-json)
  fetched at runtime from the GitHub tree API, with a 30-minute cache, stale-while-offline fallback and rate-limit backoff.
- **Drag & drop** — drop a `.json` file anywhere on the canvas to open it in the import dialog, or drop an image to use it as
  a tracing reference.

### Editor experience

- **60 FPS canvas renderer** — layered track ribbon (shadow, edge, asphalt, grip, dashed centreline), FIA-style apex kerbs,
  direction chevrons, start/finish gate, adaptive metric grid and self-intersection markers. All drawing happens in one
  `requestAnimationFrame` pass against a single `Path2D`.
- **Telemetry** — lap length, bounding box, sample count, minimum corner radius, sharp corner count and self-intersection
  warnings, recomputed live while dragging.
- **Reference overlays** — trace over a satellite image, calibrate its scale against a known distance, move/rotate/fade it and
  lock it in place.
- **Undo / redo** — 60 snapshots, transaction-aware: a whole drag becomes one history step.
- **Persistent workspace** — canvas preferences, panel visibility, language, saved presets and the working document survive a
  reload (`localStorage`, versioned keys, quota-aware writes).
- **Five languages** — English (default), Russian, Spanish, German and French, with locale-aware number formatting and a
  placeholder-parity test that keeps every dictionary in sync.
- **Accessibility** — focus-trapped dialogs with `aria-modal` and focus restoration, `aria-live` toasts, `inert` collapsed
  panels, `prefers-reduced-motion` support and full keyboard operation.

### Engineering quality

- **Typed trust boundaries** — everything from storage, files or the network is `unknown` until rebuilt field by field;
  no `as` casts on external data.
- **Bounded resources** — 8 MB payloads, 20 000 imported points, 4 000 editable nodes, clamped coordinates, capped names and
  tags. A hostile file cannot freeze the tab.
- **Resilient by default** — React error boundary with recovery options, storage failures degrade to in-memory state, network
  failures fall back to cache.
- **Zero backend** — static hosting is enough; the production build ships a strict Content-Security-Policy.

---

## Tech Stack & Architecture

### Core stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Language | **TypeScript 5.8** (`strict`) | `noUnusedLocals` / `noUnusedParameters` enabled |
| UI | **React 19** | Function components, `memo`, `useDeferredValue`, `inert` |
| Build | **Vite 6** | `base: './'` so the same `dist/` works at the domain root and under a sub-path |
| Styling | **Tailwind CSS 4** via `@tailwindcss/vite` | Dark-only CAD theme, no CSS-in-JS runtime |
| Icons | **lucide-react** | Tree-shaken per icon |
| Tests | **Vitest 3** + **@testing-library/react 16** + **jsdom 31** | Node environment for math/storage, jsdom for UI |
| Persistence | `localStorage` behind `src/lib/storage.ts` | Versioned keys, quota detection |
| CI/CD | **GitHub Actions** | `ci.yml` on PRs, `deploy-pages.yml` on `main` |
| Hosting | **GitHub Pages** (reference), any static host | Vercel/Netlify/nginx work unchanged |

Runtime dependency count is deliberately tiny: `react`, `react-dom`, `lucide-react`. There is no state-management library,
no canvas wrapper, no i18n runtime and no CSS framework beyond Tailwind — the editor state machine, the renderer and the
translation layer are all first-party code.

### Project structure

<details>
<summary><b>Full source tree (44 source files, ~10k lines)</b></summary>

```text
track-json-builder/
├── .github/workflows/
│   ├── ci.yml                     # PR gate: typecheck → tests → build
│   └── deploy-pages.yml           # main: build, test, publish to GitHub Pages
├── assets/banner.svg              # Hand-authored README banner (no external fonts)
├── index.html                     # SPA shell (CSP is injected at build time)
├── package.json                   # scripts, engines >= 22.22.2, Apache-2.0
├── tsconfig.json
├── vite.config.ts                 # base './', dev/preview hosts, CSP plugin
└── src/
    ├── main.tsx                   # React root: I18nProvider → ErrorBoundary → App
    ├── App.tsx                    # Editor orchestrator: document state, actions, layout
    ├── config.ts                  # Defaults, hard limits, timing constants, camera bounds
    ├── preferences.ts             # Revivers for persisted editor preferences
    ├── index.css                  # Tailwind entry, CAD scrollbars/sliders, reduced motion
    ├── canvas/
    │   └── renderer.ts            # Pure canvas painter (grid, ribbon, kerbs, nodes, overlays)
    ├── components/
    │   ├── TopBar.tsx             # Brand, Track menu, catalog, layers, language, export
    │   ├── LeftToolbar.tsx        # Tool rail and drawers (pen, freehand, nodes, generator, reference)
    │   ├── RightPanel.tsx         # Metadata, sampling, telemetry, JSON preview, import/export
    │   ├── TrackCanvas.tsx        # Canvas host: camera, input, hit-testing, draft geometry
    │   ├── ImportModal.tsx        # JSON validation and conversion preview
    │   ├── ShortcutsModal.tsx     # Keyboard cheat sheet
    │   ├── Toast.tsx              # aria-live status messages
    │   └── ErrorBoundary.tsx      # Crash screen with reload / discard-autosave
    ├── hooks/
    │   ├── useHistory.ts          # Undo/redo with baseline commits
    │   ├── useDocumentAutosave.ts # Debounced working-document mirror
    │   ├── useSavedPresets.ts     # User-owned preset library
    │   ├── useRemoteCircuits.ts   # Catalog loading, caching, backoff
    │   ├── usePersistentState.ts  # useState + storage + reviver
    │   ├── useEditorShortcuts.ts  # Single global keydown listener
    │   └── useDialogA11y.ts       # Focus trap, Escape, focus restoration
    ├── i18n/
    │   ├── index.tsx              # Provider, translate(), formatNumber(), language registry
    │   ├── locales/{en,ru,es,de,fr}.ts
    │   └── __tests__/i18n.test.ts
    ├── lib/
    │   ├── storage.ts             # Typed localStorage access with quota results
    │   ├── files.ts               # Download, clipboard, size-guarded file reads
    │   ├── dom.ts                 # isEditableElement()
    │   └── __tests__/storage.test.ts
    ├── math/
    │   ├── bezier.ts              # Cubic segments, arc-length LUT, sampling, rebase, reverse
    │   ├── smoothing.ts           # RDP, Chaikin, dedupe, freehand pipeline
    │   ├── generator.ts           # Seeded procedural layouts and track naming
    │   ├── telemetry.ts           # Length, bounds, curvature, self-intersections
    │   ├── serialization.ts       # Strict JSON writer/parser, slug transliteration
    │   ├── document.ts            # Runtime guards and normalisers for untrusted documents
    │   ├── remotePresets.ts       # GitHub catalog client, cache, path validation
    │   ├── vector.ts              # Vec2 maths, adaptive grid step, ID generation
    │   └── __tests__/{trackMath,document}.test.ts
    ├── types/
    │   └── track.ts               # Domain model (nodes, document, stats, overlays, camera)
    └── __tests__/
        └── appSmoke.test.tsx      # jsdom integration tests of the real App
```

</details>

### Key design decisions

**1. One source of truth, many derived views.** `TrackDocument` (`nodes`, `closed`, `metadata`) lives in a single undo-aware
history hook. Sampling, JSON, telemetry and hit-testing geometry are *derived* via `useMemo`; nothing duplicates it.

**2. The canvas never triggers React renders per mouse pixel.** During a drag the canvas writes into mutable refs
(`draftNodesRef`, `hoverRef`, `cameraRef`), repaints through `requestAnimationFrame`, and pushes throttled snapshots
(70 ms) into React state for the telemetry panel. React owns the document; the renderer owns the frame.

**3. Imperative camera, declarative document.** The camera is a ref object because it changes every wheel tick. On resize it
re-anchors by half the delta of the viewport size, which is why the properties panel can animate its width without the track
drifting or looking stretched.

**4. Trust boundaries are explicit.** Storage, dropped files and the GitHub catalog are `unknown`. `src/math/document.ts`
rebuilds them into domain objects (dropping unknown keys, clamping numbers, capping collections). The UI never receives a
raw parsed object.

**5. Everything that can fail has a degraded path.** No storage → in-memory session. GitHub offline or rate-limited →
cached catalog marked `stale`. Clipboard blocked → `execCommand` fallback. Render crash → error boundary with autosave intact.

**6. Translation without a runtime dependency.** A typed dictionary (`TKey = keyof typeof ru`) makes missing keys a compile
error, a stable module-level `t()` serves non-React code (math, networking), and the provider's context value rebuilds on
language change so every consumer re-renders.

### Data flow

```mermaid
flowchart LR
    subgraph Input
        A[Pen / Freehand / Nodes]
        B[Procedural generator]
        C[JSON import]
        D[GitHub catalog]
        E[Saved presets]
    end

    A --> F[(TrackDocument<br/>history stack)]
    B --> F
    C -->|validate + rebuild| F
    D -->|size-capped fetch<br/>path allow-list| F
    E -->|sanitise nodes| F

    F --> G[sampleTrackWorld<br/>Bezier → polyline]
    G --> H[Renderer<br/>Path2D paint]
    G --> I[Telemetry<br/>length, radii, intersections]
    F --> J[buildTrackJsonObject<br/>formatTrackJson]
    J --> K[Right panel: preview, copy, download]
    F --> L[Autosave 600 ms<br/>localStorage tjb:document:v1]
```

<details>
<summary><b>Frame pipeline and persistence pipeline (extended diagrams)</b></summary>

**Rendering pass** — a single `requestAnimationFrame` callback paints every layer from one `Path2D`:

```mermaid
flowchart TD
    P[rAF: drawNow] --> Q[Resize backing store to DPR ≤ 2]
    Q --> R[Background + vignette]
    R --> S[Reference overlay]
    S --> T[Adaptive grid & axes]
    T --> U[buildTrackPath → Path2D]
    U --> V1[Stroke: shadow]
    V1 --> V2[Kerbs + edge + asphalt + grip + centreline]
    V2 --> W[Chevrons, start gate, sample markers]
    W --> X[Nodes, handles, intersections, HUD]
```

**Persistence pass** — writes are debounced and never block the UI:

```mermaid
flowchart LR
    Doc[TrackDocument] -->|useEffect, 600 ms| Debounce{debounce}
    Debounce -->|nodes.length = 0| Remove[remove tjb:document:v1]
    Debounce -->|else| Write[writeJson]
    Write -->|ok| Done[(persisted)]
    Write -->|quota| Warn[error toast on explicit save]
```

</details>

---

## Getting Started

### Prerequisites

| Requirement | Version | Why |
| --- | --- | --- |
| **Node.js** | `>= 22.22.2` | Declared in `engines`; the jsdom 31 test environment requires it |
| **npm** | `>= 10` | Ships with Node 22; the repo commits a `package-lock.json` for `npm ci` |
| A modern browser | Chrome/Edge 120+, Firefox 121+, Safari 17+ | Canvas 2D, `Path2D`, `ResizeObserver`, `inert` |

> [!IMPORTANT]
> Node 20 is **not** supported. jsdom 31 depends on undici 8, which throws at import time on Node < 22
> (`zlib.createZstdDecompress` does not exist). The GitHub Actions workflow pins Node 22 for the same reason.

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/GameDev-Toolkit/track-json-builder.git
cd track-json-builder

# 2. Install the exact dependency tree from the lockfile
npm ci

# 3. Start the dev server (http://localhost:5173, bound to 0.0.0.0 for containers)
npm run dev
```

The editor is now running with hot module replacement. The first load opens on an empty canvas — there are no built-in demo
circuits, by design.

### Troubleshooting

<details>
<summary><b>Common failures, offline install and container build</b></summary>

| Symptom | Cause | Fix |
| --- | --- | --- |
| `TypeError: Cannot read properties of undefined (reading 'bind')` from `undici` | Running on Node 20 | `nvm use 22` (or any 22.22.2+) and re-run |
| `npm ci` fails with `EUSAGE` about an out-of-sync lockfile | `package.json` edited locally | Run `npm install` once to refresh `package-lock.json`, then commit it |
| Blank page on a self-hosted path | Assets requested from `/` while the app lives under a sub-path | Rebuild: `base` is already `'./'`; serve the whole `dist/` directory |
| `ResizeObserver is not defined` in your own test runner | Environment is not jsdom | Use `environment: 'jsdom'` for UI tests, as `src/__tests__/appSmoke.test.tsx` does |
| Canvas stays empty and DevTools shows a CSP violation | A reverse proxy replaced the build-time CSP | Serve the `dist/` produced by `npm run build` unchanged, or relax `connect-src` deliberately |

**Install without the lockfile (not recommended for CI):**

```bash
npm install            # resolves ranges from package.json
```

**Build from source into a static bundle:**

```bash
npm run build          # tsc --noEmit && vite build
npx serve dist         # or: python3 -m http.server -d dist 8080
```

**Run inside a container** (no Dockerfile ships with the repo; this is a working example):

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
```

</details>

---

## Testing

```bash
npm test            # vitest run — full suite, exits non-zero on failure
npm run typecheck   # tsc --noEmit — the same gate CI runs first
npm run build       # typecheck + production bundle smoke test
npm test -- --watch # local development loop
```

Current state: **5 files, 43 tests, all passing.**

| Suite | Environment | Covers |
| --- | --- | --- |
| `src/math/__tests__/trackMath.test.ts` | node | Anchor invariant, export format, closing-point toggle, De Casteljau insertion, reversal/rotation, length scaling, RDP + Chaikin, determinism across seeds, slug transliteration, export→import round-trip |
| `src/math/__tests__/document.test.ts` | node | Coordinate clamping, node/metadata sanitising, collection caps, status allow-list, import size/point/range limits, name truncation |
| `src/lib/__tests__/storage.test.ts` | node | JSON round-trip, corrupted entries, quota detection, unavailable storage, key removal, availability probe |
| `src/i18n/__tests__/i18n.test.ts` | node | Five languages, no empty values, identical `{placeholder}` sets, interpolation, no Cyrillic leaking into English |
| `src/__tests__/appSmoke.test.tsx` | jsdom | English default regardless of browser locale, language switch, preset save, autosave restore, panel persistence, global shortcuts, dialog focus trap |

> [!TIP]
> There is no ESLint/Prettier configuration in the repository yet; formatting is consistent by convention and enforced in
> review. `tsc --noEmit` with `strict`, `noUnusedLocals` and `noUnusedParameters` is the static-analysis gate.

<details>
<summary><b>What the jsdom smoke suite needs from a test environment</b></summary>

`appSmoke.test.tsx` shims the browser APIs jsdom does not implement, so the real `App` can mount:

- `ResizeObserver` — a no-op class, because layout is not simulated;
- `HTMLCanvasElement.getContext` — returns `null`, so the renderer short-circuits;
- `fetch` — rejects with `TypeError`, exercising the offline catalog path;
- `localStorage.clear()` before every test, so autosave, presets and preferences cannot leak between cases;
- `cleanup()` after every test, otherwise duplicate React trees make `fireEvent` ambiguous.

</details>

---

## Deployment

The application is a static bundle: `npm run build` emits `dist/` with relative asset URLs, so it can be served from a domain
root, a sub-path, or a CDN without rebuilding.

### Reference pipeline — GitHub Pages (in this repository)

`.github/workflows/deploy-pages.yml` runs on every push to `main` (and manually):

1. `actions/checkout@v7` and `actions/setup-node@v7` with Node 22 and npm caching;
2. `npm ci` → `npm test` → `npm run build`;
3. `Ensure Pages uses GitHub Actions` — self-heals the Pages source if the site was ever created with “Deploy from a branch”
   (that mode serves raw repository files and produces a blank page);
4. `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, `actions/deploy-pages@v5`.

`.github/workflows/ci.yml` runs the same typecheck/test/build gate on **every pull request** with `contents: read` and
`cancel-in-progress: true`, so a red build blocks review instead of surfacing after merge.

> [!WARNING]
> Never deploy a build produced with an absolute `base` (`/track-json-builder/`) to a domain root, and never serve the
> repository root instead of `dist/`. Both produce the classic white screen: HTML loads, module graph 404s.

### Other targets

<details>
<summary><b>Vercel, Netlify, nginx and offline distribution</b></summary>

**Vercel** — zero configuration: framework preset *Vite*, build command `npm run build`, output directory `dist`, Node 22.

**Netlify** — `netlify.toml`:

```toml
[build]
  command = "npm run build"
  publish = "dist"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

**nginx** — long-lived caching for hashed assets, no caching for the shell:

```nginx
server {
  root /usr/share/nginx/html;
  location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
  location / { try_files $uri /index.html; }
}
```

**Offline** — the bundle has no network dependency for core editing. Only the community catalog requires `api.github.com`
and `raw.githubusercontent.com`; without them the editor silently falls back to the cached listing.

</details>

---

## Usage

### First track in 60 seconds

1. Press **`P`** (pen tool) and click on the canvas — the first click defines the start/finish at `(0, 0)`.
2. Keep clicking to add corners; drag while clicking to pull smooth tangents.
3. When you have at least three nodes, toggle **Closed track** in the right panel (or use the loop switch in the left rail).
4. Watch the **Telemetry** block update: lap length, bounding box, minimum corner radius, self-intersection warnings.
5. Click **Copy** in the right panel, or **Download** to get `your-track.json`.

Alternatively: **Track → Generate** for a procedural layout, **Track → Ready tracks** for a catalog circuit, or drop a `.json`
file onto the canvas.

### The JSON contract

```json
{
  "name": "Albert Park Circuit",
  "disciplines": ["f1"],
  "status": "active",
  "points": [
    {"x": 0.0, "y": 0.0},
    {"x": -16.17, "y": 16.59},
    {"x": -40.22, "y": 21.07}
  ]
}
```

> [!IMPORTANT]
> `points[0]` is **always** `{"x": 0.0, "y": 0.0}`. Coordinates are meters in a right-handed, Y-up world, rounded to two
> decimals. The editor rebases the first point on every export, and reports that rebase as a warning when importing a file
> that starts elsewhere.

| Field | Type | Rules |
| --- | --- | --- |
| `name` | string | Trimmed, 1–120 characters; blank falls back to the localized default name |
| `disciplines` | string[] | Lower-cased, deduplicated, ≤ 12 tags of ≤ 32 characters; defaults to `["f1"]` |
| `status` | string | One of `active`, `historic`, `proposed`, `under_construction`; unknown values import as `active` with a warning |
| `points` | `{x, y}[]` | 2–20 000 finite points, `\|x\|, \|y\| ≤ 5 000 000`; a duplicated first point at the end marks a closed loop |

<details>
<summary><b>Closing-point semantics and loop detection (edge cases)</b></summary>

`SamplingConfig.addClosingPoint` appends a literal `{"x": 0.0, "y": 0.0}` as the last point of a closed track. Consumers
that treat the array as a ring must then drop the duplicate; consumers that stroke it as a polyline get a visibly closed
circuit.

On import the editor classifies the file automatically:

- `hasClosingPoint` — endpoint distance ≤ `max(0.5 m, 25 % of the average segment)`;
- `detectedClosed` — `hasClosingPoint`, or ≥ 6 points whose endpoints are within `max(35 m, 3.5 × average segment)`;
- the raw closing vertex is stripped before nodes are built, and the flag is restored on the next export.

Files with a moved origin, unknown status, missing disciplines or a missing name import successfully and surface each
correction as a warning in the import dialog.

</details>

### Import pipeline

```jsonc
// Import dialog → "Convert as"
"smooth"  // RDP simplify (ε default 2 m) + Catmull-Rom handle fitting — dense GPS traces
"exact"   // every vertex becomes a corner node — lossless, small point counts
```

> [!NOTE]
> Import never mutates the current document until **Confirm** is pressed; the dialog parses and previews live, showing the
> input point count, the resulting node count and the estimated lap length before anything is committed to history.

### Advanced usage

<details>
<summary><b>Keyboard map</b></summary>

| Scope | Keys | Action |
| --- | --- | --- |
| Tools | `P` / `F` / `V` | Pen · Freehand · Node edit |
| Edit | `Ctrl/Cmd + Z`, `Ctrl/Cmd + Shift + Z`, `Ctrl/Cmd + Y` | Undo · Redo (layout-independent, uses `event.code`) |
| Edit | `Delete` / `Backspace` | Delete the selected node, or pop the last pen node |
| Edit | Arrow keys (`Shift` = ×10) | Nudge the selected node by 1 m |
| View | `G` | Toggle grid snapping |
| View | `R` | Reverse the driving direction |
| View | `H` | Fit the camera to the whole track |
| View | Wheel / `Space`+drag / RMB drag / MMB drag | Zoom to cursor / pan |
| Nodes | Double-click (node tool) | Toggle the node between `corner` and `smooth` |
| Nodes | `Alt` + drag a handle | Move one tangent without mirroring the other |
| Any | `?` | Open the shortcut cheat sheet |
| Any | `Esc` | Leave calibration → stop moving the reference → clear selection → close drawer |

</details>

<details>
<summary><b>Using src/math as a library inside the repo</b></summary>

The geometry layer is pure and framework-free, so scripts and future packages can reuse it:

```ts
import { generateProceduralTrack } from './src/math/generator';
import { sampleTrackWorld } from './src/math/bezier';
import { buildTrackJsonObject, formatTrackJson } from './src/math/serialization';
import { computeTrackStats } from './src/math/telemetry';

const nodes = generateProceduralTrack({
  turns: 14, complexity: 0.55, targetLength: 5200, seed: 2026, style: 'gp',
});

const sampling = { mode: 'step' as const, stepMeters: 20, targetCount: 300, addClosingPoint: true };
const { points, totalLength, renderPolyline } = sampleTrackWorld(nodes, true, sampling);

const json = buildTrackJsonObject(
  { name: 'Generated GP', disciplines: ['f1'], status: 'proposed' },
  points,
  sampling.addClosingPoint
);

const stats = computeTrackStats(json.points, renderPolyline, nodes.length, totalLength, true);
console.log(formatTrackJson(json), stats.minRadiusMeters);
```

Every function is deterministic: identical input always yields byte-identical output, which is what the generator and
round-trip tests rely on.

</details>

<details>
<summary><b>Bringing your own circuit catalog</b></summary>

The catalog is a plain GitHub repository of JSON files. Structure defines grouping:
`<discipline>/<folder>/<file>.json` — for example `f1/active/monza.json` → group `F1 · Active`, label `Monza`.

To point the editor at a fork, change `CIRCUITS_REPO` in `src/math/remotePresets.ts` (`owner`, `repo`, `branch`) and add the
new hosts to the `connect-src` directive in `vite.config.ts`. Paths are validated against an allow-list
(`^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*\.json$`, no `..`), so a compromised listing cannot escape the repository prefix.

</details>

---

## Configuration

The editor is configured **in code** (`src/config.ts`) and **per browser** (`localStorage`). There is no server component, so
there is nothing to configure at runtime beyond the build.

### Storage keys

All keys are versioned; a schema change bumps the suffix and the old value is ignored and overwritten.

| Key | Shape | Written by | Purpose |
| --- | --- | --- | --- |
| `tjb:lang:v1` | `"en" \| "ru" \| "es" \| "de" \| "fr"` | `I18nProvider` | Language choice; absent → English |
| `tjb:document:v1` | `{ nodes, closed, metadata }` | `useDocumentAutosave` (600 ms debounce) | Working document mirror; empty canvas removes the key |
| `tjb:saved-presets:v1` | `SavedPreset[]` (≤ 50) | `useSavedPresets` | User-named circuits shown under **Track → My presets** |
| `tjb:circuits-index:v1` | `{ fetchedAt, circuits }` | `fetchCircuitIndex` | Catalog cache, 30-minute TTL, used offline |
| `tjb:overlays:v1` | `CanvasOverlayOptions` | `usePersistentState` | Layer toggles and visual track width |
| `tjb:sampling:v1` | `SamplingConfig` | `usePersistentState` | Export sampling mode |
| `tjb:panel:v1` | `boolean` | `usePersistentState` | Properties panel visibility |

> [!CAUTION]
> These values are user-editable. Everything read back passes through `src/math/document.ts` or a dedicated reviver
> (`src/preferences.ts`); a hand-written entry cannot inject unknown keys or invalid geometry into the editor. Clearing
> site data is always safe.

### Hard limits

| Constant | Value | Guards against |
| --- | --- | --- |
| `maxNodes` | 4 000 | Unusable documents from storage or import |
| `maxImportedPoints` | 20 000 | Multi-megabyte GPS traces |
| `maxImportBytes` / `maxRemoteBytes` | 8 MB | Tab-freezing payloads, from disk or network |
| `maxNameLength` | 120 | Layout breakage from absurd names |
| `maxDisciplines` / `maxDisciplineLength` | 12 / 32 | Tag floods in the metadata editor |
| `maxCoordinateMeters` | 5 000 000 | NaN-adjacent geometry, degenerate projections |
| History depth | 60 snapshots | Unbounded memory growth |
| Saved presets | 50 | Quota exhaustion |
| JSON preview | 80 point rows | DOM blow-up on long tracks (expandable on demand) |

### Timing constants

| Constant | Value | Controls |
| --- | --- | --- |
| `autosaveMs` | 600 | Working-document write debounce |
| `liveSyncMs` | 70 | Drag geometry → React state throttle |
| `hudMs` | 45 | Cursor/zoom HUD refresh |
| `toastMs` | 2 600 | Toast lifetime |
| `downloadUrlTtlMs` | 1 000 | Object-URL revocation delay (Safari needs it) |
| `requestTimeoutMs` | 12 000 | Catalog request budget |

<details>
<summary><b>Editor defaults and full configuration schema</b></summary>

```ts
// src/config.ts — excerpt
export const DEFAULT_SAMPLING =  { mode: 'step', stepMeters: 20, targetCount: 300, addClosingPoint: true };
export const DEFAULT_OVERLAYS =  { showSamplePoints: false, showDirectionArrows: true, showKerbs: true,
                                   showNodes: true, showGrid: true, trackWidthMeters: 14 };
export const DEFAULT_FREEHAND =  { rdpEpsilon: 14, chaikinIterations: 2, smoothHandles: true, autoClose: true };
export const DEFAULT_GENERATOR = { turns: 14, complexity: 0.55, targetLength: 5_200, seed: 2_026, style: 'gp' };
export const CAMERA_LIMITS =    { minZoom: 0.03, maxZoom: 30, maxDevicePixelRatio: 2 };
```

| Parameter | Range | Default | Effect |
| --- | --- | --- | --- |
| `sampling.mode` | `step` \| `count` | `step` | Fixed distance between exported points, or a fixed total count |
| `sampling.stepMeters` | 1–200 | 20 | Distance between points in `step` mode |
| `sampling.targetCount` | 8–5 000 | 300 | Total points in `count` mode |
| `sampling.addClosingPoint` | boolean | `true` | Append `{"x":0,"y":0}` to closed tracks |
| `overlays.trackWidthMeters` | 3–40 | 14 | Visual ribbon width (does not affect export) |
| `freehand.rdpEpsilon` | 0.5–12 m | 14 | Simplification tolerance for a freehand stroke |
| `freehand.chaikinIterations` | 0–4 | 2 | Corner cutting passes |
| `generator.style` | `gp` \| `technical` \| `highspeed` \| `street` | `gp` | Layout family |
| `generator.turns` | 6–32 | 14 | Corner budget |
| `generator.targetLength` | 800–12 000 m | 5 200 | Approximate lap length in meters |
| `camera.minZoom` / `maxZoom` | — | 0.03 / 30 | Zoom clamps (pixels per meter) |

**`vite.config.ts`** — build and dev-server behaviour:

| Option | Value | Reason |
| --- | --- | --- |
| `base` | `'./'` | One bundle for root and sub-path hosting |
| `server.host` / `port` | `0.0.0.0` / `5173` | Container-friendly dev server |
| `preview.port` | `4173` | Production bundle preview |
| `plugins` | `react()`, `tailwindcss()`, `contentSecurityPolicy()` | CSP is injected only during `build` |

</details>

### Environment variables

There are none. The app reads no `import.meta.env` values, no `.env` file is required, and no secrets exist to leak — the
GitHub catalog is public and unauthenticated. Anything deployment-specific belongs to the hosting platform.

### Content Security Policy

The production HTML is served with:

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; font-src 'self' data:;
connect-src 'self' https://api.github.com https://raw.githubusercontent.com;
object-src 'none'; base-uri 'none'; form-action 'none'
```

> [!NOTE]
> The policy is injected by a Vite plugin at build time, never in `index.html`, so the dev server keeps its HMR websocket and
> React Refresh preamble. `style-src 'unsafe-inline'` is required by React inline style attributes; there is no third-party
> script, font or analytics origin in the policy.

---

## Related repositories

| Repository | What it is | Used by the editor |
| --- | --- | --- |
| [`GameDev-Toolkit/global-motorsport-circuits-json`](https://github.com/GameDev-Toolkit/global-motorsport-circuits-json) | Ready-made circuit library in this JSON format (239 files, grouped by series) | Fetched live for **Track → Ready tracks**, cached for 30 minutes |
| [`GameDev-Toolkit/track-json-builder`](https://github.com/GameDev-Toolkit/track-json-builder) | This editor | — |

---

## License

Distributed under the **Apache License 2.0**. See [`LICENSE`](LICENSE) for the full text.

Apache-2.0 permits commercial and private use, modification and redistribution, provided the copyright notice and licence
text are retained and any modified files are marked. It also grants an express patent licence and includes a trademark
clause — no warranty is provided.

The `LICENSE` file ships with the stock Apache-2.0 text; fill in the `Copyright [yyyy] [name of copyright owner]`
placeholder in `LICENSE` before publishing a fork, and keep the attribution in redistributed builds.

```text
Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0
```

---

## Contacts & Community Support

## Support the Project

[![DevsInExile-Studio](https://img.shields.io/badge/Devs_In_Exile-Studio-181717?style=flat-square)](https://devs-in-exile.pages.dev/)
[![Patreon](https://img.shields.io/badge/Patreon-OstinFCT-f96854?style=flat-square&logo=patreon)](https://www.patreon.com/OstinFCT)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-fctostin-29abe0?style=flat-square&logo=ko-fi)](https://ko-fi.com/fctostin)
[![Boosty](https://img.shields.io/badge/Boosty-Support-f15f2c?style=flat-square)](https://boosty.to/ostinfct)
[![YouTube](https://img.shields.io/badge/YouTube-FCT--Ostin-red?style=flat-square&logo=youtube)](https://www.youtube.com/@FCT-Ostin)
[![Telegram](https://img.shields.io/badge/Telegram-FCTostin-2ca5e0?style=flat-square&logo=telegram)](https://t.me/FCTostin)

If you find this tool useful, consider leaving a star on GitHub or supporting the author directly.
