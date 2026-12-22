# TinkerBlocks Codebase De-Slop Audit Plan

> **Audit Scope:** Full read-only architectural review of all source, config, and asset files across the repository.  
> **Sorting:** Items are numbered **`CLEAN-1` → `CLEAN-30`** strictly from **Lowest Risk / Highest Impact** to **Highest Risk**, then grouped under the 5 architectural buckets below (each bucket is also sorted Lowest Risk → Highest Risk).

---

## Master Execution Roadmap (Lowest Risk / Highest Impact → Highest Risk)

| Order | ID | Bucket | Risk | Summary |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **CLEAN-1** | Dead Weight | Low | Delete 3 orphaned legacy landing components (~3,597 dead lines) |
| 2 | **CLEAN-2** | Dead Weight | Low | Delete orphaned Wokwi 2D code & remove `@wokwi/elements` |
| 3 | **CLEAN-3** | Dead Weight | Low | Delete 7 unreferenced PNG assets in `public/assets/aistudio/` |
| 4 | **CLEAN-4** | Dead Weight | Low | Replace sole `useReducedMotion` import and drop `motion` package |
| 5 | **CLEAN-5** | Dead Weight | Low | Clean up unused/misplaced build dependencies in `package.json` |
| 6 | **CLEAN-6** | Dead Weight | Low | Remove dead 3D helpers, unused CSS rules, and no-op methods |
| 7 | **CLEAN-7** | Dead Weight | Low | Remove zombie prop-drilled `customLedLit` / `onToggleCustomLed` |
| 8 | **CLEAN-8** | Type & Boundary Leaks | Low | Extract `formatResistorLabel` out of Three.js `parts3D.ts` |
| 9 | **CLEAN-9** | Type & Boundary Leaks | Low | Fix `localStorage` error handling, stale modal draft, & scope 3.3V scaling |
| 10 | **CLEAN-10** | Type & Boundary Leaks | Low | Fix `LineSegmentsGeometry` GPU leak & per-request Gemini client init |
| 11 | **CLEAN-11** | Band-Aid Patches | Low | Remove boot-time Firestore probe, fake `resize` dispatch, & untracked timers |
| 12 | **CLEAN-12** | Band-Aid Patches | Low | Remove `_rowMat` monkey-patch scan & per-frame `JSON.stringify` polling |
| 13 | **CLEAN-13** | Shallow & Scattered Logic | Low | Consolidate 5 Blob-download helpers & 3 `hexToRgb` parsers |
| 14 | **CLEAN-14** | Shallow & Scattered Logic | Low | Deduplicate WebGL probe, shared contact-shadow texture, & disposal tracker |
| 15 | **CLEAN-15** | Type & Boundary Leaks | Medium | Invert data/utility imports pointing into `src/components/` |
| 16 | **CLEAN-16** | Type & Boundary Leaks | Medium | Fix silent BLE flash failure, swallowed cloud errors, & incomplete Wiring Guide |
| 17 | **CLEAN-17** | Type & Boundary Leaks | Medium | Fix silent AVR compiler miscompilations & audit legacy Blockly blocks |
| 18 | **CLEAN-18** | Band-Aid Patches | Medium | Replace duplicated GPU-fence `setTimeout` loops & 140ms hover re-render tick |
| 19 | **CLEAN-19** | Band-Aid Patches | Medium | Remove post-hoc `userData` mutations & decouple wire rebuilds from part meshes |
| 20 | **CLEAN-20** | Band-Aid Patches | Medium | Replace `setTimeout` undo/restore suppression with deterministic event guards |
| 21 | **CLEAN-21** | Shallow & Scattered Logic | Medium | Unify circuit draft storage, duplicate undo stacks, & Web Audio contexts |
| 22 | **CLEAN-22** | Shallow & Scattered Logic | Medium | Extract shared `<ModalShell>` and `<InlineEditableItemRow>` primitives |
| 23 | **CLEAN-23** | Shallow & Scattered Logic | Medium | Share 3D board hardware primitives & reconcile dual Uno R3 builders |
| 24 | **CLEAN-24** | Type & Boundary Leaks | Medium | Eliminate `as unknown as` casts with ambient browser API type declarations |
| 25 | **CLEAN-25** | Band-Aid Patches | High | Replace mutable `socketRegistry.ts` singletons mutated inside `useMemo` |
| 26 | **CLEAN-26** | Oversized "God Files" | High | Decompose `Workbench3DCanvas.tsx` (2,741 lines) & 80-prop tunnel |
| 27 | **CLEAN-27** | Oversized "God Files" | High | Decompose `VirtualCircuit.tsx` (2,334 lines) into engine + hooks + view |
| 28 | **CLEAN-28** | Oversized "God Files" | High | Decompose `App.tsx` (1,903 lines) into auth, history, flasher, & view shells |
| 29 | **CLEAN-29** | Oversized "God Files" | High | Split remaining oversized 3D, Blockly, and HUD modules (800–1,680 lines) |
| 30 | **CLEAN-30** | Type & Boundary Leaks | High | Enable TypeScript `"strict": true` incrementally across `tsconfig.json` |

---

## 1. Dead Weight

