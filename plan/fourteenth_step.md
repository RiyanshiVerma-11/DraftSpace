# Step 14 (Tier 3): 1-Click Auto-Furnish, Daylight/Vastu Advisor, BOQ Estimator & Client Share

## Objective
Add intelligent space-planning assistants, material quantity/cost estimation, and read-only client sharing.

---

## 1. 1-Click Room Auto-Furnish & Orientation Advisor
- [ ] Selecting any detected room (*Bedroom*, *Living Room*, *Kitchen*, *Dining*, *Bathroom*) enables **"Auto-Furnish Room"**, automatically placing scaled furniture aligned to walls while keeping door swing clearances unobstructed.
- [ ] **Daylight & Orientation Insights Drawer**: Evaluates morning/afternoon sun exposure per room based on Facing + Windows, plus optional directional Vastu guidance badges.

## 2. Bill of Quantities (BOQ) Estimator & Client Share Link
- [ ] **Estimate Panel**: Live calculation of boundary vs. interior wall length, net masonry/paint surface area (minus doors/windows), room flooring area per material, and door/window schedule CSV/PDF export.
- [ ] **Read-Only Client Share Link**: Generate a shareable `/view/:shareId` view displaying the 2D floor plan and 3D Walkthrough without edit permissions.

## Acceptance Criteria
1. Auto-Furnish populates an empty Bedroom or Living Room cleanly without overlapping doors.
2. BOQ Estimator totals match wall lengths and room areas accurately; Share Link opens read-only 2D/3D preview.
