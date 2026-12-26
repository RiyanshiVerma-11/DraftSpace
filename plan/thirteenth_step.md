# Step 13 (Tier 2B): Virtual Room Dividers, Structural Pillars & Multi-Floor Levels

## Objective
Add open-plan room dividers, structural columns/beams, and multi-story floor level management (`Ground Floor`, `1st Floor`, `Terrace`) stacked in 3D.

---

## 1. Virtual Room Dividers & Structural Pillars
- [ ] **Virtual Divider Tool**: Draw dashed invisible partition lines (`role: 'divider'`) that do not render walls in 3D but instruct `detectRooms()` to split open halls into separate zones (e.g., *Living* + *Dining*).
- [ ] **Structural Pillars / Columns**: Snap square or round RCC columns (`300×300 mm` default) onto wall intersections or grid points, rendered solidly in 2D and 3D.

## 2. Multi-Floor Levels
- [ ] Upgrade `FloorPlanProject` to support `floors: FloorLevel[]` (migrating single-floor plans seamlessly into `Ground Floor`).
- [ ] Top-bar Floor Switcher (`Ground`, `+ Add Floor`, `Copy Exterior Footprint from Below`).
- [ ] 3D Stacked View toggle: inspect active floor alone or entire multi-story building stacked vertically!

## Acceptance Criteria
1. Open-plan halls split cleanly into separately labeled Living/Dining zones with carpet areas via Virtual Dividers.
2. Users can add a 1st Floor inheriting outer boundary walls and inspect stacked stories in 3D.