### CLEAN-1: Delete Orphaned Legacy Landing Page Components (~3,597 lines)
- **ID:** `CLEAN-1`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/components/FallingBlocklyHero.tsx` (lines 1–1000)
  - `/src/components/LandingCinematicSections.tsx` (lines 1–1080)
  - `/src/components/LandingMotionVisuals.tsx` (lines 1–1517)
- **Proposed Fix:** Delete all three unreferenced files—zero files in `src/` import them since the landing page moved to `LandingPage.tsx` + `landing3d/Hero3DCanvas.tsx`.
- **Verification Check:** Run `npm run lint && npm run build` and load `/` to confirm the 3D landing page renders identically with zero console errors.

### CLEAN-2: Delete Orphaned Wokwi 2D Integration & Unused Package
- **ID:** `CLEAN-2`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/components/WokwiParts.tsx` (lines 1–277)
  - `/src/wokwi.d.ts` (lines 1–29)
  - `/package.json` (line 20: `"@wokwi/elements": "^1.9.2"`)
- **Proposed Fix:** Delete `WokwiParts.tsx` and `src/wokwi.d.ts`, and uninstall `@wokwi/elements` from `package.json`; all virtual hardware now uses the Three.js 3D workbench.
- **Verification Check:** Run `npm run lint && npm run build`, then open both Auto-Wire and Build Mode in the 3D workbench to verify all components render cleanly.

### CLEAN-3: Remove 7 Unreferenced PNG Assets
- **ID:** `CLEAN-3`
- **Risk Level:** Low
- **Files Affected:**
  - `/public/assets/aistudio/image_07514ea7.png`
  - `/public/assets/aistudio/image_0bfa1fc2.png`
  - `/public/assets/aistudio/image_a333279b.png`
  - `/public/assets/aistudio/image_a93f2a8a.png`
  - `/public/assets/aistudio/image_bddec832.png`
  - `/public/assets/aistudio/image_cc80de95.png`
  - `/public/assets/aistudio/image_e9166044.png`
- **Proposed Fix:** Delete the entire unused `/public/assets/aistudio/` folder (grep confirms 0 references across `src/` and `index.html`).
- **Verification Check:** Run `npm run build` and inspect the Network tab across landing, dashboard, and workspace views to verify zero 404 asset requests.

### CLEAN-4: Remove `motion` Dependency Used Only for `useReducedMotion`
- **ID:** `CLEAN-4`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/components/LandingPage.tsx` (line 2: `import { useReducedMotion } from 'motion/react'`)
  - `/package.json` (line 27: `"motion": "^12.23.24"`)
- **Proposed Fix:** Replace `useReducedMotion()` in `LandingPage.tsx` with a 6-line native `window.matchMedia('(prefers-reduced-motion: reduce)')` hook (after deleting the orphaned files in `CLEAN-1`), then uninstall `motion`.
- **Verification Check:** Run `npm run build` (confirm smaller bundle size) and toggle "Emulate CSS media feature prefers-reduced-motion: reduce" in DevTools on `/` to verify reduced-motion behavior still activates.

### CLEAN-5: Clean Up Unused & Misplaced Dependencies in `package.json`
- **ID:** `CLEAN-5`
- **Risk Level:** Low
- **Files Affected:**
  - `/package.json` (lines 15, 17–19, 23, 31, 37–38)
- **Proposed Fix:** Remove unused `autoprefixer` (line 37; Tailwind v4 uses `@tailwindcss/vite`) and `esbuild` (line 38; Vite bundles its own esbuild), and move build/lint/type packages (`@firebase/eslint-plugin-security-rules`, `@tailwindcss/vite`, `@types/three`, `@vitejs/plugin-react`, `eslint`, `vite`) from `dependencies` to `devDependencies`.
- **Verification Check:** Run a clean `npm install && npm run lint && npm run build` and verify `npm run start` boots `server.ts` cleanly.

### CLEAN-6: Remove Dead 3D Builders, Unused CSS Classes, and No-Op Methods
- **ID:** `CLEAN-6`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/components/workbench3d/parts3D.ts` (lines 83–91, 102, 1265–1366: unused `Motor3DHandle` & `createMotor3D`, superseded by `createDcFan3D`)
  - `/src/index.css` (lines 25–39: unused `.workshop-grid-bg` and `.landing-dot-grid`)
  - `/src/components/landing3d/arduinoUnoProcedural.ts` (lines 736, 749, 1617–1622: empty `seamGlowGroup` and dead `setSeamGlowIntensity` / `materials.seamGlow` / `materials.traceGlow`)
  - `/src/components/workbench3d/extraParts3D.ts` (lines 651–653: empty no-op `dht11.update`)
  - `/src/components/workbench3d/wireMeshes3D.ts` (lines 18, 274: `energized` param accepted in `updateVisualState` but ignored)
- **Proposed Fix:** Delete `createMotor3D`/`Motor3DHandle`, the two dead CSS classes, the empty `seamGlowGroup` rig, and either remove or wire up the ignored `energized` wire parameter and empty `dht11.update` method.
- **Verification Check:** Run `npm run lint && npm run build`, then verify the landing page 3D Uno animation and a DC Fan / DHT11 circuit in the 3D workbench.

