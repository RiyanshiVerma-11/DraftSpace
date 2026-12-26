# Step 11 (Tier 1C): First-Person Walkthrough ("Roam") Mode & Split 2D+3D View

## Objective
Deliver Coohom's signature dual-view drafting and eye-level walkthrough experience so users can design in 2D while watching 3D update live, and walk inside their rooms at human eye level (`1.65 m`).

---

## 1. Split 2D + 3D Studio Mode (`StudioHeader.tsx`, `StudioPage.tsx`)
- [ ] Upgrade View Switcher to **`2D Plan` | `Split 2D+3D` | `3D View`**.
- [ ] In `Split` mode, render `Canvas2DViewport` alongside live `Scene3DView` so drawing walls, inserting doors, or placing furniture updates 3D instantaneously.

## 2. First-Person Walkthrough ("Roam" Camera)
- [ ] Toggle inside 3D view between **Orbit View** and **Walk (1.65 m Eye Level)**.
- [ ] Controls: `W / A / S / D` or Arrow keys to walk, mouse drag to look around smoothly, `Shift` to move faster, and smart Reset to Center.
- [ ] **2D Mini-Map Radar Overlay**: Live floating floor plan radar in the corner of 3D view showing current camera location and viewing cone!

## Acceptance Criteria
1. Switching to `Split 2D+3D` lets users draw in 2D and immediately inspect walls/doors/furniture in 3D side-by-side.
2. Switching to `Walk Mode` places the camera at eye level inside the floor plan and moves smoothly via keyboard + mouse drag with live mini-map tracking.
