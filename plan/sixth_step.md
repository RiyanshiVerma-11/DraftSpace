# Step 6 (72% → 84%): Parametric Shapes (Square, Rectangle, L-Shape) & Auto Room Detection

## Objective
Add direct **Parametric Shape Tools** (`Square`, `Rectangle`, `L-Shape`, `U-Shape`) so users don't have to draw every room wall-by-wall, and implement **Automatic Room Detection** that recognizes enclosed rooms, labels them, and computes exact carpet area in real time.

---

## 1. Parametric Shape Tools (`client/src/core/shapes.ts` & `ShapeToolbar`)

### 6.1 Supported Shapes
1. **Square (`square`)**
   - Click-drag diagonally (locks `width = height`) OR click once to open quick dimension popover (`Side Length`, default e.g. `10 ft` / `300 cm`), then click canvas to stamp.
   - Generates 4 joined interior walls (or boundary walls if toggled).
2. **Rectangle (`rectangle`)**
   - Click-drag diagonally with live `Width × Height` HUD badge OR enter exact `Width` & `Height` numerically.
   - Supports snapping edges flush to existing boundary walls or adjacent rooms!
3. **L-Shaped Enclosure (`l-shape`)**
   - Generates a 6-wall L-shaped room/wing from `{ totalWidthMm, totalDepthMm, cutoutWidthMm, cutoutDepthMm, orientation }`.
   - Before stamping (hover ghost preview): press `R` to rotate 90°, `F` to mirror/flip, or adjust cutout ratios via popover!
   - Also supports click-and-place with live resizable handles right after placement.
4. **U-Shaped / Alcove (`u-shape`)** *(Bonus Coohom-style preset)*
   - 3-sided or 8-wall alcove useful for wardrobes, kitchen islands/counters, or foyers.

### 6.2 Collinear Wall Merging & Smart Snapping
- [ ] When a user places a Square, Rectangle, or L-Shape flush against an existing boundary wall or another room's wall:
  - Detect collinear overlapping wall segments!
  - **Do not** create duplicate overlapping double-walls on top of the boundary wall; instead reuse/split the existing boundary wall (preserving `role: 'boundary'` and boundary thickness) and attach only the new interior partition walls!
  - If two interior rooms share a wall edge, merge into one shared interior wall cleanly!
- [ ] Undo/Redo records the entire shape placement + collinear merge as **one single atomic undo step**.

---

## 2. Automatic Room Detection Engine (`client/src/core/roomDetector.ts`)

### 6.3 Planar Graph Cycle Extraction
- [ ] Build an undirected planar graph from all `WallSegment` endpoints and intersections.
- [ ] Run a minimal-cycle (leftmost-turn / half-edge face traversal) algorithm to identify every enclosed polygon face inside the plan (excluding the infinite outer boundary face).
- [ ] Filter out degenerate zero-area slivers (`area < 0.1 sq m`).
- [ ] Subtract half-wall thicknesses inward to compute each room's **Net Interior Polygon**, **Net Carpet Area**, and **Clear Inner Dimensions (`W × H`)**.

### 6.4 Room Identity Preservation & Room Inspector
- [ ] Match newly detected room polygons against previous rooms by centroid overlap / IoU so renaming a room (`"Master Bedroom"`) or assigning its floor material persists even if you nudge a wall!
- [ ] **Canvas Room Rendering:**
  - Subtle architectural floor fills (e.g., Warm Oak for Bedrooms, Porcelain Tile for Kitchen/Bath, Crisp Light Stone for Living).
  - Centered Room Tag: Room Name + Area (e.g. `Living Room` / `14.5 × 12.0 ft · 174.0 sq ft`).
- [ ] **Room Properties (Right Inspector when clicking inside a room):**
  - Editable Room Name
  - Room Type Preset (`Living Room`, `Bedroom`, `Kitchen`, `Bathroom`, `Dining`, `Balcony`, `Hallway`, `Study`, `Storage`, `Custom`)
  - Floor Finish Tint selector
  - Exact Net Area & Perimeter readout in active unit.

---

## Acceptance Criteria for Step 6
1. User can select Square, Rectangle, or L-Shape from the Shapes menu, preview it snapped to the cursor (with `R` rotation for L-Shape), and place it with exact dimensions.
2. Placing a Rectangle or Square against a Boundary Wall reuses the boundary wall cleanly instead of creating overlapping double walls.
3. Drawing walls or dropping shapes to enclose a space immediately detects the room, renders its floor tint, displays its label & accurate inner area, and updates live as walls are dragged.
4. Switching units (`ft` ↔ `cm` ↔ `m`) immediately updates all room area and inner dimension labels.