### CLEAN-7: Strip Zombie `customLedLit` State and `onToggleCustomLed` Prop Tunnel
- **ID:** `CLEAN-7`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/components/VirtualCircuit.tsx` (lines 424, 612, 647, 2252, 2291)
  - `/src/components/workbench3d/Workbench3DCanvas.tsx` (lines 109, 175, 202, 416, 443, 571, 586, 796, 2691, 2718)
  - `/src/components/workbench3d/ScopeHud.tsx` (lines 104, 128, 191, 215, 784, 796)
  - `/src/components/workbench3d/PartsTray.tsx` (lines 383, 395 — declared in props interface and never even destructured)
- **Proposed Fix:** Remove `customLedLit` and `onToggleCustomLed` across all four files; Build Mode LEDs are exclusively driven by `solveResult.partBindings` (`Workbench3DCanvas.tsx:1109–1111`), making this state dead weight.
- **Verification Check:** Run `npm run lint && npm run build`, enter Build Mode, place and wire an LED to D13 + GND via a resistor, and verify it still lights when the simulation runs.

---

## 2. Band-Aid Patches

### CLEAN-11: Remove Boot-Time Firestore Probe, Fake `resize` Dispatch, & Untracked Timers
- **ID:** `CLEAN-11`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/firebase.ts` (lines 88–97: unconditional `void testConnection()` firing `getDocFromServer(doc(db, 'test', 'connection'))` on every page load)
  - `/src/App.tsx` (lines 222–228: `35ms` `setTimeout(() => window.dispatchEvent(new Event('resize')), 35)` hack on tab switch)
  - `/src/components/CodePreviewPanel.tsx` (line 80: untracked `setTimeout(() => setCopied(false), 1800)`)
  - `/src/components/VirtualCircuit.tsx` (line 722: untracked `setTimeout(() => setTxFlash(false), 120)`)
- **Proposed Fix:** Delete the unconditional `testConnection()` probe (surface real errors on actual user Firestore queries), remove the synthetic `resize` dispatch (`BlocklyEditor.tsx:367–370` already observes layout via `ResizeObserver`), and store/clear timer refs on unmount in `CodePreviewPanel` and `VirtualCircuit`.
- **Verification Check:** Reload `/` as a guest and confirm zero failed `test/connection` Firestore requests in DevTools; switch between Blocks and 3D Circuit modes repeatedly and confirm Blockly resizes cleanly.

