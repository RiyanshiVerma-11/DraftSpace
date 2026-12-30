# DraftSpace — Full-Stack 2D CAD, 3D Walkthrough & Architectural AI Studio

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-0.173-000000?logo=threedotjs&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)
![Vitest](https://img.shields.io/badge/Tests-93_Passing_(21_Suites)-6E9F18?logo=vitest&logoColor=white)
![Deploy](https://img.shields.io/badge/Deploy-Render_Ready-46E3B7?logo=render&logoColor=black)

**DraftSpace** is a full-stack interactive architectural floor-plan studio that combines a **custom 2D CAD geometry engine**, a **synchronized real-time Three.js 3D editor & walkthrough**, **automated MEP routing**, **NBC India 2016 / Vastu compliance engines**, **live ₹ budget-to-material morphing**, and a **resilient multi-provider AI pipeline (Gemini + Groq)** — all running smoothly with an offline-capable local engine.

[Showcase](#application-showcase) · [Engineering Highlights](#engineering-highlights) · [Architecture](#architecture) · [API Overview](#api-overview) · [Tech Stack](#tech-stack) · [Getting Started](#getting-started) · [Deployment](#deployment-render)

---

![DraftSpace Synchronized 2D CAD and Real-Time 3D Cutaway Studio](docs/screenshots/studio-split.png)
*Synchronized split 2D CAD & live 3D cutaway studio with multi-room layouts, dynamic solar shadows, sculpted 3D Puja Mandir, live dimensions, and property inspector.*

---

## Why This Project Stands Out

| Area | What I Engineered |
| :--- | :--- |
| **Custom 2D CAD Engine** | Pure TypeScript geometry kernel (`millimeter`-canonical math, lossless unit conversion across `ft`/`in`/`cm`/`m`/`mm`), T-junction wall merging, mitered corners, closed-polygon room detection, hold-and-drag room swapping, and free cross-wall door/window dragging with live jamb clearance brackets. |
| **Live 3D Editor & Walkthrough** | Persistent WebGL Three.js scene with split 2D/3D editing, direct 3D object dragging & selection outlines, Orbit Rotate/Tilt/Zoom sliders & pan scrollbars, `1.65 m` wide-FOV (`68°`–`96°`, adaptive up to `106°`) first-person walk with doorway-aware wall collision & sight-cone mini-map, plus animated solar shadows. |
| **Automated MEP Routing** | Orthogonal, wall-hugging auto-router (`mepAutoRouter.ts`) that wires electrical switchboards/conduits and routes plumbing supply/drain runs across rooms, synced directly to live BOQ estimates and undo/redo history. |
| **Domain Intelligence** | Deterministic **Vastu rules engine** + safe-copy side-by-side compare view, **NBC India 2016 compliance auditor** (clause-level checks for room minimums, ventilation, coverage & FAR), **airflow/summer heat comfort analyzer**, and a **Budget-to-Design slider** that morphs 3D PBR finishes live across `₹` tiers. |
| **Resilient AI Pipeline** | Express AI proxy with automatic multi-model fallback chains for **Gemini** and **Groq** (active 2026 models), JSON fence/thought-tag stripping, parse-error retry loops, and local CAD fallbacks when no API keys are configured. |
| **Testability & Reliability** | **93 automated Vitest tests across 21 suites** (`20` client core suites / `90` tests + `1` isolated server API suite / `3` tests that never mutate `db.json`), TypeScript strict builds (`tsc -b`), and single-service Render deployment. |

---

## Application Showcase

### 1. Interactive Landing Page & Project Workspace

| Landing Page & Live Scaled Plot Preview | Saved Floor Plans Workspace |
| :---: | :---: |
| ![DraftSpace Landing Page](docs/screenshots/landing.png) | ![DraftSpace Projects Dashboard](docs/screenshots/dashboard.png) |
| *Interactive 30×40 ft plot preview with solar arc, compass, and live usable-area metrics.* | *Workspace dashboard with scaled SVG thumbnails, search, JSON import, and AI creation actions.* |

### 2. First-Person 3D Interior Walkthrough (`1.65 m` Eye Level)

![First-Person 3D Interior Walk](docs/screenshots/studio-3d-walk.png)
*Wide `96°` FOV walkthrough looking toward the sculpted 3D Puja Mandir and kitchen, featuring live daylight shadows, an on-screen Walk Pad, doorway-aware collision, and a dynamic sight-cone mini-map.*

### 3. Live Budget-to-Design Optimizer (`₹ Lakhs`)

![Budget-to-Design Live 3D Material Morphing](docs/screenshots/studio-3d-budget.png)
*Drag the target budget across Economy, Standard, Premium, and Luxury Indian finish tiers to morph 3D floors, walls, and furniture materials in real time with instant savings deltas and undo/redo support.*

### 4. 3×3 Vastu Mandala, Room Swapping & NBC India 2016 Auditor

![2D CAD with Vastu Mandala and NBC Compliance](docs/screenshots/studio-vastu-nbc.png)
*2D CAD viewport featuring the 3×3 Vastu Mandala overlay, room `'i'` Vastu guide badge, Hold & Drag room swapping, and the clause-referenced NBC India 2016 compliance auditor dock.*

### 5. AI Studio — Prompt-to-Floor-Plan (Gemini & Groq)

![AI Studio Prompt-to-Floor-Plan](docs/screenshots/studio-ai-studio.png)
*Generate scaled, Vastu-aligned layouts from natural-language prompts via Gemini + Groq multi-model fallback or the built-in local architectural engine.*

---

## Engineering Highlights

### Parametric 2D CAD & Smart Interactions
- **Lossless Canonical Math:** All geometry computes in millimeters internally and converts cleanly between `ft`, `in`, `cm`, `m`, and `mm` (`units.ts`).
- **Real Wall Topology:** Free-draw walls and open-zone virtual dividers with typed exact lengths (`Enter`), smart 90° magnetic snap, T-junction splitting/merging, mitered corners (`geometry.ts`, `wallOps.ts`), and automatic closed-polygon room detection (`roomDetector.ts`).
- **Frictionless Door & Window Editing:** Drag any door or window smoothly anywhere along its wall or onto another valid wall without being trapped at the midpoint, with live jamb clearance brackets and corner safety clamping (`hitTest.ts`).
- **Hold-and-Drag Room Swapping:** Drag one room onto another to swap names, types, 2D fills, 3D materials, furniture, and internal MEP items/runs with auto-fit scaling — without moving structural walls (`roomSwap.ts`).
- **Rich Architectural Catalog:** Reversible/adjustable L, U, double-sink & open kitchen slabs (`kitchenCabinets.ts`), joinable/mergeable staircases (`stairs.ts`), sculpted **3D Puja Mandir** (torana arch, bell, diyas, 3-tier Nagara Shikhara), and articulated human-scale figures for instant spatial context.

### Synchronized 3D Scene & Direct Editing
- **Persistent WebGL Engine:** Scene state updates incrementally without tearing down the Three.js renderer (`Scene3DView.tsx`, `placement3d.ts`). Drag furniture, doors/windows, pillars, and MEP points directly in 3D with bounding-box outlines, floor rings, and 60 fps visual tracking.
- **Precision Camera Controls:** Orbit **Rotate / Tilt / Zoom** sliders, left/right & top/bottom edge pan scrollbars, clickable sight-cone mini-map focus, plus Walk Yaw/Pitch/FOV controls (`cameraMath.ts`).
- **Multi-Floor & Solar Simulation:** Stack multiple stories with ghosted lower-floor alignment guides and live `6:00 AM`–`6:30 PM` daylight shadows (`sunlight.ts`).
- **Hands-Free Client Tour:** Offline browser **Web Speech API** presentation mode gliding room-by-room while narrating dimensions, Vastu scores, and estimated costs (`clientTour.ts`).

### MEP Auto-Routing, Building Physics & Cost Estimation
- **Automated Electrical & Plumbing Router (`mepAutoRouter.ts`):** Generates orthogonal, wall-hugging conduit runs between switchboards, lights, fans/ACs, and sockets, plus water-supply and drain lines for kitchens and baths — re-routing cleanly on edits with undo/redo snapshots.
- **Live Bill of Quantities (`estimator.ts`):** Calculates masonry, paint area, floor finishes, openings, structural columns, and MEP fixture/run counts with customizable `₹ INR` / `$ USD` rates and CSV export.
- **NBC India 2016 Compliance & Thermal Comfort (`nbcCompliance.ts`, `buildingPhysics.ts`):** Flags minimum habitable area/width violations, window-to-floor ventilation ratios (`≥ 10%`), ground coverage/FAR, cross-ventilation flow, and West/SW summer heat-gain pockets directly on the 2D canvas.

### India-First Vastu Engine & Safe-Copy Diffing
- **Deterministic Rules (`vastuRules.ts`):** Scores compass zones (`Ishanya`, `Agni`, `Nairutya`, etc.) and front/middle/back depth zoning relative to plot facing — covering beds, wardrobes, **WC seated facing direction**, staircases, Mandirs, kitchen hobs, and entrances.
- **Non-Destructive Auto-Fix & Compare (`vastuAutoFix.ts`):** Never mutates the original plan; opens a synchronized side-by-side **Original vs. Vastu Copy** diff view with `BEFORE`/`FIXED` rings, changelog, and optional `Save & Open Vastu Copy`.
- **Context-Aware Vastu Guru & Chat:** EN / Hinglish advice (`POST /api/ai/vastu-consult`, `POST /api/ai/vastu-chat`) with saved per-project reports and structured **Already Right / Needs Fix** cards.

### Resilient AI Integration & Exports
- **Automatic Fallback Chains (`llmProviders.ts`):**
  - **Gemini JSON:** `gemini-3.5-flash-lite` → `gemini-3.5-flash` → `gemini-3.1-flash-lite` → `gemini-2.5-flash` → `gemini-flash-lite-latest` → `gemini-flash-latest`
  - **Groq Vision / Text:** `qwen/qwen3.8-27b` / `openai/gpt-oss-120b` → Llama 4 / Llama 3.3 / 3.1 fallbacks
  - **Gemini Image Render (`/api/ai/render-room`):** `gemini-2.5-flash-image` → `gemini-3.1-flash-lite-image` → `gemini-3.1-flash-image` → preview fallbacks
- **AI Tools Included:** Prompt-to-Floor-Plan, AI Space & Ergonomics Critic, Blueprint-to-Walls Vision Trace, Vastu Consult/Chat, and Photorealistic 3D Viewport Render (before/after split slider).
- **Multi-Format Export (`exporter.ts`):** **PNG Blueprint**, **PDF Architectural Sheet** (with room schedule via jsPDF), **SVG Vector CAD**, **3D Wavefront OBJ**, **BOQ CSV**, **JSON Backup**, and public read-only share links (`/view/:shareId`).

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React 19 + Vite + TypeScript)"]
        UI["Studio UI & Inspector<br/>(Tailwind v4 + Mobile Drawers)"]
        Store["Zustand Store<br/>(Undo/Redo + Multi-Floor Sync)"]
        Core["Pure TS Core Engines<br/>(CAD · MEP · Vastu · NBC · BOQ · Physics)"]
        C2D["2D Canvas CAD Renderer"]
        C3D["Three.js WebGL 3D Engine<br/>(Orbit · Walk · Direct Edit)"]
        UI <--> Store
        Store <--> Core
        Store <--> C2D
        Store <--> C3D
    end

    subgraph Server["Backend (Node.js 20 + Express 4 + TS)"]
        API["REST API<br/>(/api/auth · /api/projects · /api/ai)"]
        DB["JSON Persistence<br/>(Configurable DATA_DIR)"]
        LLM["AI Provider Router<br/>(Multi-Model Fallback + JSON Repair)"]
        API <--> DB
        API <--> LLM
    end

    Client <-->|"HTTP / JSON + Token Auth"| API
    LLM <-->|"Optional Cloud Keys"| Providers["Google Gemini & Groq APIs"]
```

---

## API Overview

| Group | Method & Endpoint | Purpose |
| :--- | :--- | :--- |
| **Health** | `GET /api/health` | Service readiness probe for Render / Docker health checks |
| **Auth** | `POST /api/auth/register` · `/login` · `/demo` · `/logout`, `GET /api/auth/me` | Token-based user accounts plus instant demo session |
| **Projects** | `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/:id`, `POST /api/projects/:id/duplicate` | Full CRUD persistence for multi-floor projects |
| **Sharing** | `POST/DELETE /api/projects/:id/share`, `GET /api/projects/public/:shareId` | Public read-only client floor-plan share links |
| **AI Studio** | `GET /api/ai/status`, `POST /api/ai/generate-plan`, `/critic`, `/trace-blueprint`, `/vastu-consult`, `/vastu-chat`, `/render-room` | Cloud AI endpoints with fallback chains & status check |

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, Zustand 5, Three.js, React Router 7, Lucide Icons, jsPDF
- **Backend:** Node.js 20+, Express 4, TypeScript 5.7, CORS, file-backed JSON store (`DATA_DIR`-configurable)
- **Testing & Build:** Vitest 3 (`20` client suites / `90` tests + `1` server suite / `3` isolated in-memory API tests), `tsc -b && vite build`

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
npm --prefix client install
npm --prefix server install
```

### 2. Configure Environment Variables *(Optional for AI Features)*
DraftSpace runs fully offline with its local architectural engine when no keys are provided. To enable Gemini/Groq features, copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY=your_gemini_key_here
GROQ_API_KEY=your_groq_key_here
```

### 3. Start Development Servers
```bash
npm run dev
```

- **Frontend Studio:** `http://localhost:5173`
- **Backend Express API:** `http://localhost:3001`

### 4. Run Tests & Production Build
```bash
npm test
npm run build
```

---

## Deployment (Render)

Includes a ready-to-use [render.yaml](render.yaml) blueprint for **single-service deployment**, where Express serves both `/api/*` and the compiled `client/dist` SPA on one port:

- **Build command:** `npm install --include=dev && npm run build:render`
- **Start command:** `npm start`
- **Health check:** `/api/health`
- **Optional env vars:** `GEMINI_API_KEY`, `GROQ_API_KEY`, `DATA_DIR`, `CORS_ORIGIN`

---

## Project Structure

```text
├── client/
│   └── src/
│       ├── canvas/          # 2D Canvas renderer, hit-testing, Three.js scene, PBR materials & 3D furniture
│       ├── components/      # Studio UI, Inspector, ToolRail, modals, smart docks & plot wizard
│       ├── core/            # 28 pure-TS engines (CAD, MEP router, stairs, cabinets, Vastu, NBC, BOQ, physics, export)
│       │   └── __tests__/   # 20 Vitest suites (90 tests)
│       ├── pages/           # Landing, Auth, Dashboard, Studio & Public Share pages
│       └── store/           # Zustand state, undo/redo history & multi-floor sync
├── server/
│   └── src/
│       ├── ai/              # Gemini & Groq multi-model fallback router with JSON repair
│       ├── routes/          # Auth, project CRUD/share & AI proxy endpoints
│       └── __tests__/       # Isolated in-memory API test suite (3 tests)
├── docs/screenshots/        # Live frontend screenshots
└── render.yaml              # Single-service Render deployment blueprint
```
