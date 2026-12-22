# TinkerBlocks (Rust + WASM) — Phased Implementation Plan

## Goal Description
Rebuild **TinkerBlocks** as a fast, low-memory browser-native hardware studio using a **Rust Cargo workspace compiled to WASM (`wasm-bindgen`)** paired with a thin **React + Vite dark-mode Web UI** (`#0a0a0c` / `#111115`). Every major feature is isolated as a **detachable Rust crate** controlled by Cargo feature flags, sharing a single canonical `ProjectState` JSON schema in millimeters.

### Locked Architecture Decisions (from `/grill-me`)
| Decision | Choice |
|---|---|
| Runtime / UI Target | Rust core/modules → WASM (`wasm-bindgen`) + lightweight React/Vite Web UI |
| Authentication (`mod-auth`) | **Clerk** (pluggable behind `AuthProvider` trait) |
| Phase 1 Vertical Slice | Minimal **Circuit 3D → PCB 2D Gerber export → Enclosure STL** end-to-end |
| AI Copilot & Firmware | **BYOK** (Gemini/OpenAI) gated by Clerk auth; **Web Serial flashing** first, cloud compile later |

---

## Architecture Overview

```mermaid
flowchart LR
  UI["React + Vite Dark UI Shell"] --> WASM["wasm-bindgen Bridge"]
  UI --> AUTH["Clerk Auth Provider"]
  WASM --> CORE["tinkerblocks-core (ProjectState + Netlist)"]
  CORE --> C3D["mod-circuit-3d"]
  CORE --> P2D["mod-pcb-2d (A* + Gerber)"]
  CORE --> E3D["mod-enclosure-3d (STL/3MF)"]
  CORE --> FW["mod-firmware (Web Serial)"]
  CORE --> AI["mod-ai-copilot (BYOK, Auth-Gated)"]
```

---

## User Review Required

> [!IMPORTANT]
> **Workspace Path:** All changes target `C:\Users\Chirag\.gemini\antigravity\scratch\tinkerblocks\`.
> Please confirm you want the React/Vite Web UI placed in `web/` alongside the existing `Cargo.toml` and `crates/` workspace (so Rust and Web toolchains stay cleanly separated).

> [!NOTE]
> **Phase 1 Scope Guard:** Phase 1 proves the full `Circuit → PCB → Enclosure` vertical slice with minimal primitives (breadboard, Uno R4 WiFi, ESP32 DevKit, 5mm LED, resistor, jumper wires). Advanced ECAD pours, Blockly visual programming, and cloud compilation are intentionally deferred to Phases 2–3.

---

## Proposed Changes

### Phase 0 — Tooling, WASM Bridge & Core Serialization (`crates/core`, `web/`)
Set up `serde` + `wasm-bindgen` so `ProjectState` round-trips cleanly between Rust and TypeScript.

#### [MODIFY] `Cargo.toml`
- Add workspace dependencies: `serde`, `serde_json`, `wasm-bindgen` (optional `wasm` feature).
- Add `crates/wasm-bridge` as a workspace member (`crate-type = ["cdylib", "rlib"]`).

#### [MODIFY] `crates/core/src/lib.rs`
- Derive `Serialize, Deserialize` on `ProjectState`, `ComponentInstance`, `WireConnection`, `PcbState`, `EnclosureState`, `FirmwareState`.
- Add deterministic **Union-Find netlist builder** (`compute_nets(&ProjectState) -> Vec<Net>`).

#### [NEW] `crates/wasm-bridge/src/lib.rs`
- Expose minimal WASM entrypoints: `validate_project(json)`, `compute_nets_json(json)`, `export_gerber_zip_files(json)`, `build_enclosure_stl(json)`.

---

### Phase 1 — Full Vertical Slice (`Circuit 3D → PCB 2D Gerber → Enclosure STL`)

#### 1A. `mod-circuit-3d` (Minimal PBR Circuit & Snapping)
- Load existing GLBs from `electronic_components/exports/` (`arduino_uno_r4_wifi.glb`, `esp32_devkit.glb`, `breadboard_830.glb`).
- Pure Rust `snap_to_breadboard(x_mm, z_mm, pitch = 2.54)` helper exported to the Web UI.
- Smooth `CatmullRomCurve3` wire rendering bound strictly to `(componentId, pin)` in `ProjectState`.
- Neutral PBR studio lighting + ACES Filmic tone mapping (zero bloom halos).

#### 1B. `mod-pcb-2d` (2D Canvas + Gerber RS-274X Export)
- Pure Rust **Gerber RS-274X** generator (`F.Cu`, `B.Cu`, `F.Mask`, `B.Mask`, `F.Silk`, `Edge.Cuts`) + **Excellon `.drl`** + **BOM/CPL `.csv`**.
- Pure Rust **EasyEDA `.json`** serializer using `mm / 0.254` (10-mil units).
- Thin HTML5 `<canvas>` renderer with pan/zoom, layer toggles, and live ratsnest from `compute_nets`.
- One-click `.zip` bundling in browser using `fflate`.

#### 1C. `mod-enclosure-3d` (Parametric Casing → Watertight STL)
- Rust generator emitting parametric box shell + mounting standoffs + PCB cutout profiles in **`+Z` up** coordinates.
- Binary **STL** exporter returning `Uint8Array` directly from WASM.
- Viewport X-Ray toggle (`x_ray`) and Exploded View slider (`0.0 → 1.0`) mapped to Three.js **`+Y` up**.

---

### Phase 2 — Clerk Authentication & AI Copilot (`mod-auth`, `mod-ai-copilot`)
- Integrate `@clerk/clerk-react` in `web/` with dark-mode appearance tokens matching `#0a0a0c`.
- Pass verified session state into `mod-auth::AuthProvider` to gate `mod-ai-copilot` and future cloud project saves.
- Implement BYOK (`Gemini` / `OpenAI`) key storage in browser `localStorage` only (never persisted server-side).
- Structured AI action cards for live ERC/DRC suggestions inside the collapsible right-hand sidebar.

