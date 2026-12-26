# Step 8 (93% → 100%): Persistence, Exports (PNG / SVG / PDF), E2E Verification & Polish

## Objective
Harden the application into a complete, reliable real-world product with rock-solid auto-saving, professional architectural exports, comprehensive automated tests, and UX polish.

---

## 1. Saving, Auto-Save & Offline/Error Resilience

### 8.1 Auto-Save Pipeline
- [ ] Debounced auto-save (`1200ms` after any edit) triggers `PUT /api/projects/:id` silently with header status indicator (`Saving...` → `Saved just now`).
- [ ] Immediate `Save` shortcut (`Ctrl+S`) + safe navigation prompt if unsaved changes are pending when closing tab (`beforeunload`).
- [ ] Local backup draft in `localStorage` keyed by `projectId` so transient network errors never lose edits, with clean `"Retry Save"` banner if backend is unreachable.

---

## 2. Professional Architectural Exports (`ExportModal.tsx`)

### 8.2 High-Resolution PNG Blueprint
- [ ] Render full floor plan onto an offscreen high-DPI canvas (`2x` or `3000px` wide) with:
  - Crisp white architectural sheet background (or optional Blueprint Dark Blue mode!)
  - Title header & metadata footer strip: Project Name, Plot Size (`Length × Breadth` in active unit), **Facing** (`East Facing` + drawn Compass Rose), **Boundary Wall Width**, **Inner Wall Width**, Total & Carpet Area.
  - All walls, mitered corners, doors, windows, furniture, room labels, and outer/inner dimension lines.
- [ ] One-click download `<project-name>-floorplan.png`.

### 8.3 Clean Vector SVG Export
- [ ] Serialize the entire 2D geometry (`walls`, `openings`, `rooms`, `furniture`, `dimensions`, `compass`) into clean, grouped `<svg>` layers (`#walls-boundary`, `#walls-interior`, `#openings`, `#furniture`, `#dimensions`, `#annotations`) in real-world millimeter viewBox scale.
- [ ] Download `<project-name>-floorplan.svg`.

### 8.4 Architectural PDF Sheet (`jspdf`)
- [ ] Generate a landscape A4/A3 architectural presentation sheet containing:
  - Scaled crisp floor plan image embedded centrally
  - Right/Bottom **Architectural Title Block**:
    - Project Name & Author
    - Measurement Unit & Display Scale
    - Facing Orientation + Compass graphic
    - Wall Specs (Boundary Wall Width / Inner Wall Width)
    - Gross Plot Area vs. Net Carpet Area
  - **Room Schedule Table**: Room Name, Dimensions (`W × H`), Net Area.
- [ ] Download `<project-name>-sheet.pdf`.

### 8.5 JSON Project Backup / Import
- [ ] Export `.json` project file and allow importing a `.json` project from the Dashboard to restore or share designs.

---

## 3. Verification, Testing & Final Polish

### 8.6 Automated Test Suite (`npm test`)
- [ ] **Unit Tests (Vitest):**
  - Unit conversion precision across `mm`, `cm`, `m`, `in`, `ft`
  - Plot generator outer dimension invariants & L-shape geometry
  - Wall polygon mitering & collinear merge tests
  - Planar cycle room detection & carpet area calculation tests
- [ ] **API Tests:**
  - Auth registration, login, duplicate email rejection, unauthorized access (`401`) rejection, project CRUD isolation per user.
- [ ] **End-to-End Browser Verification (Playwright):**
  - Visit `/` Landing page → verify hero interactive preview updates
  - Navigate to `/login` → sign up or use Demo Login → land on `/dashboard`
  - Click `+ New Floor Plan` → enter Length `40`, Breadth `30`, Unit `ft`, Facing `East`, Boundary Wall `0.75`, Inner Wall `0.38` → verify live scaled preview matches → launch Studio
  - Draw a freehand interior wall (both mouse & typed length `15` + Enter) → verify snapping & room split
  - Place a Square & L-Shape → verify automatic room area detection
  - Add a Door & Furniture item → toggle `3D View` → verify WebGL canvas renders cleanly with zero console errors
  - Trigger PNG / SVG / PDF export → reload browser → verify all walls, shapes, facing, and wall widths persisted cleanly!

### 8.7 UX Polish Checklist
- [ ] Keyboard Shortcuts Cheatsheet Modal (`?` key): `V` Select, `W` Wall, `R` Rotate, `M` Measure, `G` Grid, `S` Snap, `Ctrl+Z` Undo, `Ctrl+S` Save, `Del` Delete.
- [ ] Empty states & clear inline validation errors across all forms.
- [ ] Check console for zero warnings/errors and verify responsive behavior across screen sizes.

---

## Acceptance Criteria for Step 8 (100% Complete!)
1. Every unit, integration, and E2E browser test passes cleanly after final edits.
2. PNG, SVG, and PDF exports open cleanly and display accurate scaling, facing compass, boundary/inner wall widths, and room areas.
3. Full product flow works seamlessly from `/` Landing → `/login` → `/dashboard` → Parametric Plot Setup → 2D/3D Studio → Save & Export.
