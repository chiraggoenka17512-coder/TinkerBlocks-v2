import type {
  CasingCollision,
  DrcIssue,
  ErcIssue,
  PcbFootprint,
  PcbRatsnestEdge,
  PcbState,
  PcbTrace,
  PcbVia,
  ProjectComponent,
  ProjectNet,
} from '../state/projectStateStore';
import type { StudentWire } from '../components/workbench3d/studentCircuitTypes';

type WorkerRequest =
  | { id: number; type: 'autoRoute'; payload: { boardWidthMm: number; boardHeightMm: number; clearanceMm: number; trackWidthMm: number; footprints: PcbFootprint[]; ratsnest: PcbRatsnestEdge[] } }
  | { id: number; type: 'runDrc'; payload: { boardWidthMm: number; boardHeightMm: number; clearanceMm: number; footprints: PcbFootprint[]; traces: PcbTrace[]; ratsnest: PcbRatsnestEdge[] } }
  | { id: number; type: 'runErc'; payload: { components: ProjectComponent[]; nets: ProjectNet[]; wires: StudentWire[] } }
  | { id: number; type: 'checkCadCollision'; payload: { boardWidthMm: number; boardHeightMm: number; baseHeightMm: number; lidHeightMm: number; standoffHeightMm: number; wallThicknessMm: number; footprints: PcbFootprint[] } }
  | { id: number; type: 'generateGerbers'; payload: { projectTitle: string; pcb: PcbState; components: ProjectComponent[] } }
  | { id: number; type: 'generateEasyEda'; payload: { projectTitle: string; pcb: PcbState } };

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: unknown;
  durationMs?: number;
  error?: string;
}

class TinkerWasmClient {
  private worker: Worker | null = null;
  private reqId = 1;
  private pending = new Map<number, { resolve: (v: WorkerResponse) => void }>();

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./tinkerWasm.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
          const entry = this.pending.get(ev.data.id);
          if (entry) {
            this.pending.delete(ev.data.id);
            entry.resolve(ev.data);
          }
        };
        this.worker.onerror = () => {
          this.pending.forEach((entry, id) => entry.resolve({ id, ok: false, error: 'Worker error' }));
          this.pending.clear();
        };
      } catch {
        return null;
      }
    }
    return this.worker;
  }

  private call<T>(req: { type: WorkerRequest['type']; payload: unknown }): Promise<{ result: T; durationMs: number } | null> {
    const worker = this.ensureWorker();
    if (!worker) return Promise.resolve(null);
    const id = this.reqId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          resolve(null);
        }
      }, 4000);

      this.pending.set(id, {
        resolve: (resp) => {
          clearTimeout(timer);
          if (!resp.ok || resp.result === undefined) resolve(null);
          else resolve({ result: resp.result as T, durationMs: resp.durationMs ?? 0 });
        },
      });
      worker.postMessage({ id, ...req });
    });
  }

  async autoRoute(payload: Extract<WorkerRequest, { type: 'autoRoute' }>['payload']): Promise<{ traces: PcbTrace[]; vias: PcbVia[]; durationMs: number } | null> {
    const resp = await this.call<{ traces: PcbTrace[]; vias: PcbVia[] }>({ type: 'autoRoute', payload });
    return resp ? { ...resp.result, durationMs: resp.durationMs } : null;
  }

  async runDrc(payload: Extract<WorkerRequest, { type: 'runDrc' }>['payload']): Promise<{ issues: DrcIssue[]; durationMs: number } | null> {
    const resp = await this.call<{ issues: DrcIssue[] }>({ type: 'runDrc', payload });
    return resp ? { issues: resp.result.issues, durationMs: resp.durationMs } : null;
  }

  async runErc(payload: Extract<WorkerRequest, { type: 'runErc' }>['payload']): Promise<{ issues: ErcIssue[]; durationMs: number } | null> {
    const resp = await this.call<{ issues: ErcIssue[] }>({ type: 'runErc', payload });
    return resp ? { issues: resp.result.issues, durationMs: resp.durationMs } : null;
  }

  async checkCadCollision(payload: Extract<WorkerRequest, { type: 'checkCadCollision' }>['payload']): Promise<{ collisions: CasingCollision[]; durationMs: number } | null> {
    const resp = await this.call<{ collisions: CasingCollision[] }>({ type: 'checkCadCollision', payload });
    return resp ? { collisions: resp.result.collisions, durationMs: resp.durationMs } : null;
  }

  async generateGerbers(payload: Extract<WorkerRequest, { type: 'generateGerbers' }>['payload']): Promise<Record<string, string> | null> {
    const resp = await this.call<Record<string, string>>({ type: 'generateGerbers', payload });
    return resp ? resp.result : null;
  }

  async generateEasyEda(payload: Extract<WorkerRequest, { type: 'generateEasyEda' }>['payload']): Promise<string | null> {
    const resp = await this.call<string>({ type: 'generateEasyEda', payload });
    return resp ? resp.result : null;
  }
}

let singleton: TinkerWasmClient | null = null;
export function getWasmEngine(): TinkerWasmClient {
  if (!singleton) singleton = new TinkerWasmClient();
  return singleton;
}