### CLEAN-12: Remove `_rowMat` Monkey-Patch Scan & Per-Frame `JSON.stringify` Polling
- **ID:** `CLEAN-12`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/components/workbench3d/breadboardModel3D.ts` (lines 385, 447–455: attaches `_rowMat` via `as unknown as` then scans `bbGroup.children` with `Array.from(...).find(...)`)
  - `/src/components/workbench3d/extraParts3D.ts` (line 362: calls `JSON.stringify(commands)` on every 60fps animation frame in `oled.update()`)
- **Proposed Fix:** Register `rowMeshes.set(row, mesh)` directly at creation time on line 387 of `breadboardModel3D.ts` to delete the monkey-patch loop, and guard OLED canvas redraws by comparing the `commands` array reference (plus `powered` boolean) instead of serializing JSON every frame.
- **Verification Check:** Drag a part over the breadboard to confirm row highlights still work, and run an OLED starter project while checking Chrome Performance flamegraph to verify zero per-frame `JSON.stringify` allocations.

### CLEAN-18: Replace Duplicated GPU-Fence `setTimeout` Loops & 140ms Hover Re-Render Tick
- **ID:** `CLEAN-18`
- **Risk Level:** Medium
- **Files Affected:**
  - `/src/components/landing3d/Hero3DCanvas.tsx` (lines 135–153: `afterDraw()` `fenceSync` + `setTimeout(poll, 5)` / `setTimeout(cb, 80)`)
  - `/src/components/workbench3d/Workbench3DCanvas.tsx` (lines 466, 932–954, 1930–1935, 2597: duplicated `afterDraw()` loop, `setHoverLiveTick` 140ms `setInterval` forcing full 2,741-line React re-renders, and synchronous `mountRef.current?.clientWidth` read during render)
  - `/src/components/workbench3d/ScopeHud.tsx` (lines 240–324: recursive `window.setTimeout(sampleAndDraw, 55)` oscilloscope loop)
- **Proposed Fix:** Extract a single shared `createRenderLoop({ isSoftwareGl, renderer, onFrame })` helper for both 3D canvases, move the floating hover tooltip into a self-contained child component (so its 140ms voltage refresh never re-renders `Workbench3DCanvas` / `ScopeHud` / `PartsTray`), and drive the oscilloscope via a throttled `requestAnimationFrame` callback.
- **Verification Check:** Hover over a blinking LED pin while simulation runs and verify in React DevTools Profiler that only the small tooltip component re-renders (not `ScopeHud` or `PartsTray`); verify smooth oscilloscope trace and software-WebGL fallback.

### CLEAN-19: Remove Post-Hoc `userData` Mutations & Decouple Wire Rebuilds From Part Meshes
- **ID:** `CLEAN-19`
- **Risk Level:** Medium
- **Files Affected:**
  - `/src/components/workbench3d/Workbench3DCanvas.tsx` (lines 1623–1928; specifically post-hoc `userData` patches at lines 1701–1702, 1736–1737, 1767–1768, 1785–1786, 1801–1802, 1828–1830, 1887–1889)
  - `/src/components/workbench3d/extraParts3D.ts` (lines 838–845: sets `interactiveType: 'slideswitch'` even when `customId` is provided)
- **Proposed Fix:** Have every `create*3D` factory assign the proper `interactiveType` directly when `customId` is passed, and split the monolithic Build Mode `useEffect` (`1623–1928`) into two independent effects—one for `customParts` meshes and one for `studentWires` routing—so adding/removing a wire does not dispose and rebuild every 3D component and canvas texture.
- **Verification Check:** In Build Mode, place an LCD, OLED, Slide Switch, and LED, then draw and delete 5 jumper wires while confirming zero visual flicker on parts and full click/toggle interactivity on the Slide Switch.

### CLEAN-20: Replace Magic-Number `setTimeout` History-Suppression Guards
- **ID:** `CLEAN-20`
- **Risk Level:** Medium
- **Files Affected:**
  - `/src/App.tsx` (lines 261, 1059–1104: `restoreReleaseTimerRef` with hardcoded `140ms` timeout resetting `isRestoringHistoryRef.current`)
  - `/src/components/BlocklyEditor.tsx` (lines 146–157: `40ms` timeout; lines 386–420: `70ms` timeout resetting `isRestoringRef.current`)
- **Proposed Fix:** Wrap programmatic workspace loads (`Blockly.serialization.workspaces.load`) in `Blockly.Events.disable()` / `try...finally { Blockly.Events.enable(); }` plus a synchronous restoration depth counter instead of guessing with `40ms`/`70ms`/`140ms` timeouts.
- **Verification Check:** Perform rapid `Cmd/Ctrl+Z` and `Cmd/Ctrl+Shift+Z` across mixed Blockly edits and 3D Build Mode wire edits, verifying no phantom undo snapshots are pushed and undo/redo steps match 1-to-1.

### CLEAN-25: Replace Module-Level Mutable Singletons Mutated Inside React `useMemo`
- **ID:** `CLEAN-25`
- **Risk Level:** High
- **Files Affected:**
  - `/src/components/workbench3d/socketRegistry.ts` (lines 32–33, 59–60, 225, 380–393: mutable globals `currentBbCols`, `currentBoardId`, `export let BB_W`, mutated `BB_POS`, global `REGISTRY` Map)
  - `/src/components/VirtualCircuit.tsx` (lines 483–484, 512–513: calls `setActiveBoardId(boardId)` and `setBreadboardColumns(bbCols)` directly inside `useMemo`—impure render side effects)
  - `/src/components/workbench3d/Workbench3DCanvas.tsx` (lines 1361, 1404, 1423, 1629: re-mutates the same singletons across 4 separate `useEffect`s)
- **Proposed Fix:** Refactor `socketRegistry.ts` into a pure factory `createSocketLayout(boardId, bbCols)` returning an immutable layout object (coordinates, dimensions, offboard registry) passed via React `useMemo` into `autoAssembler`, `breadboardNetSolver`, `manhattanRouter`, and 3D builders.
- **Verification Check:** Switch boards (Uno → Nano → ESP32) and drag the Breadboard Size slider (18 → 60 cols) in both Auto-Wire and Build Mode under React `<StrictMode>`, confirming all wires, pins, and net-solver bindings stay aligned with zero stale-coordinate glitches.

---

## 3. Shallow & Scattered Logic

### CLEAN-13: Consolidate Duplicated Blob File-Download Helpers (5x) & Hex-RGB Parsers (3x)
- **ID:** `CLEAN-13`
- **Risk Level:** Low
- **Files Affected:**
  - Blob download copies: `/src/App.tsx` (lines 580–591), `/src/components/HardwareModals.tsx` (lines 30–40 **and** duplicated again at lines 172–182), `/src/utils/circuitStorage.ts` (lines 151–165), `/src/components/workbench3d/SchematicViewerModal.tsx` (lines 598–613)
  - Hex-to-RGB copies: `/src/arduino/cppGenerator.ts` (lines 11–19), `/src/arduino/avrHexCompiler.ts` (lines 33–41), `/src/components/VirtualCircuit.tsx` (lines 153–160)
- **Proposed Fix:** Create `src/utils/download.ts` (`downloadBlobFile(content, filename, mimeType)`) and `src/utils/color.ts` (`parseHexRgb(hex)`), replacing all 8 copy-pasted implementations.
- **Verification Check:** Export `.ino`, `.hex`, `.json` circuit, and `.svg` schematic files from the UI and verify each downloads with valid content; run an RGB LED block program to verify color parsing matches in simulator, C++, and `.hex` output.

### CLEAN-14: Consolidate WebGL Software Detection, Shared Contact-Shadow Texture, & Disposal Tracking
- **ID:** `CLEAN-14`
- **Risk Level:** Low
- **Files Affected:**
  - Software WebGL probe: `/src/components/landing3d/studioPipeline.ts` (line 123) and `/src/components/workbench3d/workbenchScene.ts` (line 31)
  - Per-instance 256×256 shadow texture allocation: `/src/components/workbench3d/unoModel3D.ts` (line 346), `/src/components/workbench3d/boardModels3D.ts` (lines 118, 482), `/src/components/workbench3d/breadboardModel3D.ts` (line 191), `/src/components/workbench3d/parts3D.ts` (lines 158, 450, 862), `/src/components/workbench3d/extraParts3D.ts` (lines 85, 276, 882)
  - Copy-pasted `disposables` + `track()` boilerplate (16+ occurrences across `parts3D.ts`, `extraParts3D.ts`, `breadboardModel3D.ts`, `Workbench3DCanvas.tsx:1369–1373`)
- **Proposed Fix:** Create a deep `src/components/threeShared/threeUtils.ts` module exporting `detectSoftwareWebGL()`, a lazy reference-counted `getSharedContactShadowTexture()`, and `createDisposableTracker()`.
- **Verification Check:** Load a full-kit Auto-Wire circuit and inspect `renderer.info.memory.textures` in console before/after to verify redundant contact-shadow GPU textures drop from 9+ down to 1, with identical shadow visuals.

### CLEAN-21: Unify Local Circuit Draft Storage, Duplicate Undo Stacks, & AudioContext Engines
- **ID:** `CLEAN-21`
- **Risk Level:** Medium
- **Files Affected:**
  - Duplicate circuit draft loaders & dual-key writes: `/src/App.tsx` (lines 150–175) and `/src/components/VirtualCircuit.tsx` (lines 162–193, 405–422)
  - Duplicate undo/redo stacks & keyboard handlers: `/src/App.tsx` (lines 259–391, 1052–1210), `/src/components/BlocklyEditor.tsx` (lines 105–188, 424–446), `/src/components/VirtualCircuit.tsx` (lines 342–381, 1338–1352, 2135–2139)
  - Duplicate Web AudioContext managers: `/src/utils/soundEffects.ts` (lines 1–160) and `/src/components/landing3d/soundEngine.ts` (lines 1–215)
- **Proposed Fix:** Move single-source-of-truth draft load/save helpers into `src/utils/circuitStorage.ts` (eliminating dual-key writes), remove local fallback undo stacks in `BlocklyEditor` and `VirtualCircuit` in favor of the single global history controller, and share one lazy `getSharedAudioContext()` helper across both audio modules.
- **Verification Check:** Edit a circuit, refresh the browser, and confirm the draft restores identically; test `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` in both Blocks and Build Mode, and verify buzzer + landing audio play without creating duplicate `AudioContext` instances.

### CLEAN-22: Extract Shared Modal Chrome & Inline Rename/Delete CRUD Rows
- **ID:** `CLEAN-22`
- **Risk Level:** Medium
- **Files Affected:**
  - Duplicated modal overlay/header/escape-close shells: `/src/components/AuthErrorModal.tsx`, `/src/components/HardwareModals.tsx`, `/src/components/ProjectLibraryModal.tsx`, `/src/components/WiringGuideModal.tsx`, `/src/components/ProjectsDashboard.tsx` (lines 775–814), `/src/components/workbench3d/CircuitLibraryModal.tsx` (lines 125–159), `/src/components/workbench3d/SchematicViewerModal.tsx` (lines 618–654)
  - Duplicated inline rename + delete confirmation flows: `/src/components/ProjectsDashboard.tsx` (lines 461–495 duplicated verbatim at lines 634–668) and `/src/components/workbench3d/CircuitLibraryModal.tsx` (lines 282–364)
- **Proposed Fix:** Create a reusable `<ModalShell>` (handling backdrop click, `Escape` key, focus semantics, and header/close chrome) and an `<EditableLibraryItem>` component for inline rename + two-step delete confirmation.
- **Verification Check:** Open every modal (Auth Error, Hardware Setup, Flasher, Project Library, Wiring Guide, Circuit Library, Schematic Viewer), verify `Escape` and backdrop dismiss work consistently, and test rename + delete on both Projects Dashboard and Circuit Library.

### CLEAN-23: Consolidate 3D Board Primitives & Reconcile Dual Procedural Arduino Uno Builders
- **ID:** `CLEAN-23`
- **Risk Level:** Medium
- **Files Affected:**
  - Duplicated female header strips, SMD status LEDs, and spring-damped reset switches: `/src/components/workbench3d/unoModel3D.ts` (lines 338–828) and `/src/components/workbench3d/boardModels3D.ts` (lines 110–347 for Nano, lines 474–710 for ESP32)
  - Dual procedural Arduino Uno R3 implementations: `/src/components/landing3d/arduinoUnoProcedural.ts` (1,679 lines) vs `/src/components/workbench3d/unoModel3D.ts` (829 lines)
- **Proposed Fix:** Extract shared board hardware builders (`createHeaderStrip`, `createSmdStatusLed`, `createTactileResetSwitch`) into `src/components/workbench3d/boardPrimitives3D.ts` for Uno/Nano/ESP32, and share PCB/component geometry helpers where the landing hero and workbench Uno overlap.
- **Verification Check:** Inspect the Landing Page 3D Uno plus all 3 selectable boards (Arduino Uno R3, Arduino Nano, ESP32 DevKit) in the 3D Workbench, verifying status LEDs (ON/L/TX) and clickable Reset button animation on every board.

---

## 4. Oversized "God Files"

### CLEAN-26: Decompose `Workbench3DCanvas.tsx` (2,741 lines) & 80-Prop Tunnel
- **ID:** `CLEAN-26`
- **Risk Level:** High
- **Files Affected:**
  - `/src/components/workbench3d/Workbench3DCanvas.tsx` (lines 1–2741; 82 props at lines 126–208)
  - `/src/components/workbench3d/ScopeHud.tsx` (lines 76–152: 77 pass-through props)
  - `/src/components/workbench3d/PartsTray.tsx` (lines 364–402: 38 props)
- **Proposed Fix:** Split `Workbench3DCanvas.tsx` into focused hooks/modules—`useWorkbenchEngine.ts` (scene + RAF tick), `useAutoWireSync.ts` (lines 1418–1620), `useStudentCircuitSync.ts` (lines 1623–1928), `useDragDropPlacement.ts` (lines 1937–2244), `buildSocketRoleMap.ts` (lines 2247–2372), and `CanvasHoverTooltip.tsx` (lines 2449–2638)—and provide workbench state/actions via a `WorkbenchContext` to eliminate the 3-level prop tunnel.
- **Verification Check:** Run `npm run lint && npm run build`, then test drag-and-drop placement, quick-add placement, wire drawing, undo, delete tool, board switching, and Auto-Wire vs Build Mode switching end-to-end.

### CLEAN-27: Decompose `VirtualCircuit.tsx` (2,334 lines)
- **ID:** `CLEAN-27`
- **Risk Level:** High
- **Files Affected:**
  - `/src/components/VirtualCircuit.tsx` (lines 1–2334: mixes full AST interpreter at lines 750–1282, Build Mode part/wire placement & collision nudging at lines 1561–1904, circuit library CRUD, challenge progress, keyboard shortcuts, and 90-prop rendering at lines 2195–2297)
- **Proposed Fix:** Extract the headless Arduino AST runtime into `src/simulation/arduinoRuntime.ts`, move Build Mode state & circuit persistence into `useBuildCircuitController.ts`, and reduce `VirtualCircuit.tsx` to a thin coordinator (<350 lines) that wires the runtime to `Workbench3DCanvas` and modals.
- **Verification Check:** Run starter projects covering LED blink, PWM fade, RGB, Servo, Ultrasonic, LCD, OLED, 7-Segment, LDR, DHT11, and DC Fan, confirming identical Serial output and 3D hardware responses.

### CLEAN-28: Decompose `App.tsx` (1,903 lines)
- **ID:** `CLEAN-28`
- **Risk Level:** High
- **Files Affected:**
  - `/src/App.tsx` (lines 1–1903: mixes route/view switching, Firebase auth & Firestore subscriptions, global undo/redo history, Web Serial/BLE flashing, header dropdowns, and full workspace JSX)
- **Proposed Fix:** Extract `useAuthAndCloudProjects.ts`, `useGlobalWorkspaceHistory.ts`, `useHardwareConnection.ts`, and presentational components (`WorkspaceHeader.tsx`, `BoardSelectorMenu.tsx`) so `App.tsx` only composes top-level views (~250 lines).
- **Verification Check:** Verify guest sign-in/out, cloud project create/open/rename/delete, starter project loading, switching between Landing / Dashboard / Blocks / Standalone Circuit Builder, and Web Serial/BLE connect buttons.

### CLEAN-29: Split Remaining Oversized 3D, Blockly, and HUD Modules (800–1,680 lines)
- **ID:** `CLEAN-29`
- **Risk Level:** High
- **Files Affected:**
  - `/src/components/landing3d/arduinoUnoProcedural.ts` (1,679 lines: separate 2D canvas PCB texture generator at lines 88–471 from 3D hardware meshes at lines 895–1597)
  - `/src/arduino/blocks.ts` (1,541 lines: split block JSON definitions, category toolbox config, and search index)
  - `/src/components/workbench3d/parts3D.ts` (1,366 lines) & `/src/components/workbench3d/extraParts3D.ts` (1,002 lines): split by component family (`parts/leds.ts`, `parts/sensors.ts`, `parts/displays.ts`, `parts/actuators.ts`)
  - `/src/components/workbench3d/autoAssembler.ts` (1,119 lines), `/src/components/workbench3d/socketRegistry.ts` (1,108 lines), `/src/components/workbench3d/breadboardNetSolver.ts` (994 lines)
  - `/src/components/workbench3d/PartsTray.tsx` (970 lines: extract `Part3DIcon.tsx` SVGs at lines 94–242 and `describePartBinding.ts` at lines 244–362)
  - `/src/components/workbench3d/ScopeHud.tsx` (934 lines: split into `WorkbenchTopBar.tsx`, `BuildModeToolbar.tsx`, `ManualPinTester.tsx`, and `OscilloscopeCanvas.tsx`)
  - `/src/components/workbench3d/SchematicViewerModal.tsx` (844 lines: separate pure SVG generator from React modal UI)
  - `/src/components/ProjectsDashboard.tsx` (818 lines: separate `ProjectCard.tsx` and `CircuitCard.tsx`)
- **Proposed Fix:** Break each module cleanly along its data-generation vs. rendering boundary (starting with UI/SVG splits like `PartsTray.tsx`, `ScopeHud.tsx`, and `SchematicViewerModal.tsx` before touching 3D builders and net solvers).
- **Verification Check:** Run `npm run lint && npm run build` after each split and visually verify the corresponding view (Landing 3D Uno, Blockly toolbox search, Parts Tray, Scope HUD, Schematic SVG export, and Dashboard).

---

## 5. Type & Boundary Leaks

### CLEAN-8: Extract `formatResistorLabel` Out of Three.js `parts3D.ts`
- **ID:** `CLEAN-8`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/components/workbench3d/parts3D.ts` (defines `formatResistorLabel` inside a 1,366-line Three.js mesh module)
  - `/src/components/workbench3d/breadboardNetSolver.ts` (line 2: imports `formatResistorLabel` from `./parts3D`)
  - `/src/components/workbench3d/SchematicViewerModal.tsx` (line 5: imports `formatResistorLabel` from `./parts3D`)
  - `/src/components/workbench3d/PartsTray.tsx` (line 13: imports `formatResistorLabel` from `./parts3D`)
