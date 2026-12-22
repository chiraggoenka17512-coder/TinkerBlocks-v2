# 01 — Legacy Repo Triage (`tinkerblocks`)

> **Workspace Finding (2026-12-22):** No synced `tinkerblocks` application repository was found in `C:\Users\Chirag\.gemini\antigravity\scratch\` or top-level user directories. The only reusable hardware assets currently present in the workspace are:
> - `C:\Users\Chirag\.gemini\antigravity\scratch\electronic_components\` (Blender-to-GLB PBR component pipeline with pin metadata JSONs)
> - `C:\Users\Chirag\.gemini\antigravity\scratch\crumb-references\` (Local CRUMB Simulator reference screenshots & contact sheet)
>
> Below is the exact triage of **present assets** plus the **SALVAGE / DISCARD / MIGRATION rubric** to apply the moment the legacy TinkerBlocks repository is synced.

---

## 1. Present Workspace Assets Triage

| File / Directory | Category | Rationale & Action |
|---|---|---|
| `electronic_components/exports/arduino_uno_r4_wifi.glb` + `_pins.json` | **SALVAGE (Keep & Refactor)** | Ready-to-load PBR 3D mesh (724 KB) with millimeter pin coordinates. Plug straight into `ProjectState` component registry. |
| `electronic_components/exports/esp32_devkit.glb` + `_pins.json` | **SALVAGE (Keep & Refactor)** | Ready-to-load PBR 3D mesh (300 KB) with pin metadata JSON. |
| `electronic_components/exports/breadboard_830.glb` + `_pins.json` | **SALVAGE (Keep & Refactor)** | Standard 830-tie-point breadboard mesh (35 KB) with 2.54 mm pitch metadata. |
| `electronic_components/exports/display_7seg.glb` + `_pins.json` | **SALVAGE (Keep & Refactor)** | 7-segment display mesh (35 KB) with pinout JSON. |
| `electronic_components/lib_materials.py`, `generate_textures.py`, `build_*.py` | **SALVAGE (Tooling Only)** | Keep outside the browser app bundle (under `/assets-pipeline/` or separate repo) to regenerate future GLBs in Blender. |
| `crumb-references/images/*` | **SALVAGE (Reference Pack)** | Curated CRUMB Simulator PBR & lighting benchmarks (key frames copied into `/docs/research/references/`). |
| `electronic_components/scenes/`, `renders/`, `__pycache__/` | **DISCARD (Do Not Migrate)** | Intermediate Blender build artifacts and Python cache; never commit into the web app repo. |

---

## 2. Legacy TinkerBlocks Repo Triage Checklist (Apply on Sync)

| Module / Pattern | Category | Action |
|---|---|---|
| Working 3D component meshes (procedural or `.glb`) | **SALVAGE (Keep & Refactor)** | Normalize scale to `1 unit = 1 mm` (or consistent `0.001 m` conversion at loader boundary) and `+Y` up for Three.js. |
| Breadboard 2.54 mm snapping math | **SALVAGE (Keep & Refactor)** | Extract into pure function `snapToBreadboardGrid(x, z, pitch = 2.54)` with zero React/Three.js imports. |
| Smooth 3D wiring (`CatmullRomCurve3`) | **SALVAGE (Keep & Refactor)** | Extract curve generator into pure Three.js helper; bind endpoints solely to `(instanceId, pinName)` from `ProjectState`. |
| Blockly (Zelos) blocks & code generators | **SALVAGE (Keep & Refactor)** | Keep block definitions and Arduino/MicroPython generators; decouple workspace serialization into `ProjectState.firmware.blocklyXml`. |
| Netlist / Union-Find connectivity engine | **SALVAGE (Keep & Refactor)** | Move into a headless TypeScript module (`core/netlist.ts`) usable by both 3D view, 2D PCB ratsnest, ERC/DRC, and simulator. |
| Working MCU / circuit simulation runners | **SALVAGE (Keep & Refactor)** | Isolate behind a Web Worker interface (`SimWorker`) consuming netlist JSON + firmware binary/hex. |
| AI Studio boilerplate / generic landing shells | **DISCARD (Do Not Migrate)** | Replace with minimal dark-mode workbench shell (`#0a0a0c` / `#111115`). |
| Dead/stubbed components & unused legacy modes | **DISCARD (Do Not Migrate)** | Do not carry forward placeholder tabs or unimplemented editors. |
| Over-bright / bloomed lighting hacks (`UnrealBloomPass` misuse) | **DISCARD (Do Not Migrate)** | Replace with neutral PBR studio HDRI + ACES Filmic tone mapping (`toneMappingExposure` ~ 1.0–1.15). |
| Hardcoded component offsets / global mutable singletons | **DISCARD (Do Not Migrate)** | Delete in favor of declarative `ProjectState` JSON. |

---

## 3. Migration Notes: Decoupling into Unified `ProjectState` JSON

When migrating salvaged modules, break these couplings first:

1. **Single Source of Truth (`ProjectState`):**
   - `components[]`: `{ id, partId, transform, boardMount, properties }`
   - `wires[]`: `{ id, from: { componentId, pin }, to: { componentId, pin }, color, controlPoints? }`
   - `pcb`: `{ outlineMm[], traces[], vias[], pours[], placements[] }`
   - `enclosure`: `{ style, wallThicknessMm, clearanceMm, cutouts[], bosses[], lidType }`
   - `firmware`: `{ target, mode: "blocks" | "code", blocklyXml?, source, compiledHex? }`
2. **Coordinate System Boundary:**
   - Store all physical dimensions and positions in **millimeters (`mm`)**.
   - Three.js viewport uses `+Y` up; `manifold-3d` / STL / 3MF / STEP use `+Z` up. Convert explicitly at the export/import boundary (`(x, y, z)_Three -> (x, -z, y)_CAD`).
3. **Zero UI Coupling in Core Engines:**
   - Netlist/Union-Find, ERC/DRC, A* auto-router, Gerber exporter, and Manifold CSG builder must run cleanly inside **Web Workers** with no DOM or React dependencies.
4. **Asset Lazy-Loading:**
   - Keep `.glb` assets in `/public/models/` and load on demand when a part is placed, avoiding upfront bundle bloat.
