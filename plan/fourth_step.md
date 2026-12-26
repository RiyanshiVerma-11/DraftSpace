# Step 4 (38% → 52%): Parametric Plot Setup Wizard & Live Scaled Preview

## Objective
Implement the exact guided setup workflow requested by the user inside the main app: ask for **Units**, **Length & Breadth** (plus initial plot shape), **Facing** (North/South/East/West), **Boundary Wall Width**, and **Inner Wall Width** — while rendering a **live, mathematically scaled 2D architectural footprint** as every detail is entered.

---

## 1. Setup Flow UX Architecture
When the user clicks **"+ New Floor Plan"** (from `/dashboard`) or clicks **"Plot & Wall Setup"** inside the Studio:
- Present a crisp **2-Column Studio Setup Workspace**:
  - **Left Column (420px): Structured Parameter Form** (clear sequential sections or guided steps with instant live binding — no "wait until the end" frustration!).
  - **Right Column (Fluid): `LiveScaledPreview` Canvas** showing the exact shape updating at 60fps as the user types or clicks!

---

## 2. Exact Input Sequence & Features

### 4.1 Step A — Project Name & Measurement Unit
- [ ] Project Title input (e.g., *"My Dream Home Plan"*).
- [ ] **Unit Selector** segmented control:
  - `cm` (Centimeters)
  - `in` (Inches)
  - `ft` (Feet)
  - `m` (Meters)
  - `mm` (Millimeters)
- [ ] **Smart Unit Switching Behavior:**
  - Before the user edits custom numbers, switching units converts presets cleanly into architectural round defaults for that unit (e.g. `30 × 40 ft` or `900 × 1200 cm` or `9 × 12 m`).
  - Once custom values exist, switching units automatically converts the displayed values using `fromMm(toMm(...))` so the physical plot size never jumps!

### 4.2 Step B — Length, Breadth & Footprint Shape
- [ ] **Length** numeric input + **Breadth** numeric input (labeled clearly with unit suffix badge, e.g. `ft` / `cm` / `in`).
- [ ] **"Swap L ↔ B"** quick icon button so users never confuse which side is frontage vs. depth.
- [ ] **Common Plot Presets** row (contextual to selected unit, e.g. `20×30 ft`, `30×40 ft`, `40×60 ft`, or `10×12 m`).
- [ ] **Initial Plot Shape** selector:
  - **Rectangle** (default: exact `Length × Breadth`)
  - **Square** (synchronizes `Length = Breadth`)
  - **L-Shaped** (keeps overall `Length × Breadth` and reveals **Cutout Width** & **Cutout Depth** + **Cutout Corner** selector so the L-shape scales accurately!)
- [ ] Validation: minimum sensible plot dimension (e.g. `> 4 × boundaryWallWidth`), positive numbers only, inline error guidance.

### 4.3 Step C — Facing / Site Orientation
- [ ] **4-Way Directional Facing Selector** with compass icons:
  - **North Facing**
  - **East Facing**
  - **South Facing**
  - **West Facing**
- [ ] **Visual Meaning on the Scaled Drawing:**
  - Highlights the **Front / Main Road Edge** (default at the bottom of the canvas so the user faces into the house from the road, with a subtle road strip + `"FRONT — EAST FACING"` architectural badge).
  - Rotates the **Compass Rose** widget cleanly so `N`, `E`, `S`, `W` directions always match reality (e.g. when East is at the bottom, North points Left, West points Top, South points Right).
  - Toggle switch: `"Keep Front Road at Bottom (Recommended)"` vs `"Keep North at Top"` so architects & homeowners both get their preferred convention!

### 4.4 Step D — Boundary Wall Width & Inner Wall Width
- [ ] **Boundary Wall Width** input (in active unit, with common presets like `9 in / 23 cm` Brick Exterior, `12 in / 30 cm` Heavy Exterior, `6 in / 15 cm` Light Perimeter).
  - *Rule:* Outer face of boundary walls equals exact `Length × Breadth`. Boundary thickness extends inward.
- [ ] **Inner Wall Width** input (in active unit, with common presets like `4.5 in / 11.5 cm` Standard Partition, `6 in / 15 cm` Structural Partition, `3 in / 7.5 cm` Drywall).
  - Shown visually in the live preview via a subtle dashed/sample inner partition preview or thickness legend swatch + exact scale readout!

---

## 3. Live Scaled Preview Renderer (`LiveScaledPreview.tsx`)

- [ ] Automatically computes bounding box of the configured shape and scales (`fit-to-viewport` with generous margin for dimension lines and compass).
- [ ] Draws on High-DPI HTML5 `<canvas>`:
  1. Faint architectural drafting grid scaled to the active unit.
  2. True-to-scale solid/hatched **Boundary Wall Polygon** (outer dimensions = exact Length × Breadth; wall stroke thickness visibly reflects `boundaryWallWidthMm` relative to `lengthMm` & `breadthMm`!).
  3. **Outer Dimension Callouts**: Crisp architectural dimension lines with witness ticks, arrows, and centered `JetBrains Mono` labels on Top/Bottom and Left/Right (e.g., `30.00 ft` and `40.00 ft`).
  4. **Inner Usable (Carpet) Dimension Callouts**: Secondary inner dimension lines showing clear internal Length & Breadth (`Length - 2×Boundary`, `Breadth - 2×Boundary`).
  5. **Boundary & Inner Wall Thickness Callout Badge**: Zoomed cross-section callout or spec strip showing `Boundary Wall: 9 in | Inner Wall: 4.5 in` with true proportional thickness bars.
  6. **Front Road & Facing Marker + Rotating Compass Rose** in the corner.
  7. **Live Metrics Footer**:
     - Gross Plot Area (`1,200.0 sq ft` / `111.48 sq m`)
     - Net Inner Area (`1,098.6 sq ft` / `102.06 sq m`)
     - Boundary Wall Footprint Area

---

## 4. Transition to Main Studio
- [ ] Clicking **"Open in Floor Plan Studio"** creates the project via `POST /api/projects`, converts the configured perimeter into real editable `WallSegment[]` with `role: 'boundary'`, stores `innerWallWidthMm` as the active default for new interior walls, and routes to `/studio/:id`.

---

## Acceptance Criteria for Step 4
1. Changing unit (`cm`, `in`, `ft`, `m`, `mm`) updates every label, input, dimension arrow, and area calculation instantly and accurately.
2. Typing any Length, Breadth, Boundary Wall Width, or Inner Wall Width visibly updates the scaled polygon and wall thicknesses in real time.
3. Changing Facing (`North`, `South`, `East`, `West`) immediately rotates the Compass Rose and updates the Front Entrance/Road edge label.
4. Boundary wall thickness is strictly proportional to the plot size (e.g. a 10 ft × 10 ft room with 1 ft walls visibly renders 10% wall bands on each edge!).
