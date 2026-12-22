# 02 — Browser-Native Tech & Export Specs

This document defines the exact browser-native libraries, Web Worker execution boundaries, and manufacturing file specifications for the fresh-start TinkerBlocks rebuild. All heavy geometry, routing, and export jobs run **off the main thread** in Web Workers to keep memory footprint low and UI at 60 FPS.

---

## 1. PCB & Manufacturing Exports

### 1.1 JLCPCB / PCBWay Print-Ready `.zip` Structure
Bundle with `fflate` (tiny, ~8 KB gzipped, Web Worker safe) instead of heavy `jszip` if minimizing RAM.

```text
project-gerbers.zip
├── project-F_Cu.gtl        # Top Copper (RS-274X)
├── project-B_Cu.gbl        # Bottom Copper (RS-274X)
├── project-F_Mask.gts      # Top Solder Mask (RS-274X)
├── project-B_Mask.gbs      # Bottom Solder Mask (RS-274X)
├── project-F_Silkscreen.gto# Top Silkscreen (RS-274X)
├── project-B_Silkscreen.gbo# Bottom Silkscreen (RS-274X)
├── project-Edge_Cuts.gm1   # Board Outline (closed loop, RS-274X)
├── project-PTH.drl         # Plated Through-Hole Drills (Excellon 2)
├── project-NPTH.drl        # Non-Plated Mounting Holes (Excellon 2, optional)
├── bom.csv                 # Bill of Materials (for PCBA)
└── cpl.csv                 # Component Placement List / Pick-and-Place (for PCBA)
```

- **Gerber RS-274X Header Requirements:**
  - Format spec: `%FSLAX46Y46*%` (leading zero omitted, absolute, 4.6 metric precision).
  - Units: `%MOMM*%` (millimeters).
  - Aperture macros & flashes: `%ADD10C,0.250000*%` (circle), `%ADD11R,1.600000X1.600000*%` (rect), `%ADD12O,1.600000X2.200000*%` (oblong).
  - Polarity: `%LPD*%` (dark = copper/silk/mask opening).
  - End of file: `M02*`.
- **Excellon Drill (`.drl`) Requirements:**
  - `M48`, `METRIC,TZ`, tool table `T1C0.800`, `%`, `G90`, `G05`, `T1`, `X...Y...`, `M30`.
- **BOM `.csv` (JLCPCB format):**
  ```csv
  Comment,Designator,Footprint,LCSC Part #
  10k,R1 R2,R_Axial_DIN0207_L6.3mm,C17414
  LED_Red,D1,LED_D5.0mm,C2286
  ```
- **CPL `.csv` (JLCPCB Pick-and-Place format):**
  ```csv
  Designator,Val,Package,Mid X,Mid Y,Rotation,Layer
  R1,10k,R_Axial_DIN0207_L6.3mm,12.500mm,-8.250mm,0,top
  ```

### 1.2 EasyEDA `.json` Schema Notes
- EasyEDA Standard Edition stores coordinates and dimensions in **10-mil units** (`1 unit = 0.254 mm`):
  $$\text{easyeda\_unit} = \frac{\text{mm}}{0.254}$$
- Top-level structure:
  - `head`: `{ docType: "3" /* PCB */, editorVersion, c_para: { name } }`
  - `canvas`: `"CA~1000~1000~#000000~yes~#FFFFFF~10~1000~1000~line~0.5~mm~1~45~visible~0.5~..."`
  - `shape`: Array of tilde-delimited strings (`TRACK~...`, `PAD~...`, `VIA~...`, `LIB~...`, `HOLE~...`, `COPPERAREA~...`).
- **Y-Axis Note:** EasyEDA canvas Y grows downward; invert Y relative to board origin when converting from bottom-left Cartesian `(X, Y)` mm.

---

## 2. Parametric 3D Casing (MCAD)

### 2.1 `manifold-3d` (v4+) / `manifold-cad` in a Web Worker
- **Why Manifold:** Guaranteed watertight (2-manifold) boolean CSG operations, ultra-fast WASM kernel (~300–500 KB), low memory overhead, zero self-intersection failures when generating enclosures with cutouts and standoffs.
- **Coordinate System Conversion:**
  - `manifold-3d`, STL, 3MF, and slicers (PrusaSlicer / Bambu Studio / Cura) use **`+Z` up**.
  - Three.js viewport uses **`+Y` up**.
  - Conversion at the Web Worker boundary:
    - Three.js → Manifold: `(x, y, z) => [x, -z, y]`
    - Manifold → Three.js: `(x, y, z) => [x, z, -y]`
