# Step 16 (Group 2): Architectural & Engineering Features — Vastu Grid, Ghost Floor, MEP Layer & Cost BOQ

## Objective
Add engineering-grade site checks, multi-story alignment, an MEP (Mechanical, Electrical, Plumbing) drafting overlay, and a customizable live construction cost estimator.

---

## 1. Vastu & Orientation Compliance Checker Overlay
- [x] Add a **Vastu Grid** toggle in `StudioHeader.tsx` that overlays the 3×3 directional grid (`N`, `NE`, `E`, `SE`, `S`, `SW`, `W`, `NW`, `Center`) aligned to the plot's Facing compass in `renderer2d.ts`.
- [x] Flag each room's Vastu / daylight / cross-ventilation alignment (`✓ Good` vs `⚠ Advisory`) right on the canvas grid and in the Insights drawer.

## 2. Multi-Floor Ghosted Alignment & Visible `+ Add Floor`
- [x] Make `+ Add Floor` clearly labeled in `StudioHeader.tsx` (`+ Floor`) and add a **Ghost Floor Below** toggle.
- [x] When editing any upper story (`activeFloorIndex > 0`), render walls, pillars, and stairs from the floor below in faint dashed ghost style on the 2D canvas so columns, shafts, and stairs align effortlessly.

## 3. Smart Plumbing & Electrical (MEP) Layer
- [x] Add `MepItem` (`switchboard`, `ac-unit`, `ceiling-light`, `power-socket`, `water-point`, `drain-shaft`, `geyser`) and `MepRun` (electrical conduit / water / drainage lines) per floor.
- [x] Add an **MEP (`E`)** tool in `ToolRail.tsx` + Layer Visibility toggle (`MEP` button in header).
- [x] Render crisp electrical/plumbing symbols in 2D and subtle fixtures in 3D, feeding exact counts & run lengths into the BOQ.

## 4. Live BOQ Cost Breakdown (Customizable Local Rates)
- [x] Expand `estimator.ts` & `EstimateInsightsModal.tsx` with customizable rate inputs (default `₹ INR`, switchable to `$ USD`):
  - Brickwork (`per m³`), Plaster & Paint (`per sq ft` / `sq m`), Flooring by material (`per sq ft` / `sq m`), Doors & Windows (`per unit`), RCC Pillars (`per unit`), and MEP points (`per unit` + pipe/wire run).
- [x] Compute live subtotal breakdown and Grand Total Estimated Cost + include cost columns in BOQ CSV export.

## Acceptance Criteria
1. Toggling Vastu Grid displays the 9 directional zones aligned to Facing + room compliance indicators.
2. Adding 1st Floor shows ghosted Ground Floor walls/pillars underneath for exact vertical alignment.
3. Placing MEP switchboards, ACs, lights, and water points renders on the MEP layer and updates BOQ totals & costs automatically.
