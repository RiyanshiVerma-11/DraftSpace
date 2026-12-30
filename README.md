# DraftSpace — Architectural Floor Plan Studio

DraftSpace is a full-stack interactive 2D CAD floor plan creator, live 3D walkthrough viewer, and architectural cost/ergonomics studio inspired by modern interior design platforms.

![DraftSpace Synchronized 2D CAD and Real-Time 3D Cutaway Studio](docs/screenshots/studio-split.png)
*Synchronized Split 2D CAD & Live 3D Cutaway Studio showing multi-room layouts, dimensions, solar arc, carved 3D Puja Mandir, furnishings, and real-time property inspector.*

---

## Application Showcase

### 1. Interactive Landing Page & Project Workspace

| Landing Page & Live Scaled Plot Preview | Saved Floor Plans Workspace |
| :---: | :---: |
| ![DraftSpace Landing Page](docs/screenshots/landing.png) | ![DraftSpace Projects Dashboard](docs/screenshots/dashboard.png) |
| *Interactive 30×40 ft plot preview with solar arc, compass, and live usable-area metrics.* | *Workspace dashboard with scaled SVG thumbnails, search, JSON import, and AI creation actions.* |

### 2. First-Person 3D Interior Walkthrough (`1.65m` Eye Level)

![First-Person 3D Interior Walk](docs/screenshots/studio-3d-walk.png)
*Eye-level 3D walkthrough (`Ultra` 96° FOV) looking toward the sculpted 3D Puja Mandir and kitchen, complete with live daylight shadows, on-screen Walk Pad, and dynamic sight-cone mini-map.*

### 3. Live Budget-to-Design Optimizer (`₹ Lakhs`)

![Budget-to-Design Live 3D Material Morphing](docs/screenshots/studio-3d-budget.png)
*Drag the target budget across Economy, Standard, Premium, and Luxury Indian finish tiers to morph 3D floors, walls, and furniture materials in real time with savings deltas.*

### 4. 3×3 Vastu Mandala, Room Swapping & NBC India 2016 Auditor

![2D CAD with Vastu Mandala and NBC Compliance](docs/screenshots/studio-vastu-nbc.png)
*2D CAD viewport with the 3×3 Vastu Mandala overlay, room `'i'` Vastu guide badge, Hold & Drag room swapping, and the NBC India 2016 compliance auditor dock.*

### 5. AI Studio & Room Photo Vastu Advisor

| Prompt-to-Floor-Plan (Gemini & Groq) | Room Photo Vastu Orientation Advisor |
| :---: | :---: |
| ![AI Studio Prompt-to-Floor-Plan](docs/screenshots/studio-ai-studio.png) | ![Room Photo Vastu Advisor](docs/screenshots/studio-room-photo.png) |
| *Generate Vastu-aligned layouts from natural-language prompts with Gemini + Groq fallback or local CAD.* | *Upload a room photo, specify room gate facing with live compass alignment, and auto-arrange furniture.* |

---

## Features

- **Parametric Plot Setup & Multi-Unit Precision**
  - Configure plot **Length & Breadth** in `ft`, `in`, `cm`, `m`, or `mm` with lossless millimeter canonical math.
  - Set site **Facing** (`East`, `West`, `North`, `South`), **Front Road** orientation (`Front Bottom` or `North Top`), inward boundary wall thickness, interior wall thickness, wall heights, and door heights.
  - Supports **Square**, **Rectangle**, and **L-Shape** cutouts plus live scaled plot previews.
