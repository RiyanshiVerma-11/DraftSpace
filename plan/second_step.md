# Step 2 (12% → 25%): Product Landing Page (Coohom-Style Studio Showcase)

## Objective
Build a polished, real-product SaaS landing page (`/`) that establishes instant credibility, clearly explains how the floor plan studio works, and lets visitors interact with a live scaled preview right in the hero before logging in.

---

## 1. Visual & Layout Structure

### 2.1 Top Navigation Bar (`Navbar.tsx`)
- [ ] Brand identity on left: Custom architectural compass/floor-grid SVG mark + **DraftSpace** wordmark.
- [ ] Center anchor links: `Features`, `Workflow`, `Shapes & Units`, `Templates`.
- [ ] Right action cluster:
  - If logged out: `Log in` (`/login`) + `Start Designing` primary CTA (`/signup` or `/login`).
  - If already logged in: `Open Dashboard` (`/dashboard`) + User Avatar pill.
- [ ] Sticky crisp backdrop (`bg-white/90 backdrop-blur border-b border-slate-200`) + responsive mobile drawer.

### 2.2 Hero Section (Architectural Studio Showcase)
- [ ] **Left Column (Value Proposition):**
  - Clear, crisp headline: *"Precision floor plans from plot dimensions to furnished layout."*
  - Plain, direct description explaining multi-unit setup (`cm`, `in`, `ft`, `m`), directional facing (`N/S/E/W`), exact boundary vs. interior wall widths, freehand wall drawing, and parametric shapes.
  - Primary CTA: `Create Your Floor Plan` (navigates to `/login` or `/dashboard` if signed in) + Secondary CTA: `Try Live Demo` (direct to instant demo login / interactive sandbox).
- [ ] **Right Column (Interactive Live Mini-Preview Card):**
  - Not a static mockup image! Embed our actual `LiveScaledPreview` component in miniature studio mode:
  - Visitors can toggle:
    - **Unit:** `ft` / `cm` / `m`
    - **Facing:** `North` / `East` / `South` / `West`
    - **Preset Shape:** `30×40 ft Rect` / `L-Shaped Home`
  - Immediately animates the blueprint walls, compass rose, and dimension arrows on screen — demonstrating the product's core magic within 3 seconds!

### 2.3 Core Product Capabilities Grid (4 Pillars)
- [ ] **1. Universal Unit Engine:** Enter dimensions in `cm`, `in`, `ft`, `m`, or `mm` — switch units mid-project with zero scaling drift.
- [ ] **2. Directional Facing & Compass:** Set East, West, North, or South facing with live compass orientation and front entrance/road markers.
- [ ] **3. Boundary & Inner Wall Precision:** Independently define outer boundary wall thickness and inner partition wall thickness with true-to-scale CAD double-lines.
- [ ] **4. Free-Draw & Parametric Shapes:** Draw walls freely anywhere with magnetic snapping, or insert Square, Rectangle, and L-Shaped blocks instantly.

### 2.4 Guided 4-Stage Workflow Strip
- [ ] Clean sequential workflow visual matching the user's exact app experience:
  1. `01` **Set Dimensions & Unit** (Length, Breadth, `cm / in / ft / m`)
  2. `02` **Choose Facing & Walls** (N/S/E/W + Boundary & Inner Wall Width)
  3. `03` **Draw Walls & Drop Shapes** (Free-draw + Square / L-Shape / Rectangle)
  4. `04` **Furnish, View 3D & Export** (Doors, Windows, 3D Orbit, PNG/SVG/PDF)

### 2.5 Starter Floor Plan Templates Showcase
- [ ] Visual gallery of 3–4 realistic architectural plan previews (e.g., *Compact 20×30 ft Studio*, *East-Facing 30×40 ft 2BHK*, *L-Shaped Courtyard Villa*, *40×60 ft Modern Residence*) with real rendered SVG wall footprints. Clicking any template takes the user to login/open that template in the studio!

### 2.6 Footer
- [ ] Clean architectural footer with product links, keyboard shortcuts highlight, and copyright/product badge.

---

## Acceptance Criteria for Step 2
1. Landing page renders crisply at desktop (`1440px`), laptop (`1280px`), and mobile (`375px`) widths with zero horizontal overflow.
2. Hero interactive preview updates dimensions, unit labels, and compass facing live without page reload.
3. All navigation CTAs route smoothly to `/login`, `/signup`, or `/dashboard`.
