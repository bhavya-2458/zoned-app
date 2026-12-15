# Dev Server Startup & Vite WebSocket Fix

Resolve the dev server startup failure and eliminate the `[vite] Error: WebSocket closed without opened.` runtime error in Zoned's hosted preview environment without altering any app features, UI, or production PWA capabilities.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> **Recommended Defaults Ready for Approval**
> - **Disable HMR WebSockets in Dev Middleware**: Explicitly disable Vite's Hot Module Replacement WebSocket client in Express middleware mode so the browser never attempts a blocked WebSocket handshake across the preview proxy.
> - **Production-Only PWA Service Worker**: Turn off the dev-mode service worker generator so preview boot is fast and never serves stale cached assets, while keeping full offline PWA installability and Workbox caching intact for production builds.

---

## 1. Overview & Core Concept

- **What It Does**: Stabilizes Zoned's development server boot on port `3000` and removes the broken Vite HMR WebSocket connection attempt that triggers a runtime error in the preview console.
- **Target Audience / Persona**: Anyone opening or previewing Zoned in the hosted development environment, as well as end users installing the production PWA.
- **Key Value**: Fast, predictable server startup and a completely clean browser console with zero WebSocket errors or stale dev service-worker interference.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. Server starts immediately and binds cleanly to port `3000` with `/api/health` responding `200 OK`.
  2. Opening the preview loads Zoned directly into its matte editorial Home experience with zero WebSocket errors in the console or error overlay.
  3. All existing Zoned flows—Music & Video playback, Google Drive integration, Kinetic Lyrics, Flow, 3D Globe, Library, Taste Profiles, and Settings—remain completely untouched.
- **Visual Identity & Theme**:
  - *Preserved 100%*: No visual, typographic (`Cormorant Upright` / `Plus Jakarta Sans`), color token (`#09090B` obsidian canvas, `#7B1E30` matte oxblood, `#6E354B` matte plum-rose), or layout changes are introduced.
- **Interactive Feedback & Motion**:
  - Eliminates unexpected Vite client reconnect loops and prevents stale dev service workers from caching broken bundles across preview restarts.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Explicitly Disable Vite HMR in Express Middleware Mode**
  - *Chosen Approach*: Pass `hmr: false` (and disable redundant file watching when HMR is disabled) directly into the Vite middleware configuration alongside the environment guard.
  - *Why*: The hosted preview proxy forwards HTTP traffic to port `3000` and does not run Vite's standalone HMR WebSocket server (`localhost:5173` / `24678`). Without `hmr: false`, Vite injects a client script that opens a WebSocket back to the preview URL, immediately fails, and throws `Error: WebSocket closed without opened.`.
  - *Alternatives Considered*: Attaching a custom HTTP upgrade WebSocket server to Express. Passed over because HMR is intentionally disabled in this hosted runtime environment and adding a WebSocket listener adds unnecessary startup complexity.

- **Decision 2: Keep PWA Service Worker Enabled for Production Builds Only**
  - *Chosen Approach*: Disable dev-mode service worker generation during local/preview development while preserving the full Web App Manifest, icons, and Workbox offline precaching for production builds.
  - *Why*: Running Workbox service worker generation inside dev startup slows server initialization and injects a dev service worker registration script that can intercept requests or cache stale dev scripts across restarts.
  - *Alternatives Considered*: Leaving dev service worker active. Passed over because it adds startup latency and risks stale asset caching during iterative previews.

- **Decision 3: Hardened Server Startup & Port Binding**
  - *Chosen Approach*: Respect `process.env.PORT` with a default fallback to `3000`, wrap async server startup in structured error handling so any initialization failure logs clearly instead of failing silently, and verify both `/api/health` and the main app route after restarting the dev server.
  - *Why*: Guarantees reliable server startup diagnostics and immediate confirmation that port `3000` is healthy.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Request Flow

```
┌────────────────────────────────────────────────────────────────────────┐
│                      Hosted Preview Proxy (HTTPS)                      │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP (Port 3000)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Express Server (Port 3000 / 0.0.0.0)                 │
│  ┌──────────────────────────────┐   ┌───────────────────────────────┐  │
│  │  API & Health Routes         │   │  App Delivery Layer           │  │
│  │  • GET  /api/health          │   │  • Dev: Vite Middleware       │  │
│  │  • GET  /api/mix_cover/*     │   │    (middlewareMode: true,     │  │
│  │  • POST /api/lyrics/*        │   │     hmr: false, no dev SW)    │  │
│  │  • GET  /api/video/*         │   │  • Prod: Static dist +        │  │
│  │  • Strict JSON 404 guard     │   │    Full Workbox PWA SW        │  │
│  └──────────────────────────────┘   └───────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- No client state, IndexedDB caches, `localStorage` tokens, or Firestore schemas are modified.
- All existing backend proxy endpoints remain unchanged and strictly bounded to their allowlisted upstream hosts.

### Interactive Component & State Mapping

- **Server Boot Sequence**: Initialize Express routes → attach Vite SPA middleware with `hmr: false` in non-production mode (or static production bundle in production) → bind to `0.0.0.0:${PORT || 3000}` → catch and log any startup errors cleanly.
- **Verification Loop**: Run typecheck (`lint`) and production bundle build (`compile`) together, restart the managed dev server, confirm `GET /api/health` returns `200 OK`, and confirm the rendered preview HTML no longer injects a failing HMR WebSocket client or dev service worker.
