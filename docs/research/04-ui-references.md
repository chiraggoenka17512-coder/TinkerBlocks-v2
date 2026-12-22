# 04 — Visual & UX Reference Pack

This document establishes the visual, lighting, and UI/UX benchmarks for the fresh-start **TinkerBlocks** rebuild (dark-mode workbench `#0a0a0c` / `#111115`, crisp PBR hardware rendering, zero bloat).

---

## 1. CRUMB Simulator
- **Local Reference Images (`/docs/research/references/`):**
  - `docs_01_hero.jpg` — Overall workspace mood & realistic board placement
  - `v2_04_rfid_uno_lcd.jpg` — Arduino Uno + LCD + RFID jumper wire routing
  - `v2_05_workspace.jpg` — Bench lighting & camera framing
  - `v2_06_bench.jpg` — Multi-component workbench material contrast
  - `v2_10_mini_boards.jpg` — PCB soldermask, silkscreen & matte FR-4 finish
- **Reference URL:** https://www.crumbsim.com/
- **Visual Breakdown:** Grounded PBR materials (matte FR-4 soldermask, brushed stainless USB shields, slightly glossy ABS breadboard shells), soft neutral studio lighting with subtle contact shadows, and physically sagging flexible jumper wires.
- **3 Rules to Adopt:**
  1. Use **neutral PBR studio lighting + ACES Filmic tone mapping** with subtle ambient occlusion—no bloom halos.
  2. Give breadboards **micro-beveled hole recesses, crisp power rail ink, and subtle matte roughness (`0.45–0.60`)** so parts feel physically seated.
  3. Render wires with **smooth `CatmullRomCurve3` arcs** that lift cleanly off pins and cast faint contact shadows.
- **2 Clutter Traps to Avoid:**
  1. Heavy photorealistic room backgrounds that compete with the circuit and waste GPU RAM.
  2. Floating 3D text labels cluttering every pin at rest (show pin names on hover/selection only).

---

## 2. Flux.ai
- **Reference URL:** https://www.flux.ai/
- **Visual Breakdown:** Browser-native dark-mode ECAD with a sleek right-hand AI copilot rail, live ERC/DRC badges, and clean high-contrast schematic/PCB canvas styling.
- **3 Rules to Adopt:**
  1. Keep the **AI Copilot in a collapsible right-hand sidebar** with structured action cards (e.g., "Fix ERC: missing pull-up on SDA") rather than a blocking modal.
  2. Surface **live ERC/DRC error counts as a compact status pill** in the bottom/top bar; clicking jumps straight to the offending net or component.
  3. Use **subtle translucent borders (`border-white/10`) and crisp monospace labels** for pin numbers, net names, and resistor values.
- **2 Clutter Traps to Avoid:**
  1. Overcrowded inspector sidebars showing dozens of empty advanced electrical fields for beginner parts.
  2. Auto-opening chat popups or marketing banners inside the active workbench.

---

## 3. EasyEDA
- **Reference URL:** https://easyeda.com/
- **Visual Breakdown:** Fast, pragmatic browser schematic-to-PCB workflow with crisp layer visibility toggles, thin ratsnest airwires, clear copper pour outlines, and a one-click manufacturing export dialog.
- **3 Rules to Adopt:**
  1. Place **high-frequency ECAD tools (Route, Via, Pour, Measure, ERC/DRC) in a single compact top/left rail** with single-key shortcuts.
  2. Render **ratsnest lines as thin, low-opacity dashed vectors** that dynamically disappear the instant a trace connects both pads.
  3. Provide a **single-screen Manufacturing Export modal** showing a live layer checklist (Top/Bottom Cu, Mask, Silk, Outline, Drill, BOM/CPL) and one-click `.zip` download.
- **2 Clutter Traps to Avoid:**
  1. Legacy ribbon menus packed with 50+ unlabeled icons and nested sub-menus.
  2. Harsh neon default colors that strain the eyes on dark canvases; keep F.Cu/B.Cu/Silk balanced and muted.

---

## 4. Autodesk Fusion (Electronics + Enclosure Co-Design)
- **Reference URL:** https://www.autodesk.com/products/fusion-360/overview
- **Visual Breakdown:** Split ECAD/MCAD co-design viewport showing a populated PCB seated cleanly inside a translucent 3D enclosure with aligned USB, button, and display cutouts.
- **3 Rules to Adopt:**
  1. Offer a **translucent X-Ray / Ghost enclosure toggle** so users can visually verify USB/LED/button cutout alignment against the live PCB immediately.
  2. Use **color-coded clearance warnings** (subtle red highlight) when a component bounding box collides with an enclosure wall or standoff.
  3. Keep the **ECAD ↔ MCAD sync action explicit and instant** (single "Sync to Enclosure" button reading from `ProjectState`).
- **2 Clutter Traps to Avoid:**
  1. Splitting the screen into 4 cramped viewports by default; default to a single primary viewport with instant mode tabs (`Circuit | PCB | Enclosure | Firmware`).
  2. Overwhelming users with full NURBS sculpting toolbars when parametric box/lid/cutout controls cover 90% of hardware projects.

---

## 5. SOLIDWORKS
- **Reference URL:** https://www.solidworks.com/
- **Visual Breakdown:** Disciplined parametric feature tree, crisp dimension callouts, clean mounting boss/standoff geometry, and intuitive exploded assembly views.
- **3 Rules to Adopt:**
  1. Expose the enclosure as a **short, readable parametric feature tree** (Base Shell → Standoffs → USB Cutout → Lid) where toggling or editing one node updates the Manifold mesh live.
  2. Show **clean millimeter dimension callouts** (W × L × H, wall thickness) directly on the viewport overlay when in Enclosure mode.
  3. Include a **single Exploded View slider (`0% → 100%`)** that smoothly lifts the lid and PCB vertically off the standoffs for assembly verification.
- **2 Clutter Traps to Avoid:**
  1. Deeply nested dialog chains with 5+ tabs just to change wall thickness or standoff height.
  2. Heavy wireframe/sketch overlays visible when not actively editing a dimension.
