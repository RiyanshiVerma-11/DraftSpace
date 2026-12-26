# Step 17 (Group 3): AI-Powered Studio Features — Prompt Generator, Space Critic & Blueprint-to-3D

## Objective
Deliver intelligent automation directly inside the studio: natural-language Prompt-to-Floor-Plan generation, automated Space & Ergonomics auditing, and automated wall tracing from uploaded blueprint images.

---

## 1. Prompt-to-Floor-Plan Generator (`client/src/core/aiFloorPlanGenerator.ts`)
- [x] Parse natural language prompts (e.g., `"30x50 ft West-facing plot, 2BHK with open kitchen and car parking"`) into exact `ProjectConfig` (`breadth`, `length`, `unit`, `facing`, wall widths) + partitioned rooms, open-plan Virtual Dividers, doors, windows, and Auto-Furnished layouts.
- [x] Accessible via **AI Plan (`Wand2`)** button in `StudioHeader.tsx` and `DashboardPage.tsx`, applied in a single undoable step.

## 2. AI Space & Ergonomics Critic (`client/src/core/spaceCritic.ts`)
- [x] Audit the active floor JSON for real-world architectural & ergonomic issues:
  - Door swing colliding with furniture (`"Door swings into Queen Bed"`)
  - Passages / clearances narrower than `90 cm` (`900 mm`)
  - Tall furniture blocking exterior window daylight
  - Enclosed rooms missing any door/archway access
  - Bathrooms/kitchens lacking exterior windows/ventilators
- [x] Clicking any issue selects and highlights the element on canvas.

## 3. Blueprint-to-3D Auto Wall Tracer (`client/src/core/blueprintTrace.ts`)
- [x] Upgrade the **Blueprint (`B`)** tool with **"Auto-Trace Walls to 2D/3D"**:
  - Samples the uploaded calibrated underlay image via offscreen `<canvas>`, applies luminance thresholding, extracts orthogonal horizontal & vertical wall runs, merges nearby collinear segments, maps pixels to millimeter world coordinates, and generates real `WallSegment[]` + detected rooms ready for 3D view!
  - Includes a threshold sensitivity slider for dark CAD prints vs lighter hand-drawn sketches.

## Acceptance Criteria
1. Entering `"30x50 ft West-facing plot, 2BHK with open kitchen and car parking"` generates a complete furnished 2D + 3D floor plan.
2. AI Space Critic accurately flags overlapping door swings, narrow clearances (< 90 cm), and blocked windows.
3. Clicking Auto-Trace Walls on a calibrated blueprint image creates editable 2D/3D wall segments.