- **Worker Pipeline:**
  1. Receive `enclosure` + `pcb.outlineMm` + `components` bounding boxes from `ProjectState`.
  2. Construct outer shell, subtract inner cavity (wall thickness e.g. `2.0 mm`, clearance `0.4–0.5 mm`).
  3. Union mounting standoffs/bosses at PCB hole coordinates (subtract M2/M2.5/M3 pilot holes).
  4. Subtract aligned USB, DC jack, header, LED, and pushbutton cutouts from component `cutoutProfileMm`.
  5. Return transferable `Float32Array` positions/normals + `Uint32Array` indices to Three.js for instant preview, or serialize binary **STL** / **3MF** / **GLB** for download.

### 2.2 Fillets, Chamfers & STEP Fallback
- **Lightweight (Default):** Use 2D rounded-rectangle profiles (`offset` / arc corners) extruded with `manifold-3d`, plus top/bottom bevel steps (stacked thin extrusions) for fast, zero-bloat chamfers.
- **STEP Export Fallback:** `manifold-3d` outputs meshes (STL/3MF/GLB), not B-Rep NURBS. Only lazy-load **`replicad` + `opencascade.js`** (large WASM, ~20–30 MB) inside a dedicated on-demand worker when the user explicitly clicks **"Export STEP (.step)"**.

---

## 3. 1:1 Real Firmware & Browser Flashing

All direct hardware flashing uses the **Web Serial API** (`navigator.serial`), supported in Chromium-based desktop browsers (Chrome, Edge, Brave).

### 3.1 ESP32 / ESP8266 Flashing & Serial Monitor
- **Library:** `esptool-js` (Espressif's official TypeScript Web Serial flasher).
- **Capabilities:**
  - Auto-reset into bootloader via DTR/RTS toggling.
  - Flash `.bin` firmware images at standard offsets (e.g., `0x1000` bootloader, `0x8000` partition table, `0x10000` app).
  - Read chip MAC, flash size, and stream live UART serial monitor output at `115200` baud.

### 3.2 Arduino Uno / Nano (AVR STK500v1) Flashing
- **Protocol:** STK500v1 over Web Serial at `115200` baud (Optiboot).
- **Minimal Flow (no heavy backend needed):**
  1. Pulse `DTR` low then high (`setSignals({ dataTerminalReady: false/true })`) to reset ATmega328P into bootloader.
  2. Parse Intel HEX (`.hex`) into contiguous byte pages (128 bytes/page for ATmega328P).
  3. Send `STK_GET_SYNC` (`0x30 0x20`), expect `0x14 0x10`.
  4. Loop pages: `STK_LOAD_ADDRESS` (`0x55`, word addr LE) → `STK_PROG_PAGE` (`0x64`, length BE, `'F'`, data, `0x20`).
  5. Leave programming mode (`0x51 0x20`).
- **Library Option:** Use `avrgirl-arduino` or a small (~150-line) custom STK500v1 Web Serial driver for minimum bundle size and clean TypeScript types.

---

## 4. 2D ECAD Canvas & Auto-Routing

### 4.1 Rendering Layer
- **Recommended:** **HTML5 2D Canvas (`<canvas>`)** (with `devicePixelRatio` scaling and pan/zoom transform matrix) or **Konva.js** if rich hit-testing / layer caching is preferred.
- **Why not DOM/SVG for large PCBs:** Canvas stays at 60 FPS even with 500+ pads, ratsnest lines, and copper pours while keeping memory flat.
- **Layer Order (bottom to top):**
  1. Background grid (`#0a0a0c` with subtle 2.54 mm / 1.27 mm dots)
  2. Board outline (`Edge.Cuts`)
  3. Bottom copper pour & traces (`B.Cu`, blue/cyan translucent)
  4. Top copper pour & traces (`F.Cu`, red/amber translucent)
  5. Pads & vias (metallic ring + dark drill hole)
  6. Ratsnest airwires (thin dashed unrouted net indicators)
  7. Silkscreen outlines & reference designators
  8. Active selection / ERC/DRC error markers

### 4.2 Web Worker A* Auto-Router
- Run on a quantized integer grid (e.g., `0.254 mm` / 10-mil or `0.5 mm` pitch) inside `RouterWorker`.
- **Two-Layer Manhattan / 45° Cost Model:**
  - Straight step: `1.0`
  - 45° diagonal step: `1.414`
  - Layer transition (via): penalty `6.0–10.0` (discourages unnecessary vias)
  - Proximity to existing track (clearance halo): blocked or high cost
- Order nets shortest-first (by bounding-box Manhattan distance) and stream incremental routed segments back to the main thread for live progress rendering.