- **2D Architectural CAD Drafting**
  - Free-draw interior/boundary walls and open-zone **Virtual Dividers** with typed exact lengths (`Enter`), 45°/90° angle lock, magnetic snap, T-junction merging, mitered wall corners, and live above/below/left/right clearances.
  - Automatic closed **Room Detection** (`Room 1`, `Room 2`, ...) with double-click inline renaming and room-type assignment (`living`, `bedroom`, `kitchen`, `bathroom`, `dining`, `study`, `balcony`, `garage`, etc.).
  - Snap Doors, Main Entrances, Sliding Doors, Archways, Windows, Ventilators, Structural Pillars, and scaled Furniture — plus **cross-wall drag & drop** to move any door/window smoothly onto another valid wall with live jamb clearance brackets.
  - **Hold-and-Drag Room Swapping:** Drag any room directly onto another room to swap names, types, 2D fills, 3D floor materials, furniture, and internal MEP items/runs with auto-fit scaling (without moving structural walls).
  - **Puja Temple (3D Mandir) & Human-Scale People:** Dedicated catalog presets with editable **Breadth / Length / Height**, top-down Shikhara mandala glyph, sculpted 3D Mandir assembly (torana arch, bell, diyas, 3-tier Nagara Shikhara), and articulated human-scale figures (`Standing`, `Walking`, `Seated`, `Two People`, `Child`) with 2D clearance rings.
  - **Blueprint Trace & Scale Calibration** (`2-point scale` + Sketch-to-Walls auto-tracer).
- **Real-Time 3D Orbit, Wide 80°+ First-Person Walk & Solar Simulation**
  - Instant Three.js extrusion with procedural wood, marble, tile, brick, plaster, and fabric materials for floors, walls, and furniture.
  - Synchronized **Split 2D/3D** resizable view, **Wide 80°+ 1.65m First-Person Walk** (`Normal 68°`, `Wide 80°`, `Ultra 96°` FOV presets, adaptive up to `106°` in split panes, scroll-wheel FOV adjust, `Full 3D` toggle, `WASD`/arrows/on-screen D-pad + doorway-aware collision + dynamic sight-cone mini-map), and live **Time-of-Day Sunlight & Shadows** (`6:00 AM` – `6:30 PM`).
  - **Multi-Floor Stacking** with ghosted lower-floor walls, pillars, stairs, and plumbing shafts for alignment.
- **India-First AI Vastu Astrologer, Side-by-Side Compare & Context-Aware Chatbot**
  - **Instant Deterministic Vastu Rules Engine** (`vastuRules.ts`): Computes exact compass zones (`North-East` / `Ishanya`, `South-West` / `Nairutya`, `South-East` / `Agni`, etc.) and **front/middle/back depth zoning** relative to plot facing — checking bed headboards, wardrobes, **WC seated facing direction**, staircases, Puja Mandirs, kitchen hobs, doors, and front-vs-rear privacy flow.
  - **Interactive Room `'i'` Vastu Guide & Clickable Item Pills:** Color-coded floating `'i'` badge on every selected room (plus WCAG high-contrast, touchpad-scrollable, selectable popover & **EN / Hinglish toggle**).
  - **Deep AI Vastu Guru (`POST /api/ai/vastu-consult`):** Returns structured issues, recommended placements, and non-destructive **Upay** remedies — with **Save Reports** history persisted per project.
  - **Apply Fixes on a Safe Copy + Side-by-Side Split Compare View:** Never mutates your original plan. Opens a dual synchronized split viewer (**Original** left vs. **Vastu Copy** right) with highlighted `BEFORE` / `FIXED` rings, `This Room` / `Whole House` scope toggle, exact changelog, and `Save & Open Vastu Copy` (syncing active floor snapshot cleanly).
  - **Context-Aware Floating Vastu Chatbot (`POST /api/ai/vastu-chat`):** Bottom-right compact chat widget that sees your entire floor plan, toggles **EN / Hinglish**, renders crisp structured **Already Right (`✓`) / Needs Fix (`⚠`)** cards with `Zone:` & `Face:` badges, proper bold formatting, quick-ask chips, clickable room selection pills, and persistent chat history.
- **Phase 5 Hackathon "Wow Factor" Suite**
  - **Live "Budget-to-Design" Value Engineering Slider:** Drag your target budget (`₹` Lakhs) across 4 Indian finish tiers (**Economy**, **Standard**, **Premium**, **Luxury**) and watch **3D floor, wall, and furniture PBR materials morph live** with real-time savings deltas and undo/redo support.
  - **NBC India 2016 Compliance Auditor:** Audits minimum habitable room areas (`≥ 9.5 m²`) & widths (`≥ 2.4 m`), kitchen & bath minimums, window-to-floor ventilation ratio (`≥ 10%`), ground coverage %, and FAR with exact NBC clause numbers and clickable room highlights.
  - **Airflow & Indian Summer Thermal Comfort Audit:** Traces cross-ventilation openings, flags dead-air pockets, scores West/SW summer heat gain vs. cool NE microclimates, and provides actionable shading/ventilation tips.
  - **Auto-Narrated Client Tour:** Hands-free presentation mode powered by the browser's free offline Web Speech API — steps room-by-room narrating dimensions, Vastu zone & score, and estimated finish cost.
  - **AI Photorealistic Render (`POST /api/ai/render-room`):** Captures the live 3D/2D viewport and uses Gemini image generation with style presets (`Indian Modern`, `Luxury Minimalist`, `Japandi`, `Warm Contemporary`) to produce a **Before / After draggable split slider** with PNG download.
