# Floor Plan Creator App (Coohom-Style Studio) — Master Roadmap (0% → 100%)

> **Working Product Name:** DraftSpace Studio (customizable in Step 1 & Step 2)  
> **Goal:** Build a real, production-grade 2D/3D Floor Plan Creator SaaS product inspired by Coohom, starting from a polished Landing Page → Login/Sign-Up Flow → Project Dashboard → Parametric Plot & Wall Setup Wizard (Length, Breadth, Unit, Facing, Boundary Wall Width, Inner Wall Width with live scaled preview) → Full Interactive CAD Canvas (Free-Draw Walls + Square/Rectangle/L-Shape tools + Doors/Windows/Furniture + 3D View + Exports).

---

## 1. End-to-End Product Flow

```text
[ Landing Page (/) ]
       │  (Hero live preview, feature showcase, Sign In / Start Designing)
       ▼
[ Login / Sign Up (/login, /signup) ]
       │  (Email + Password auth, session persistence, 1-click Demo Login)
       ▼
[ Project Dashboard (/dashboard) ]
       │  (Saved floor plans, thumbnails, Rename/Duplicate/Delete, "+ New Plan")
       ▼
[ Parametric Setup Wizard (/new or Setup Modal) ]
       │  1. Unit Selection (cm, mm, m, in, ft, ft-in)
       │  2. Length & Breadth (+ Plot shape: Rectangle / Square / L-Shape)
       │  3. Facing Orientation (North / South / East / West + Compass Rose)
       │  4. Boundary Wall Width (Outer Perimeter)
       │  5. Inner Wall Width (Interior Partitions)
       │  ──► LIVE SCALED PREVIEW updates in real time on every keystroke!
       ▼
[ Main Floor Plan Studio (/studio/:projectId) ]
       │  • Free-draw walls anywhere (snap, angle lock, direct length typing)
       │  • Place parametric shapes (Square, Rectangle, L-Shape, U-Shape)
       │  • Auto-detect rooms & compute carpet areas
       │  • Snap doors, windows & scaled furniture
       │  • Toggle 2D CAD ↔ 3D Orbit View
       │  • Auto-save & Export (PNG, SVG, PDF Blueprint, JSON)
```

---

## 2. Tech Stack & Architecture

| Layer | Choice | Rationale |
| :--- | :--- | :--- |
| **Frontend Framework** | React + TypeScript + Vite | Fast local dev, strict type safety for CAD geometry |
| **Styling & Icons** | Tailwind CSS + Lucide React | Crisp studio drafting UI, consistent spacing tokens |
| **State & History** | Zustand + Undo/Redo Middleware | High-frequency canvas updates with `Ctrl+Z` / `Ctrl+Y` |
| **2D CAD Canvas** | High-DPI HTML5 `<canvas>` + React HUD | Smooth 60fps pan/zoom, mitered walls, live dimension callouts |
| **3D Preview** | Three.js (`three`) | Zero React-version friction; true wall/opening extrusion |
| **Backend API** | Node.js + Express + TypeScript | Real auth & project persistence on localhost |
| **Auth & Storage** | Node `crypto` (`scryptSync`) + JSON/SQLite store | Zero native Windows C++ build dependencies |
| **Exports** | Offscreen Canvas (PNG), Vector Serializer (SVG), `jspdf` (PDF) | Production-ready architectural deliverables |
| **Testing** | Vitest + Playwright | Unit-tested unit math/mitering + E2E browser verification |

---

## 3. Canonical Data Model Summary

> **Golden Rule:** All geometry is stored internally in **millimeters (`mm`)** so switching display units (`cm`, `in`, `ft`, `m`, `mm`) never introduces floating-point drift or distorts walls.

```ts
export type UnitType = 'mm' | 'cm' | 'm' | 'in' | 'ft';
export type FacingDirection = 'north' | 'south' | 'east' | 'west';
export type PlotShapeType = 'rectangle' | 'square' | 'l-shape';

export interface Point2D {
  x: number; // mm
  y: number; // mm
}

export interface ProjectConfig {
  unit: UnitType;
  lengthMm: number;
  breadthMm: number;
  facing: FacingDirection;
  orientationMode: 'front-bottom' | 'north-up';
  plotShape: PlotShapeType;
  lShapeCutout?: { widthMm: number; depthMm: number; corner: 'tr' | 'tl' | 'br' | 'bl' };
  boundaryWallWidthMm: number;
  innerWallWidthMm: number;
  defaultWallHeightMm: number; // e.g. 3048mm (10ft)
}

export interface WallSegment {
  id: string;
  start: Point2D;
  end: Point2D;
  thicknessMm: number;
  heightMm: number;
  role: 'boundary' | 'interior';
  alignment: 'center' | 'inner' | 'outer';
  customThickness?: boolean;
  locked?: boolean;
}
```

