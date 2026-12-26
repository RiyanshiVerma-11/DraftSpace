# DraftSpace — Architectural Floor Plan Studio

DraftSpace is a full-stack interactive 2D CAD floor plan creator, live 3D walkthrough viewer, and architectural cost/ergonomics studio inspired by modern interior design platforms.

## Features

- **Parametric Plot Setup & Multi-Unit Precision**
  - Configure plot **Length & Breadth** in `ft`, `in`, `cm`, `m`, or `mm` with lossless millimeter canonical math.
  - Set site **Facing** (`East`, `West`, `North`, `South`), **Front Road** orientation (`Front Bottom` or `North Top`), inward boundary wall thickness, interior wall thickness, wall heights, and door heights.
  - Supports **Square**, **Rectangle**, and **L-Shape** cutouts plus live scaled plot previews.
- **2D Architectural CAD Drafting**
  - Free-draw interior/boundary walls and open-zone **Virtual Dividers** with typed exact lengths (`Enter`), 45°/90° angle lock, magnetic snap, T-junction merging, mitered wall corners, and live above/below/left/right clearances.
  - Automatic closed **Room Detection** (`Room 1`, `Room 2`, ...) with double-click inline renaming and room-type assignment (`living`, `bedroom`, `kitchen`, `bathroom`, `dining`, `study`, `balcony`, `garage`, etc.).
  - Snap Doors, Main Entrances, Sliding Doors, Archways, Windows, Ventilators, Structural Pillars, and scaled Furniture.
  - **Blueprint Trace & Scale Calibration** (`2-point scale` + Sketch-to-Walls auto-tracer).
- **Real-Time 3D Orbit, 1.65m First-Person Walk & Solar Simulation**
  - Instant Three.js extrusion with procedural wood, marble, tile, brick, plaster, and fabric materials for floors, walls, and furniture.
  - Synchronized **Split 2D/3D** resizable view, **1.65m First-Person Walk** (`WASD`/arrows/on-screen D-pad + doorway-aware collision + interactive mini-map), and live **Time-of-Day Sunlight & Shadows** (`6:00 AM` – `6:30 PM`).
  - **Multi-Floor Stacking** with ghosted lower-floor walls, pillars, stairs, and plumbing shafts for alignment.
- **Engineering, MEP, Vastu & Cost BOQ**
  - Toggleable **3×3 Vastu Mandala Grid** and room daylight/ventilation compliance checks.
  - Toggleable **MEP Overlay** (Switchboards, Ceiling Lights, Split ACs, 16A Sockets, Water Points, Drain Shafts, Geysers, and Conduit/Supply/Drain pipe runs).
  - Live **Bill of Quantities (BOQ)** with brickwork masonry, paint area, flooring tiles/wood/marble, openings, columns, MEP counts, and customizable local unit rates (`₹ INR` / `$ USD`).
- **AI Studio (Gemini 2.5 Flash + Groq Llama 3.3 + Local Fallback)**
  - **Prompt-to-Floor-Plan:** Generate scaled rooms, open-kitchen dividers, parking bays, doors, windows, and furniture from natural-language descriptions.
  - **AI Space & Ergonomics Critic:** Audits door-furniture swing overlaps, narrow passages (`< 90 cm`), blocked windows, trapped rooms, and layout flow.
  - **Blueprint-to-3D Vision:** Traces uploaded blueprint sketches into editable 2D/3D walls.
- **Export & Client Sharing**
  - Download **PNG Blueprints**, **PDF Architectural Sheets** (with room schedule), **SVG Vector CAD**, **3D Wavefront OBJ**, **BOQ CSV**, **JSON Backup**, or generate public read-only client links (`/view/:shareId`).

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, Three.js, Lucide Icons, jsPDF
- **Backend:** Node.js, Express 4, TypeScript, file-backed JSON storage with token sessions
- **Testing:** Vitest (client geometry/CAD/AI compilers + server auth/CRUD/AI API)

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
- `plan/` — Step-by-step architectural roadmap documents (`00_master_roadmap.md`, `first_step.md`–`seventeenth_step.md`)
