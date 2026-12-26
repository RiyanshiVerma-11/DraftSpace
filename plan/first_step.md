# Step 1 (0% → 12%): Project Foundation, Architecture, Design Tokens & Core Math Engine

## Objective
Set up a clean, production-ready full-stack workspace, configure design tokens and routing, and build the deterministic **Unit Conversion** and **2D CAD Geometry** core modules with unit tests before writing any UI screens.

---

## 1. Repository & Folder Structure

```text
55 homePlan maker/
├── plan/                        # Step-by-step blueprints (this folder)
├── package.json                 # Root scripts (dev, build, test)
├── client/                      # React + TypeScript + Vite + Tailwind app
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── main.tsx
│       ├── App.tsx              # Router: /, /login, /signup, /dashboard, /studio/:id
│       ├── index.css            # Design tokens, typography, custom scrollbars
│       ├── types/
│       │   └── floorplan.ts     # All canonical interfaces & schemas
│       ├── core/
│       │   ├── units.ts         # cm, mm, m, in, ft conversions + formatting
│       │   ├── geometry.ts      # Vector math, intersections, snapping, mitering
│       │   ├── plotGenerator.ts # Generate boundary walls from L, B, shape, wall width
│       │   └── shapes.ts        # Square, Rectangle, L-Shape, U-Shape generators
│       ├── store/
│       │   ├── authStore.ts     # User session & auth state
│       │   └── studioStore.ts   # Active project, tools, selection, undo/redo stack
│       ├── api/
│       │   └── client.ts        # Typed fetch wrapper for /api/*
│       ├── canvas/
│       │   ├── renderer2d.ts    # Pure HTML5 2D CAD drawing functions
│       │   ├── hitTest.ts       # Click/hover detection for walls, vertices, openings
│       │   └── preview3d.ts     # Three.js 3D scene builder (used in Step 7)
│       ├── components/
│       │   ├── layout/          # Navbar, StudioHeader, ToolRail, InspectorPanel
│       │   ├── preview/         # LiveScaledPreview (reused in Hero & Setup Wizard)
│       │   └── studio/          # CanvasViewport, ToolPanels, Catalog, ExportModal
│       └── pages/
│           ├── LandingPage.tsx
│           ├── LoginPage.tsx
│           ├── SignupPage.tsx
│           ├── DashboardPage.tsx
│           └── StudioPage.tsx
└── server/                      # Lightweight Express + TypeScript API
    ├── package.json
    ├── tsconfig.json
    └── src/
        ├── index.ts             # Express app + CORS + routes
        ├── auth.ts              # Password hashing (scrypt) + token middleware
        ├── storage.ts           # Persistent JSON/SQLite DB store
        └── routes/
            ├── authRoutes.ts
            └── projectRoutes.ts
```

---

## 2. Detailed Tasks

### 1.1 Initialize Workspace & Tooling
- [ ] Create root `package.json` with `concurrently` so `npm run dev` launches both `client` (Vite on `:5173`) and `server` (API on `:3001`) with Vite proxy `/api -> http://localhost:3001`.
- [ ] Initialize `client/` with Vite (`react-ts`), Tailwind CSS, `lucide-react`, `zustand`, `react-router-dom`, `vitest`.
- [ ] Initialize `server/` with `express`, `cors`, `tsx` (or `ts-node`), `@types/express`, `@types/cors`.
- [ ] Verify Node 24 runtime (`v24.14.1` confirmed) runs dev servers cleanly on Windows.

### 1.2 Design Tokens & Typography (`client/src/index.css`)
- [ ] Load `Plus Jakarta Sans` and `JetBrains Mono` in `index.html`.
- [ ] Define CSS variables:
  - `--bg-canvas: #F8FAFC`
  - `--bg-surface: #FFFFFF`
  - `--bg-panel: #F1F5F9`
  - `--ink-primary: #0F172A`
  - `--ink-secondary: #475569`
  - `--border-hairline: #E2E8F0`
  - `--accent-draft: #2563EB`
  - `--wall-boundary-fill: #1E293B`
  - `--wall-interior-fill: #475569`
  - `--snap-guide: #0EA5E9`
  - `--compass-north: #DC2626`

### 1.3 Canonical Types (`client/src/types/floorplan.ts`)
- [ ] Define `UnitType` (`'mm' | 'cm' | 'm' | 'in' | 'ft'`).
- [ ] Define `FacingDirection` (`'north' | 'south' | 'east' | 'west'`).
- [ ] Define `PlotShapeType` (`'rectangle' | 'square' | 'l-shape'`).
- [ ] Define `ProjectConfig`, `WallSegment`, `Opening` (door/window), `RoomZone`, `FurnitureItem`, `FloorPlanProject`.
- [ ] Define sensible per-unit default presets (e.g., if user picks `ft`: default 30 × 40 ft, boundary wall `0.75 ft` [9 in], inner wall `0.38 ft` [4.5 in]; if `cm`: 900 × 1200 cm, boundary `23 cm`, inner `11.5 cm`; if `m`: 9 × 12 m, boundary `0.23 m`, inner `0.115 m`; if `in`: 360 × 480 in, boundary `9 in`, inner `4.5 in`).

### 1.4 Unit Conversion & Formatting Engine (`client/src/core/units.ts`)
- [ ] Implement exact conversion constants to `mm`:
  - `mm`: `1`
  - `cm`: `10`
  - `m`: `1000`
  - `in`: `25.4`
  - `ft`: `304.8`
- [ ] `toMm(value: number, unit: UnitType): number`
- [ ] `fromMm(mm: number, unit: UnitType): number`
- [ ] `formatDimension(mm: number, unit: UnitType, options?: { showUnit?: boolean; feetInches?: boolean }): string`
- [ ] `formatArea(sqMm: number, unit: UnitType): string` (outputs `sq ft`, `sq m`, `sq cm`, `sq in`, `sq mm`).
- [ ] `getAdaptiveGridStepMm(unit: UnitType, pixelsPerMm: number): { minorMm: number; majorMm: number }` so grids automatically subdivide sensibly in metric (e.g. 10cm / 1m) or imperial (6in / 1ft / 5ft).

### 1.5 Core 2D Geometry & Plot Boundary Generator (`client/src/core/geometry.ts`, `plotGenerator.ts`)
- [ ] Point, vector, dot product, cross product, distance, midpoint, angle (`atan2`).
- [ ] Point-to-segment closest point & perpendicular distance (essential for wall clicking and wall snapping).
- [ ] Segment-to-segment intersection & collinear overlap detection.
- [ ] Wall polygon builder: given `start`, `end`, `thicknessMm`, and `alignment` (`'center' | 'inner' | 'outer'`), compute the 4 corners of the wall rectangle.
- [ ] **Plot Perimeter Generator**: given `lengthMm`, `breadthMm`, `plotShape`, `boundaryWallWidthMm`, generate the exact closed perimeter `WallSegment[]` where the **outer face** equals the user's exact `Length × Breadth`!

### 1.6 Unit Tests (`client/src/core/__tests__/`)
- [ ] Test round-trip conversions (`ft <-> cm <-> in <-> m <-> mm`) to < 0.001 mm tolerance.
- [ ] Test plot generator outer bounding box matches `lengthMm × breadthMm` and inner clear area equals `(lengthMm - 2*bw) × (breadthMm - 2*bw)`.

---

## Acceptance Criteria for Step 1
1. `npm run dev` boots cleanly with zero TypeScript errors.
2. `npm test` runs Vitest and passes 100% of unit conversion and geometry tests.
3. Visiting `http://localhost:5173` renders the shell app with design tokens and fonts loaded.
