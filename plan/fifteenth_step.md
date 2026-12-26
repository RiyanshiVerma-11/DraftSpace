# Step 15 (Group 1): Quick UI & UX Fixes — Unique Room Names, Single Sun Slider & Furniture Materials

## Objective
Polish immediate UX friction observed in the studio: fix split-room naming collisions, remove duplicate Sun sliders in Split view, and add 3D material/color customization for furniture alongside floors and walls.

---

## 1. Auto-Increment & Inline Editable Room Labels
- [x] Fix `detectRooms` (`client/src/core/roomDetector.ts`) 1-to-1 matching so splitting an existing room (`Room 1`) never assigns `"Room 1"` to all newly created sub-rooms; auto-increment unique names (`Room 1`, `Room 2`, `Room 3`...).
- [x] Add double-click on a room label directly on the 2D canvas (`Canvas2DViewport.tsx`) to rename and switch room type inline.

## 2. Remove Duplicate Sun Sliders in Split View
- [x] Hide the 2D pane's `<SunTimeControl />` when `viewMode === 'split'` so only a single unified Sun Time slider renders on the 3D pane, maximizing 2D drafting space.

## 3. 3D Furniture Material & Color Picker
- [x] Add `materialId?: FurnitureMaterialId` (`default`, `oak`, `walnut`, `cream-linen`, `charcoal`, `navy-velvet`, `sage`, `marble`, `matte-black`) on `FurnitureItem`.
- [x] Update `buildFurnitureMesh3D` (`client/src/canvas/furniture3d.ts`) to apply the selected material/color finish cleanly.
- [x] Expose Material/Color swatches in `InspectorPanel.tsx` for selected furniture (alongside existing Floor & Wall material pickers).

## Acceptance Criteria
1. Splitting a single room into 3 spaces labels them uniquely (`Room 1`, `Room 2`, `Room 3`), and double-clicking any room label allows immediate renaming.
2. In `Split` mode, only one Sun Time slider is visible.
3. Changing a sofa/bed/table's material in the Inspector updates its 3D colors/finish immediately.
