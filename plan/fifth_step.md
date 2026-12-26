# Step 5 (52% → 72%): Core 2D CAD Canvas Engine — Free-Draw Walls, Snapping & Mitering

## Objective
Build the flagship Coohom-style 2D floor plan workspace where users can pan/zoom freely, draw walls anywhere at any angle or exact typed length, snap cleanly to existing boundary and interior walls, see mitered architectural joints, and modify walls visually or numerically.

---

## 1. Studio Workspace Layout (`StudioPage.tsx`)

### 5.1 Top Studio Header (`StudioHeader.tsx`)
- [ ] Back to Dashboard button + inline-editable Project Name.
- [ ] **Live Unit Switcher** (`cm` | `in` | `ft` | `m` | `mm`) — switches all canvas dimension overlays and inspector inputs on the fly!
- [ ] **Undo / Redo** buttons (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`).
- [ ] **Zoom & Canvas Controls**: Zoom Out (`-`), Zoom `%` badge, Zoom In (`+`), **Fit Plan to Screen** (`0`), Toggle Grid (`G`), Toggle Snap (`S`), Toggle Dimensions (`D`).
- [ ] **View Mode Toggle**: `2D Plan` | `3D View` (wired in Step 7).
- [ ] **Project Setup Quick Button**: Re-open/edit Length, Breadth, Facing, Boundary Wall Width, or Inner Wall Width anytime!
- [ ] **Save Status Indicator** (`Saved` / `Saving...`) + **Export** button.

### 5.2 Left Tool Rail (`ToolRail.tsx`)
- [ ] `Select / Move` (`V`)
- [ ] `Free-Draw Wall` (`W`) — with sub-options bar: Wall Type (`Inner Wall [default width]` | `Boundary Wall [boundary width]` | `Custom Width`) + Draw Mode (`Continuous Chain` | `Single Segment`).
- [ ] `Shapes` (`R`) — Square, Rectangle, L-Shape, U-Shape (implemented in Step 6).
- [ ] `Doors & Windows` (implemented in Step 7).
- [ ] `Furniture` (implemented in Step 7).
- [ ] `Measure / Tape` (`M`) — click two points to check distance anywhere on the plan.
- [ ] `Pan Hand` (`H` or hold `Space`).

### 5.3 Right Properties & Plan Settings Inspector (`InspectorPanel.tsx`)
- [ ] **When nothing is selected — Project Properties:**
  - Quick edit **Facing** (`N/S/E/W`), **Boundary Wall Width** (live-updates all `role === 'boundary'` walls!), **Inner Wall Width** (live-updates all `role === 'interior'` walls that aren't custom-locked!), **Default Wall Height**, and live **Plot & Carpet Area Summary**.
- [ ] **When a Wall is selected — Wall Properties:**
  - Exact Wall Length input (editing shrinks/extends the wall along its axis from start or midpoint!).
  - Wall Thickness input (with "Reset to Inner/Boundary Default" button).
  - Wall Role (`Boundary` / `Interior`), Alignment (`Center` / `Inner` / `Outer`), Angle readout, Lock toggle, Split at Midpoint, Delete Wall (`Del`/`Backspace`).

---

## 2. 2D CAD Canvas Engine (`renderer2d.ts`, `CanvasViewport.tsx`)

### 5.4 Camera & Coordinate Transform
- [ ] High-DPI canvas scaling (`window.devicePixelRatio`) with ResizeObserver.
- [ ] `worldToScreen(ptMm)` and `screenToWorld(px)` transforms using `{ panX, panY, zoomPxPerMm }`.
- [ ] Zoom smoothly anchored to cursor position on mouse wheel (`ctrl+wheel` or `wheel`).
- [ ] Pan via Space+Drag, Middle-mouse drag, or Pan tool.

### 5.5 Smart Magnetic Snapping & Inference Guides
- [ ] Snap priority hierarchy (with clear visual snap indicator icons: square = endpoint, triangle = midpoint, cross = intersection, dashed blue line = ortho/alignment guide):
  1. **Endpoint Snap** (snap within 10 screen px to any existing wall start/end).
  2. **Wall Face / Centerline Snap** (connect cleanly as a T-junction onto an existing boundary or interior wall!).
  3. **Midpoint Snap** (midpoint of any wall segment).
  4. **Alignment / Inference Snap** (horizontal or vertical alignment with other vertices across the plan).
  5. **Angle Snap** (0°, 45°, 90°, 135°, 180° — toggleable Ortho Lock or hold `Shift`).
  6. **Grid Snap** (snaps to active minor grid step in current unit, e.g. `10 cm` or `6 in` or `0.5 ft`).

### 5.6 Free-Draw Wall Interaction & Direct Keyboard Length Entry
- [ ] Click to start wall chain → move pointer → live ghost wall renders at exact active thickness + live floating pill showing **Length** and **Angle** (e.g., `12.50 ft · 90°`).
- [ ] **Direct Numeric Input While Drawing:** Typing numbers (`0-9`, `.`) while drawing focuses a compact length HUD; pressing `Enter` immediately commits a wall of that exact length along the current snapped direction and starts the next segment from its end!
- [ ] Clicking on an existing wall automatically splits that wall at the T-junction node so rooms stay topologically closed!
- [ ] `Escape` or Right-Click or Double-Click cleanly finishes the current chain.

### 5.7 Wall Mitering, Joining & Dimension Rendering
- [ ] **Clean Wall Junctions:** Compute vertex joint polygons for walls sharing an endpoint so corners miter cleanly without ugly overlapping dark triangles or gaps!
- [ ] **Architectural Dimension Callouts:** Every wall (or hovered/selected wall + outer boundary) displays clean non-overlapping dimension labels in the selected unit, positioned intelligently outside the wall face.

### 5.8 Direct Wall & Vertex Manipulation (`Select` tool)
- [ ] Click wall to select; drag wall body perpendicular to its axis to slide the room wall (stretching connected orthogonal walls smoothly!).
- [ ] Drag wall endpoint vertex to resize/reshape; snaps to nearby endpoints/alignments.
- [ ] Double-click a wall's dimension pill right on the canvas to type an exact new length inline!

---

## Acceptance Criteria for Step 5
1. Users can draw continuous freehand walls anywhere inside (or outside) the boundary, using the configured Inner Wall Width by default.
2. Typing an exact length + `Enter` while drawing creates a wall of that exact mathematical length in the active unit.
3. Endpoints snap to boundary inner faces and existing walls with visual snap badges, and T-junctions split target walls cleanly.
4. Wall corners render with clean mitered geometry and readable dimension callouts at any zoom level.
5. Changing "Inner Wall Width" in the Inspector live-updates all interior walls on the canvas; `Ctrl+Z` / `Ctrl+Y` cleanly undoes/redoes every action.