---

### Phase 3 — Web Serial Firmware Flashing & Auto-Router (`mod-firmware`, `mod-pcb-2d`)
- Integrate `esptool-js` over Web Serial for ESP32/ESP8266 flashing & serial monitor (`115200` baud).
- Integrate STK500v1 Web Serial driver for Arduino Uno R3 Optiboot `.hex` flashing.
- Add quantized grid **A\* two-layer auto-router** inside a Web Worker running the `mod-pcb-2d` WASM module.
- Optional lazy-loaded `replicad` / OpenCascade.js fallback for `.step` export.

---

## Verification Plan

### Automated Tests
```powershell
# Verify all Rust crates & feature combinations compile and pass unit tests
cargo test --workspace
cargo check --no-default-features --features "circuit-3d"
cargo check --no-default-features --features "pcb-2d"
cargo check --no-default-features --features "enclosure-3d"
cargo check --no-default-features --features "firmware"
cargo check --no-default-features --features "ai-copilot"

# Build WASM bridge & Web UI (once Phase 0 is executed)
wasm-pack build crates/wasm-bridge --target web
cd web; npm run build
```

### Manual Verification
1. **Circuit 3D:** Place an ESP32 DevKit + LED + Resistor on the 830-point breadboard; confirm 2.54 mm snapping and clean PBR shadows (no bloom).
2. **PCB 2D Export:** Switch to PCB tab, verify ratsnest matches Circuit wiring, export `.zip`, and inspect `Edge_Cuts.gm1`, `F_Cu.gtl`, and `PTH.drl` in a Gerber viewer.
3. **Enclosure 3D:** Switch to Enclosure tab, toggle X-Ray and Explode slider, export `.stl`, and confirm watertight mesh dimensions in a slicer.
4. **Auth Gate:** Confirm AI Copilot sidebar is locked when signed out via Clerk and unlocks immediately after sign-in.
