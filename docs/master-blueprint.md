# TinkerBlocks — Master Blueprint & Architecture Context

> Reference blueprint for expanding TinkerBlocks from its current 3D Breadboard + Blockly + Robotics Studio into a unified **Circuit + PCB + 3D CAD + Real Firmware + AI** platform (combining the best of CRUMB, Flux.ai, EasyEDA, Autodesk Fusion, and SOLIDWORKS).

---

## 1. Master Architecture (One Spine, Five Studios)

One central `ProjectState` JSON (millimeter units) feeds five lazy-loaded studio tabs; heavy math runs in Web Workers / Rust WASM (`crates/tb-core`).

```text
                     ┌─────────────────────────────────────────┐
                     │        AI Engineering Co-Pilot          │
                     │  (Generate → Check ERC/DRC/3D → Fix)    │
                     └────────────────────┬────────────────────┘
                                          ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                     UNIFIED ProjectState (Single Source of Truth)            │
│  Components (mm) • Netlist • Schematic • 2D PCB • 3D Casing • Firmware Code  │
└──────┬───────────────┬──────────────┬───────────────┬────────────────┬───────┘
       ▼               ▼              ▼               ▼                ▼
  [1. 3D Lab]    [2. Schematic]  [3. PCB Studio] [4. 3D CAD]      [5. Code & Flash]
  Breadboard &   2D Diagrams     2-Layer Layout  Parametric       Blockly + C++/Py
  CRUMB Sim      & ERC Check     & Gerber Export Enclosures/STL   & USB Web Serial
  (EXISTING)         (NEW)            (NEW)           (NEW)       (EXISTING + NEW)
```

---

## 2. Benchmark Superpowers

| Benchmark | Core Superpower to Adopt |
| --- | --- |
| **CRUMB** | Grounded PBR hardware realism, 2.54 mm breadboard snapping, smooth 3D jumper wires, zero neon bloom washout. |
| **Flux.ai** | Browser-native AI hardware agent that reads datasheets, auto-wires schematics, and runs live ERC/DRC checks. |
| **EasyEDA** | Fast schematic-to-PCB conversion and one-click manufacturing exports (Gerber, Drill, BOM, CPL, EasyEDA `.json` using `mm / 0.254`). |
| **Autodesk Fusion** | True **ECAD + MCAD co-design**—moving a USB port or button on the PCB shifts the enclosure cutout automatically. |
| **SOLIDWORKS** | Precision parametric modeling (sketches, extrudes, fillets, mounting bosses), mates/hinges, and interference detection. |

---

## 3. Browser-Native Tech Stack

| Layer | Tech | Purpose |
| --- | --- | --- |
| **ECAD (Schematic & 2D PCB)** | HTML5 Canvas / Konva + Web Worker A* Router | 60 FPS panning/zooming with zero lag. |
| **Manufacturing Export** | Pure TypeScript / Rust Generators (`.zip` via `fflate`) | Client-side Gerber RS-274X, Excellon Drill, BOM, CPL, EasyEDA `.json`. |
| **MCAD (3D Casing & Parts)** | `manifold-3d` (Web Worker) + optional `replicad` | Watertight STL/3MF/GLB exports; lazy STEP/fillets fallback. |
| **Real-Hardware Flashing** | Web Serial API (`esptool-js` + AVR STK500) | Flash real ESP32 & Arduino boards over USB from Chrome/Edge. |
| **Core Math / Solvers** | Rust (`crates/tb-core`) → WASM | Deterministic Union-Find netlist, snapping, routing cost, rover odometry. |
| **AI Co-Pilot** | Structured JSON Tool Calling | Self-checking Generate → Check ERC/DRC/3D → Fix loop. |

---

## 4. Phased Build Roadmap (Phases 0 to 8)

- **Phase 0 — Codebase Audit & Cleanup:** Map files, separate UI from solvers, remove dead code, ensure Three.js geometry/texture disposal.
- **Phase 1 — Unified `ProjectState` & Smart Component Library:** Canonical mm schema carrying 3D mesh + bbox, 2D schematic symbol/pinout, 2D PCB footprint, and datasheet/current/cost metadata.
- **Phase 2 — 2D Schematic Studio + Live Sync + ERC:** Orthogonal routing, power/ground flags, net labels, two-way sync with 3D breadboard, automated ERC.
- **Phase 3 — 2D PCB Studio + Auto-Router + DRC:** One-click Convert to PCB, board outline editor, ratsnest, 2-layer copper + vias + pours, Web Worker A* router, DRC.
- **Phase 4 — Direct-to-Print & EasyEDA Export + Live Costing:** Manufacture Drawer producing JLCPCB/PCBWay `.zip` (Gerbers + Excellon + BOM + CPL), EasyEDA `.json` (`mm / 0.254`), live cost panel.
- **Phase 5 — Parametric 3D Casing & Mechanical CAD:** `manifold-3d` auto-enclosure generator (snap-fit shell, standoffs, synced cutouts), interference & DFM checks, STL/3MF/GLB/STEP export.
- **Phase 6 — 1:1 Real Firmware, Web Serial Flashing & HIL Digital Twin:** Blockly/C++/MicroPython bound to `ProjectState` pins, browser USB flashing (`esptool-js` / STK500), live HIL bridge.
- **Phase 7 — Self-Checking Full-Stack AI Co-Pilot:** Cross-layer prompting with automated ERC/DRC/clearance/compile verification loop.
- **Phase 8 — Pro Polish & Sharing:** Power/battery/thermal overlay, auto-exploded views & build manuals, visual hardware version control & shareable links.

---

## 5. Standing Engineering Guardrails

- **Design System:** Central tokens only (`src/theme/tokens.ts` + `src/theme/tokens.css`), 60-30-10 neutral surface tiers (`#090B0E`, `#111419`, `rgba(17,20,25,0.78)` glass), single muted accent (`#2F8A98`), `font-mono tabular-nums`, `150ms` transitions.
- **3D Rendering:** Locked `THREE.NeutralToneMapping`, `toneMappingExposure: 1.0`, `THREE.SRGBColorSpace`, `scene.fog = null`. Zero glowing pin halos.
- **Wire Routing:** Strict orthogonal layer clearance in `manhattanRouter.ts` (`LAYER_Y` 0.20 step, high crossing penalty).
- **Navigation:** Always use `TransitionProvider` (`runTransition`) so loading overlay paints before heavy synchronous mounts.