- **Proposed Fix:** Move `formatResistorLabel` into `studentCircuitTypes.ts` (or a pure `src/utils/electronicsFormat.ts` utility) so pure electrical solvers, 2D SVG schematics, and React HUDs no longer pull in Three.js mesh builders.
- **Verification Check:** Run `npm run lint && npm run build` and verify resistor labels (`220Ω`, `1kΩ`, `10kΩ`) still render accurately in Parts Tray, Schematic Viewer, and Build Mode tooltips.

### CLEAN-9: Fix Missing `localStorage` Error Handling, Stale Modal Draft, & Scope 3.3V Scaling Bug
- **ID:** `CLEAN-9`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/utils/projectStorage.ts` (lines 49, 55: `localStorage.setItem` has no `try/catch`, throwing in private browsing or quota-full states unlike `circuitStorage.ts`)
  - `/src/components/workbench3d/CircuitLibraryModal.tsx` (line 69: `useState(currentCircuitName || ...)` never resets when `currentCircuitName` changes across openings because `if (!open) return null` sits inside the mounted component)
  - `/src/components/workbench3d/ScopeHud.tsx` (line 312: normalizes oscilloscope Y-axis by hardcoded `buf[i] / 5` instead of `buf[i] / maxV`, causing 3.3V ESP32 signals to render underscaled)
- **Proposed Fix:** Wrap `projectStorage.ts` writes in `try/catch`, sync `nameDraft` via `useEffect([open, currentCircuitName])` in `CircuitLibraryModal.tsx`, and divide by `maxV` on line 312 of `ScopeHud.tsx`.
- **Verification Check:** Open Circuit Library on Circuit A, switch to Circuit B, reopen Circuit Library and verify the save input reflects Circuit B's name; select ESP32 DevKit, drive a HIGH pin, and confirm the oscilloscope trace reaches full 3.3V scale.

### CLEAN-10: Fix GPU `LineSegmentsGeometry` Memory Leak & Per-Request Gemini Client Instantiation
- **ID:** `CLEAN-10`
- **Risk Level:** Low
- **Files Affected:**
  - `/src/components/landing3d/arduinoUnoProcedural.ts` (lines 63–76, 628–647, 755, 1653–1657: `createEdgesLine2` creates `LineSegmentsGeometry` instances that are never pushed to `ownedGeometries` or disposed on unmount)
  - `/server.ts` (line 123: instantiates `new GoogleGenAI({ apiKey })` on every `POST /api/coding-buddy` call with no timeout/abort guard)
- **Proposed Fix:** Push every `LineSegmentsGeometry` created by `createEdgesLine2` into `ownedGeometries` so `dispose()` frees all GPU buffers on unmount, and lazily cache a singleton `GoogleGenAI` client in `server.ts` with an `AbortController` timeout.
- **Verification Check:** Navigate Landing → Dashboard → Landing 5 times and confirm `renderer.info.memory.geometries` stays flat; send a Coding Buddy prompt and confirm `/api/coding-buddy` returns normally and cleanly handles timeouts.

### CLEAN-15: Invert Layer Boundaries (Data/Utils/Root Importing From UI Component Folders)
- **ID:** `CLEAN-15`
- **Risk Level:** Medium
- **Files Affected:**
  - `/src/firebase.ts` (lines 26–30: imports types from `./components/workbench3d/studentCircuitTypes`)
  - `/src/utils/circuitStorage.ts` (lines 2–6: imports types from `../components/workbench3d/studentCircuitTypes`)
  - `/src/App.tsx` (lines 83–84: imports `SANDBOX_CIRCUIT_STORAGE_KEY` from `./components/workbench3d/circuitChallenges` and types from `./components/workbench3d/studentCircuitTypes`)
  - `/src/components/SerialBuildDrawer.tsx` (line 4: imports `SerialLogEntry` from `./VirtualCircuit`)
  - `/src/components/workbench3d/circuitChallenges.ts` (lines 627–647: embeds `localStorage` persistence helpers inside a static curriculum data file)
- **Proposed Fix:** Move shared circuit/serial domain types into `src/types/circuit.ts` and move challenge completion `localStorage` helpers into `src/utils/circuitStorage.ts`, ensuring a strict one-way dependency graph (`types` → `utils`/`firebase`/`arduino` → `components`).
- **Verification Check:** Run `npm run lint && npm run build` and verify with `grep -rn "components/" src/firebase.ts src/utils/ src/arduino/` that zero non-UI modules import from `src/components/`.

### CLEAN-16: Fix Silent BLE Flash Failure, Swallowed Cloud Errors, & Incomplete Wiring Guide
- **ID:** `CLEAN-16`
- **Risk Level:** Medium
- **Files Affected:**
  - `/src/arduino/flasher.ts` (lines 97–99, 141–152, 250–256: if a BLE device lacks the Nordic/HM-10 UART characteristic, `uploadHexToHardware` loops and reports `100% "Upload complete!"` without transmitting bytes; `disconnectHardware` leaks `disconnect`/`gattserverdisconnected` listeners)
  - `/src/App.tsx` (lines 649–651: `subscribeCloudCircuits` errors only `console.error` and never inform the user)
  - `/src/components/WiringGuideModal.tsx` (ignores newer AST fields `ldrPins`, `dhtPins`, `slideSwitchPins`, `sevenSegPins`, `usesLcd`, `usesOled`—silently showing "No hardware pin blocks detected yet")
- **Proposed Fix:** Throw an explicit error in `flasher.ts` when no writable BLE UART characteristic is discovered and detach event listeners on disconnect; route `subscribeCloudCircuits` errors to a user-visible toast/banner in `App.tsx`; add pin-mapping rows in `WiringGuideModal.tsx` for all remaining AST hardware fields.
- **Verification Check:** Open a starter project using LCD/OLED/DHT11/LDR/7-Segment and open the Wiring Guide modal to verify every component's wiring instructions appear; inspect `flasher.ts` error path with a unit test or mock BLE device lacking UART characteristics.

### CLEAN-17: Fix Silent AVR Compiler Miscompilations & Audit Legacy Blockly Blocks
- **ID:** `CLEAN-17`
- **Risk Level:** Medium
- **Files Affected:**
  - `/src/arduino/avrHexCompiler.ts` (line 253: silent `Math.max(-64, Math.min(63, offset))` branch clamping produces corrupt machine code; lines 541–544: `DIV` ignores right operand and hardcodes `lsr` divide-by-2; `MOD` unhandled; lines 942–946: `slideSwitchPins`/`sevenSegPins` omitted from DDR pin initialization)
  - `/src/arduino/blocks.ts` (lines 174–187 `arduino_buzzer_tone`, lines 395–406 `arduino_map_analog`: legacy blocks omitted from toolbox and starter projects, still parsed in `src/arduino/ast.ts:105, 371`)
- **Proposed Fix:** Fail fast with a clear compiler diagnostic in `avrHexCompiler.ts` when a relative branch exceeds `[-64, 63]` or when unsupported `DIV`/`MOD` math is encountered (or emit a real software division routine), initialize `slideSwitchPins`/`sevenSegPins` DDR bits, and either deprecate/document or remove the two unreachable legacy blocks after checking saved user projects.
- **Verification Check:** Compile a large sketch with division (`a / 3`) and a slide-switch sketch via the `.hex` exporter, verifying either valid AVR instructions or an explicit compiler warning instead of silent corruption.

### CLEAN-24: Replace `as unknown as` Escape Hatches With Proper Browser API Typings
- **ID:** `CLEAN-24`
- **Risk Level:** Medium
- **Files Affected:**
  - `/src/arduino/flasher.ts` (lines 70, 120: `navigator as unknown as { serial?: ...; bluetooth?: ... }`)
  - `/src/components/BlocklyEditor.tsx` (lines 218, 246, 278, 281: `as unknown as` casts on Blockly flyout/toolbox APIs)
  - `/src/utils/soundEffects.ts` (line 38) & `/src/components/landing3d/soundEngine.ts` (line 76: `window as unknown as { webkitAudioContext?: ... }`)
- **Proposed Fix:** Add a clean `src/types/browserApis.d.ts` declaring `Navigator.serial`, `Navigator.bluetooth`, and `Window.webkitAudioContext`, and replace Blockly `as unknown as` casts with typed helper guards against Blockly's exported `IFlyout` / `ToolboxDefinition` interfaces.
- **Verification Check:** Run `grep -rn "as unknown as" src/` to confirm zero remaining double-casts, then run `npm run lint && npm run build` and test Blockly toolbox search + audio playback.

### CLEAN-30: Enable TypeScript `"strict": true` Incrementally in `tsconfig.json`
- **ID:** `CLEAN-30`
- **Risk Level:** High
- **Files Affected:**
  - `/tsconfig.json` (currently omits `"strict": true`, `"strictNullChecks": true`, and `"noImplicitAny": true`)
- **Proposed Fix:** Enable `"noImplicitAny": true` first, fix flagged signatures across `src/`, and then enable `"strictNullChecks": true` / `"strict": true` (after `CLEAN-26`–`CLEAN-29` reduce file sizes so fixes stay localized).
- **Verification Check:** Run `npx tsc --noEmit && npm run build` with `"strict": true` enabled and confirm zero TypeScript errors.