---

## 4. Step-by-Step Build Index (0% → 100%)

| File | Milestone | Progress | Status |
| :--- | :--- | :---: | :---: |
| [first_step.md](./first_step.md) | Project Foundation, Architecture, Design System & Core Unit/Geometry Engine | 0% → 12% | Done |
| [second_step.md](./second_step.md) | Product Landing Page (Coohom-Style Studio Showcase & Interactive Hero) | 12% → 25% | Done |
| [third_step.md](./third_step.md) | Backend Auth API, Login / Sign Up Pages & Project Dashboard | 25% → 38% | Done |
| [fourth_step.md](./fourth_step.md) | Parametric Plot Setup Wizard & Live Scaled Shape Preview | 38% → 52% | Done |
| [fifth_step.md](./fifth_step.md) | Core 2D CAD Canvas Engine: Free-Draw Walls, Snapping, Mitering & Editing | 52% → 72% | Done |
| [sixth_step.md](./sixth_step.md) | Parametric Shapes (Square, Rectangle, L-Shape) & Auto Room Detection | 72% → 84% | Done |
| [seventh_step.md](./seventh_step.md) | Doors, Windows, Scaled Furniture Library & 3D Orbit Preview | 84% → 93% | Done |
| [eighth_step.md](./eighth_step.md) | Persistence, High-Res Exports (PNG/SVG/PDF), E2E Tests & Polish | 93% → 100% | Done |

### Phase 2 — Coohom Pro Realism Roadmap

| File | Milestone | Tier | Status |
| :--- | :--- | :---: | :---: |
| [ninth_step.md](./ninth_step.md) | Detailed 3D Furniture Assemblies & Procedural PBR Floor/Wall Materials | Tier 1 | Done |
| [tenth_step.md](./tenth_step.md) | Real Solar Time-of-Day Sunlight & Shadow Simulation (2D Rays + 3D Sun Arc) | Tier 1 | Done |
| [eleventh_step.md](./eleventh_step.md) | First-Person Walkthrough ("Roam") Mode, Live 2D+3D Split View & Mini-Map | Tier 1 | Done |
| [twelfth_step.md](./twelfth_step.md) | Blueprint / Sketch Image Upload, Calibration & Trace Layer | Tier 2 | Done |
| [thirteenth_step.md](./thirteenth_step.md) | Virtual Room Dividers, Structural Pillars & Multi-Floor Levels | Tier 2 | Done |
| [fourteenth_step.md](./fourteenth_step.md) | 1-Click Auto-Furnish, Daylight/Vastu Advisor, BOQ Estimator & Share Link | Tier 3 | Done |

### Phase 3 — Studio Polish, Engineering & AI Features

| File | Milestone | Focus | Status |
| :--- | :--- | :---: | :---: |
| [fifteenth_step.md](./fifteenth_step.md) | Auto-Increment & Editable Room Labels, Single Sun Slider & Furniture Materials | Group 1 | Done |
| [sixteenth_step.md](./sixteenth_step.md) | Vastu Grid Overlay, Ghosted Floor Below, MEP Layer & Customizable Cost BOQ | Group 2 | Done |
| [seventeenth_step.md](./seventeenth_step.md) | AI Prompt-to-Floor-Plan, AI Space/Ergonomics Critic & Blueprint Auto-Tracer | Group 3 | Done |

### Confirmed Product Decisions
- **Inward Boundary Walls:** Outer perimeter boundary walls extend strictly **inward** inside the user's exact `Length × Breadth` plot footprint (`alignment: 'right'` on clockwise plot perimeter).
- **Facing & Sunlight Orientation:** Front facing edge sits at the **bottom by default** (`orientationMode: 'front-bottom'`) with live toggle to `north-up` plus AM/Noon/PM sunlight arcs.

---

## 5. Design System Guardrails

- **Aesthetic:** Architectural Drafting Studio — high-contrast crisp white/light-slate paper (`#F8FAFC`, `#FFFFFF`), deep charcoal ink (`#0F172A`), technical slate borders (`#CBD5E1`), and precision cobalt accent (`#2563EB`) for active vectors, dimension lines, and primary CTAs.
- **Typography:** `Plus Jakarta Sans` (UI & headings) paired with `JetBrains Mono` (`tabular-nums` strictly for dimension callouts, ruler ticks, and area tables).
- **Precision First:** Every number entered by the user must visibly match the drawn scale on screen, including boundary wall thickness vs. inner wall thickness.
