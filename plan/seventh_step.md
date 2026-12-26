# Step 7 (84% → 93%): Doors, Windows, Scaled Furniture Library & 3D Preview

## Objective
Elevate the app from a wall-drawer into a full Coohom-like floor plan creator by adding snap-to-wall **Doors & Windows**, a scaled **2D Furniture & Fixtures Catalog**, and an interactive **2D ↔ 3D Orbit View**.

---

## 1. Architectural Openings: Doors & Windows (`openings`)

### 7.1 Openings Data Model & Catalog
- [ ] **Door Types:**
  - Single Hinged Door (default `900 mm` / `3 ft` wide)
  - Double Hinged Door (`1500 mm` / `5 ft`)
  - Sliding Glass Door (`1800 mm` / `6 ft`)
  - Main Entrance Door (heavier architectural symbol + threshold marker)
  - Open Archway (`1000 mm` / `3.3 ft`)
- [ ] **Window Types:**
  - Standard Window (`1200 mm` / `4 ft`)
  - Wide / Picture Window (`1800 mm` / `6 ft`)
  - Corner / Bathroom Ventilator (`600 mm` / `2 ft`)

### 7.2 Snap-to-Wall Placement & CAD Rendering
- [ ] Drag or select an opening tool and hover over any boundary or interior wall:
  - Snaps automatically along the wall centerline.
  - Displays live distances from the opening's edges to both ends of the host wall (in current unit!).
  - Prevents placement if the opening is wider than the wall or overlaps another opening.
- [ ] **Clean Wall Cutout Rendering:** When rendering walls in 2D, split the host wall fill cleanly at every opening and draw crisp architectural CAD symbols (door leaf rectangle + 90° swing arc; multi-line window frame & glazing).
- [ ] **Opening Inspector:** Flip swing inward/outward (`Flip Swing`), reverse hinge left/right (`Flip Hinge`), edit exact width, or delete.

---

## 2. Scaled Furniture & Fixtures Library (`furniture`)

### 7.3 Real-World Scaled Catalog
- [ ] Categorized drawer inside Left Panel:
  - **Living:** 3-Seater Sofa, L-Sectional Sofa, Armchair, Coffee Table, TV Console
  - **Bedroom:** Queen Bed, King Bed, Single Bed, Nightstand, Wardrobe
  - **Dining & Kitchen:** 4-Seat Dining Table, 6-Seat Dining Table, Kitchen L-Counter, Gas Stove / Hob, Sink, Refrigerator
  - **Bathroom:** Toilet (WC), Vanity Sink, Shower Enclosure, Bathtub
  - **Circulation:** Straight Staircase, L-Staircase (with tread lines + Up arrow)
- [ ] Every item has realistic `widthMm × depthMm` dimensions and renders as a clean top-down architectural vector glyph on the 2D canvas.

### 7.4 Furniture Interactions
- [ ] Drag from catalog onto canvas (snaps lightly near walls with wall-clearance guides!).
- [ ] Rotate smoothly (handle + `R` for 90° snap + exact angle input in Inspector).
- [ ] Resize width/depth numerically or via corner handles, Duplicate (`Ctrl+D`), Delete.

---

## 3. Interactive 3D Isometric / Orbit View (`Three.js`)

### 7.5 2D ↔ 3D Mode Switch (`preview3d.ts`)
- [ ] Toggle **`3D View`** in the top Studio header to mount a Three.js WebGL canvas directly from the live project state:
  - **Ground & Compass Plane:** Plot footprint pad, subtle exterior lawn/site margin, and 3D Compass Rose + `"FRONT / <FACING>"` directional indicator on the ground edge!
  - **True-Thickness Extruded Walls:** Boundary walls extruded at `boundaryWallWidthMm × defaultWallHeightMm`; interior walls at `innerWallWidthMm × defaultWallHeightMm`.
  - **Real Door & Window Cutouts:** Wall segments split cleanly around opening widths, sill heights, and lintel headers (`ExtrudeGeometry` / segmented wall meshes) with translucent glass panes for windows and door leaf geometry!
  - **Room Floor Slabs:** Each detected `RoomZone` rendered with subtle color/texture + floating clean label option.
  - **Directional Lighting:** Warm sunlight angled consistently with the selected **Facing** (East morning light, South midday sun, etc.) + soft ambient hemisphere fill.
- [ ] **Camera Controls:** Smooth `OrbitControls` (rotate, pan, zoom), quick preset buttons (`Isometric`, `Top-Down`, `Front Facing`), and **Wall Height Mode** (`Full Height` vs `Cutaway Low Walls` for easy interior inspection!).

---

## Acceptance Criteria for Step 7
1. Placing a Door or Window on any boundary or interior wall cuts the wall cleanly, shows live edge-to-corner distances while sliding, and flips swing/hinge smoothly.
2. Furniture items scale accurately relative to room dimensions across every unit (`ft`, `cm`, `m`, `in`).
3. Toggling `2D ↔ 3D` renders the exact current walls (with accurate boundary vs. inner thickness), door/window cutouts, room floor slabs, and directional facing compass in smooth 60fps 3D orbit view.
4. Deleting or modifying a wall automatically removes/updates attached openings safely without crashing.
