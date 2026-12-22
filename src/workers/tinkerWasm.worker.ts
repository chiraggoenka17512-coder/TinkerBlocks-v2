/// <reference lib="webworker" />

interface WasmExports {
  default: () => Promise<unknown>;
  auto_route_pcb_json: (input: string) => string;
  run_drc_json: (input: string) => string;
  run_erc_json: (input: string) => string;
  check_cad_collision_json: (input: string) => string;
  generate_gerber_bundle_json: (input: string) => string;
  generate_easyeda_json: (input: string) => string;
}

let wasmModPromise: Promise<WasmExports | null> | null = null;

async function loadWasm(): Promise<WasmExports | null> {
  if (!wasmModPromise) {
    wasmModPromise = (async () => {
      try {
        const mod = (await import('../wasm/pkg/rust_core.js')) as unknown as WasmExports;
        await mod.default();
        return mod;
      } catch {
        return null;
      }
    })();
  }
  return wasmModPromise;
}

self.onmessage = async (event: MessageEvent<{ id: number; type: string; payload: unknown }>) => {
  const { id, type, payload } = event.data;
  const wasm = await loadWasm();
  if (!wasm) {
    self.postMessage({ id, ok: false, error: 'WASM module not loaded' });
    return;
  }

  const t0 = performance.now();
  try {
    const input = JSON.stringify(payload);
    let rawOut = '';
    switch (type) {
      case 'autoRoute':
        rawOut = wasm.auto_route_pcb_json(input);
        break;
      case 'runDrc':
        rawOut = wasm.run_drc_json(input);
        break;
      case 'runErc':
        rawOut = wasm.run_erc_json(input);
        break;
      case 'checkCadCollision':
        rawOut = wasm.check_cad_collision_json(input);
        break;
      case 'generateGerbers':
        rawOut = wasm.generate_gerber_bundle_json(input);
        break;
      case 'generateEasyEda':
        rawOut = wasm.generate_easyeda_json(input);
        break;
      default:
        self.postMessage({ id, ok: false, error: `Unknown op: ${type}` });
        return;
    }

    const durationMs = Number((performance.now() - t0).toFixed(2));
    const parsed = type === 'generateEasyEda' ? rawOut : JSON.parse(rawOut);
    self.postMessage({ id, ok: true, result: parsed, durationMs });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err) });
  }
};