- **Engineering, MEP & Cost BOQ**
  - Toggleable **3×3 Vastu Mandala Grid** and room daylight/ventilation compliance checks.
  - Toggleable **MEP Overlay** (Switchboards, Ceiling Lights, Split ACs, 16A Sockets, Water Points, Drain Shafts, Geysers, and Conduit/Supply/Drain pipe runs).
  - Live **Bill of Quantities (BOQ)** with brickwork masonry, paint area, flooring tiles/wood/marble, openings, columns, MEP counts, and customizable local unit rates (`₹ INR` / `$ USD`).
- **AI Studio (Gemini + Groq Multi-Model Fallback + Local Engine)**
  - **Prompt-to-Floor-Plan:** Generate scaled rooms, open-kitchen dividers, parking bays, doors, windows, Puja Mandir, and furniture from natural-language descriptions.
  - **AI Space & Ergonomics Critic:** Audits door-furniture swing overlaps, narrow passages (`< 90 cm`), blocked windows, trapped rooms, and layout flow.
  - **Blueprint-to-3D Vision:** Traces uploaded blueprint sketches into editable 2D/3D walls.
  - Automatic multi-model fallback chains for both Gemini (`gemini-2.5-flash` → `gemini-2.5-flash-lite` → `gemini-2.0-flash` → `gemini-2.0-flash-lite`) and Groq (`openai/gpt-oss-120b` → `llama-3.1-8b-instant` → `qwen/qwen3-32b` → `meta-llama/llama-4-scout-17b-16e-instruct` → `llama-3.3-70b-versatile`) handle temporary demand spikes gracefully.
- **Export & Client Sharing**
  - Download **PNG Blueprints**, **PDF Architectural Sheets** (with room schedule), **SVG Vector CAD**, **3D Wavefront OBJ**, **BOQ CSV**, **JSON Backup**, or generate public read-only client links (`/view/:shareId`).

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, Three.js, Lucide Icons, jsPDF
- **Backend:** Node.js, Express 4, TypeScript, file-backed JSON storage with token sessions
- **Testing:** Vitest (`17` client test suites / `69` tests covering CAD, room swap, door move, Puja Mandir, walk FOV/people, Vastu rules/auto-fix, Budget optimizer, NBC India compliance, and building physics + `1` server API suite / `3` tests isolated in-memory so `db.json` is never overwritten)

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
npm --prefix client install
npm --prefix server install
```

### 2. Configure Environment Variables (Optional AI Providers)
Copy `.env.example` to `.env` at the repository root and optionally add keys to unlock cloud Gemini & Groq features (DraftSpace also runs offline with its local architectural engine when no keys are provided):

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY=your_gemini_key_here
GROQ_API_KEY=your_groq_key_here
```

### 3. Run Development Servers
```bash
npm run dev
```

- Frontend Web Studio: `http://localhost:5173`
- Backend Express API: `http://localhost:3001`

### 4. Build & Run Tests
```bash
npm run build
npm test
```

---

## Project Structure

- `client/` — React + TypeScript UI, 2D Canvas CAD engine, Three.js 3D viewport, parametric generators, estimators, and exporters
- `server/` — Express API for authentication, floor plan persistence, public sharing, and Gemini/Groq AI endpoints
- `docs/screenshots/` — Real application screenshots captured from the live frontend
- `plan/` — Numerically ordered local roadmap docs (`00_master_roadmap.md`, `01_first_step.md`–`28_twentyeighth_step.md`, gitignored locally)
