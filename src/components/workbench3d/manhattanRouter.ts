import * as THREE from 'three';
import {
  BB_LEFT_X,
  BB_POS,
  BB_TOP_Y,
  getBbRightX,
  getSocketCoord,
  UNO_POS,
  UNO_SOCKET_TOP_Y,
  type SocketCoord,
} from './socketRegistry';

export interface WireNetSpec {
  id: string;
  fromSocketId: string;
  toSocketId: string;
  color: string;
  label: string;
  lane: number;
  pinKey?: string;
  waypoints?: THREE.Vector3[];
}

export interface ComponentObstacle {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  preferDetourXZ?: boolean;
}

interface RiserCoord {
  x: number;
  z: number;
  minY: number;
  maxY: number;
}

export const WIRE_RADIUS = 0.056; // Authentic 22 AWG insulated jumper wire radius
export const DUPONT_BOOT_HEIGHT = 0.44; // Top of vertical male DuPont boot strain-relief collar
export const FEMALE_SLEEVE_HEIGHT = 0.54; // Top of female DuPont socket sleeve over male GPIO pin
const MIN_RISER_SEP = 2.4 * WIRE_RADIUS;
const GRID_STEP_XZ = 0.21;
const LAYER_Y = [1.54, 1.74, 1.94, 2.14, 2.34, 2.54, 2.74, 2.94] as const;

/**
 * Returns the exact world Y where the insulated wire exits the top of the DuPont boot:
 * - Female sockets (breadboard, Uno): male DuPont boot rises above socket top by DUPONT_BOOT_HEIGHT.
 * - Male pin headers (Raspberry Pi GPIO): female DuPont housing sleeves down over the gold pin shaft
 *   sitting flush on the header shroud, exiting neatly right above the pin tip.
 */
export function getSocketWireExitY(coord: SocketCoord): number {
  if (coord.type === 'male') {
    const pinH = coord.malePinHeight ?? 0.44;
    return coord.pos.y - pinH + FEMALE_SLEEVE_HEIGHT;
  }
  return coord.pos.y + DUPONT_BOOT_HEIGHT;
}
const GRID_NY = LAYER_Y.length;
const GRID_ORIGIN_X = -8.35;
const GRID_ORIGIN_Z = -4.95;
const GRID_MAX_Z = 3.85;
const _dedupeEps = 0.004;

// Direction indices for 6-connected 3D grid A*
// 0: +X, 1: -X, 2: +Z, 3: -Z, 4: +Y, 5: -Y
const DIR_DX = [1, -1, 0, 0, 0, 0] as const;
const DIR_DY = [0, 0, 0, 0, 1, -1] as const;
const DIR_DZ = [0, 0, 1, -1, 0, 0] as const;

const BLOCKED_OBSTACLE = 1;
const RESERVED_WIRE = 2;

class MinHeap {
  private indices: number[] = [];
  private priorities: number[] = [];

  get size(): number {
    return this.indices.length;
  }

  clear(): void {
    this.indices.length = 0;
    this.priorities.length = 0;
  }

  push(idx: number, priority: number): void {
    const pos = this.indices.length;
    this.indices.push(idx);
    this.priorities.push(priority);
    this.bubbleUp(pos);
  }

  pop(): number {
    const top = this.indices[0];
    const lastIdx = this.indices.pop()!;
    const lastPri = this.priorities.pop()!;
    if (this.indices.length > 0) {
      this.indices[0] = lastIdx;
      this.priorities[0] = lastPri;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(pos: number): void {
    const idx = this.indices[pos];
    const pri = this.priorities[pos];
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      if (this.priorities[parent] <= pri) break;
      this.indices[pos] = this.indices[parent];
      this.priorities[pos] = this.priorities[parent];
      pos = parent;
    }
    this.indices[pos] = idx;
    this.priorities[pos] = pri;
  }

  private sinkDown(pos: number): void {
    const len = this.indices.length;
    const idx = this.indices[pos];
    const pri = this.priorities[pos];
    while (true) {
      const left = (pos << 1) + 1;
      const right = left + 1;
      let smallest = pos;
      let smallestPri = pri;

      if (left < len && this.priorities[left] < smallestPri) {
        smallest = left;
        smallestPri = this.priorities[left];
      }
      if (right < len && this.priorities[right] < smallestPri) {
        smallest = right;
        smallestPri = this.priorities[right];
      }
      if (smallest === pos) break;
      this.indices[pos] = this.indices[smallest];
      this.priorities[pos] = this.priorities[smallest];
      pos = smallest;
    }
    this.indices[pos] = idx;
    this.priorities[pos] = pri;
  }
}

interface RoutingGrid {
  nx: number;
  ny: number;
  nz: number;
  gridState: Uint8Array;
  reservedRiserCols: Uint8Array;
  reservedRiserCoords: RiserCoord[];
  gScore: Float32Array;
  cameFrom: Int32Array;
  cameDir: Int8Array;
  closed: Uint8Array;
  heap: MinHeap;
}

function createRoutingGrid(obstacles: ComponentObstacle[], maxWorldX: number): RoutingGrid {
  const nx = Math.ceil((maxWorldX - GRID_ORIGIN_X) / GRID_STEP_XZ) + 1;
  const ny = GRID_NY;
  const nz = Math.ceil((GRID_MAX_Z - GRID_ORIGIN_Z) / GRID_STEP_XZ) + 1;
  const total = nx * ny * nz;

  const gridState = new Uint8Array(total);
  const reservedRiserCols = new Uint8Array(nx * nz);

  const clampGx = (gx: number) => Math.max(0, Math.min(nx - 1, gx));
  const clampGz = (gz: number) => Math.max(0, Math.min(nz - 1, gz));
  const toGx = (x: number) => clampGx(Math.round((x - GRID_ORIGIN_X) / GRID_STEP_XZ));
  const toGz = (z: number) => clampGz(Math.round((z - GRID_ORIGIN_Z) / GRID_STEP_XZ));
  const idx3 = (gx: number, gy: number, gz: number) => (gy * nz + gz) * nx + gx;

  // 1. Pre-mark ComponentObstacle 3D bounding volumes
  for (const ob of obstacles) {
    const pad = WIRE_RADIUS + 0.03;
    const minGx = toGx(ob.minX - pad);
    const maxGx = toGx(ob.maxX + pad);
    const minGz = toGz(ob.minZ - pad);
    const maxGz = toGz(ob.maxZ + pad);

    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        for (let gy = 0; gy < ny; gy++) {
          if (ob.preferDetourXZ || LAYER_Y[gy] <= ob.topY + WIRE_RADIUS + 0.04) {
            gridState[idx3(gx, gy, gz)] = BLOCKED_OBSTACLE;
          }
        }
      }
    }
  }

  // 2. Keep Uno inner silkscreen / ATmega IC / USB port clear on low layers (gy <= 3)
  const unoMinGx = toGx(UNO_POS.x - 3.25);
  const unoMaxGx = toGx(UNO_POS.x + 2.95);
  const unoMinGz = toGz(-1.95);
  const unoMaxGz = toGz(1.95);
  for (let gx = unoMinGx; gx <= unoMaxGx; gx++) {
    for (let gz = unoMinGz; gz <= unoMaxGz; gz++) {
      for (let gy = 0; gy <= 3; gy++) {
        gridState[idx3(gx, gy, gz)] = BLOCKED_OBSTACLE;
      }
    }
  }

  return {
    nx,
    ny,
    nz,
    gridState,
    reservedRiserCols,
    reservedRiserCoords: [],
    gScore: new Float32Array(total),
    cameFrom: new Int32Array(total),
    cameDir: new Int8Array(total),
    closed: new Uint8Array(total),
    heap: new MinHeap(),
  };
}

function worldToGx(x: number, nx: number): number {
  return Math.max(0, Math.min(nx - 1, Math.round((x - GRID_ORIGIN_X) / GRID_STEP_XZ)));
}

function worldToGz(z: number, nz: number): number {
  return Math.max(0, Math.min(nz - 1, Math.round((z - GRID_ORIGIN_Z) / GRID_STEP_XZ)));
}

function gxToWorld(gx: number): number {
  return GRID_ORIGIN_X + gx * GRID_STEP_XZ;
}

function gzToWorld(gz: number): number {
  return GRID_ORIGIN_Z + gz * GRID_STEP_XZ;
}

function hasRiserConflict(
  x: number,
  z: number,
  minY: number,
  maxY: number,
  risers: RiserCoord[],
): boolean {
  for (const r of risers) {
    if (Math.abs(x - r.x) < MIN_RISER_SEP && Math.abs(z - r.z) < MIN_RISER_SEP) {
      if (maxY >= r.minY - 0.02 && minY <= r.maxY + 0.02) {
        return true;
      }
    }
  }
  return false;
}

interface RiserAnchor {
  gx: number;
  gy: number;
  gz: number;
  riserX: number;
  riserZ: number;
  stubY: number;
  usedExactSocket: boolean;
}

/**
 * Picks an unoccupied 3D grid entry cell & vertical riser column for a socket.
 * Biases side-by-side offset selection toward the target socket's quadrant so wire stubs
 * never jog awkwardly backward away from their destination.
 */
function allocateRiserAnchor(
  coord: SocketCoord,
  grid: RoutingGrid,
  towardCoord?: SocketCoord,
  allowOccupiedWire = false,
): RiserAnchor {
  const { nx, ny, nz, gridState, reservedRiserCols, reservedRiserCoords } = grid;
  const idx3 = (gx: number, gy: number, gz: number) => (gy * nz + gz) * nx + gx;
  const idxXZ = (gx: number, gz: number) => gz * nx + gx;

  const gx0 = worldToGx(coord.pos.x, nx);
  const gz0 = worldToGz(coord.pos.z, nz);
  const stubY = getSocketWireExitY(coord);

  // Minimum layer whose elevation clears the DuPont boot top with a clean short vertical rise
  let minGy = 0;
  while (minGy < ny - 1 && LAYER_Y[minGy] < stubY + 0.08) {
    minGy++;
  }

  // Target direction bias so adjacent offsets step toward the destination quadrant
  const targetDirX = towardCoord ? Math.sign(towardCoord.pos.x - coord.pos.x) : 0;
  const targetDirZ = towardCoord ? Math.sign(towardCoord.pos.z - coord.pos.z) : 0;

  const offsets: Array<{ dx: number; dz: number; score: number }> = [];
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const d2 = dx * dx + dz * dz;
      const towardBonus =
        (targetDirX !== 0 && Math.sign(dx) === targetDirX ? -0.35 : 0) +
        (targetDirZ !== 0 && Math.sign(dz) === targetDirZ ? -0.35 : 0);
      offsets.push({ dx, dz, score: d2 + towardBonus });
    }
  }
  offsets.sort((a, b) => a.score - b.score || Math.abs(a.dx) - Math.abs(b.dx));

  // Prefer lowest available layer first, then exact socket or target-biased adjacent cell
  for (let pass = 0; pass < 2; pass++) {
    const checkRiserCols = pass === 0;
    for (let gy = minGy; gy < ny; gy++) {
      const layerY = LAYER_Y[gy];
      for (const { dx, dz } of offsets) {
        const gx = gx0 + dx;
        const gz = gz0 + dz;
        if (gx < 0 || gx >= nx || gz < 0 || gz >= nz) continue;

        const state = gridState[idx3(gx, gy, gz)];
        if (state === BLOCKED_OBSTACLE) continue;
        if (!allowOccupiedWire && state === RESERVED_WIRE) continue;

        if (checkRiserCols && reservedRiserCols[idxXZ(gx, gz)] !== 0) continue;

        if (dx === 0 && dz === 0) {
          if (
            !checkRiserCols ||
            !hasRiserConflict(coord.pos.x, coord.pos.z, stubY, layerY, reservedRiserCoords)
          ) {
            return {
              gx,
              gy,
              gz,
              riserX: coord.pos.x,
              riserZ: coord.pos.z,
              stubY,
              usedExactSocket: true,
            };
          }
        }

        const rx = gxToWorld(gx);
        const rz = gzToWorld(gz);
        if (!checkRiserCols || !hasRiserConflict(rx, rz, stubY, layerY, reservedRiserCoords)) {
          return {
            gx,
            gy,
            gz,
            riserX: rx,
            riserZ: rz,
            stubY,
            usedExactSocket: false,
          };
        }
      }
    }
  }

  return {
    gx: gx0,
    gy: minGy,
    gz: gz0,
    riserX: coord.pos.x,
    riserZ: coord.pos.z,
    stubY,
    usedExactSocket: true,
  };
}

function getCellTraversalWeight(gx: number, gy: number, gz: number, bbRightX: number): number {
  const wx = gxToWorld(gx);
  const wz = gzToWorld(gz);

  let weight = 1.0 + gy * 0.12;

  // Prefer center IC DIP trench along the breadboard
  if (wx >= BB_LEFT_X - 0.15 && wx <= bbRightX + 0.15 && Math.abs(wz) <= 0.16) {
    weight *= 0.52;
  }
  // Prefer Uno-to-Breadboard inter-board channel
  else if (wx >= -1.28 && wx <= -0.28 && Math.abs(wz) <= 2.65) {
    weight *= 0.62;
  }
  // Prefer inner power-rail gap channels between rows a/j and power rails
  else if (
    wx >= BB_LEFT_X - 0.1 &&
    wx <= bbRightX + 0.1 &&
    Math.abs(Math.abs(wz) - 1.70) <= 0.18
  ) {
    weight *= 0.72;
  }
  // Penalize drifting outside the board silhouette unless needed for offboard/HC-SR04 detour
  else if (Math.abs(wz) > 2.66) {
    weight *= 1.55;
  }

  return weight;
}

/**
 * Fast-path L-shape router: tests the two cleanest 1-bend paths (X-first then Z, and Z-first then X)
 * on the lowest obstacle-free & crossing-free routing layer before invoking full 3D A*.
 */
function tryLShapeFastPath(
  grid: RoutingGrid,
  start: RiserAnchor,
  goal: RiserAnchor,
): { cellPath: number[]; layerGy: number } | null {
  const { nx, ny, nz, gridState } = grid;
  const idx3 = (gx: number, gy: number, gz: number) => (gy * nz + gz) * nx + gx;

  const minGy = Math.max(start.gy, goal.gy);

  const traceCandidate = (gy: number, xFirst: boolean): number[] | null => {
    const cells: number[] = [];
    const pushStep = (gx: number, gz: number): boolean => {
      const cIdx = idx3(gx, gy, gz);
      const state = gridState[cIdx];
      if (state === BLOCKED_OBSTACLE) return false;
      // Fast-path demands zero wire collisions on this layer so parallel runs never overlap
      if (state === RESERVED_WIRE && !(gx === goal.gx && gz === goal.gz)) return false;
      cells.push(cIdx);
      return true;
    };

    let cx = start.gx;
    let cz = start.gz;
    if (!pushStep(cx, cz)) return null;

    const walkX = (): boolean => {
      const step = Math.sign(goal.gx - cx);
      while (cx !== goal.gx) {
        cx += step;
        if (!pushStep(cx, cz)) return false;
      }
      return true;
    };

    const walkZ = (): boolean => {
      const step = Math.sign(goal.gz - cz);
      while (cz !== goal.gz) {
        cz += step;
        if (!pushStep(cx, cz)) return false;
      }
      return true;
    };

    if (xFirst) {
      if (!walkX() || !walkZ()) return null;
    } else {
      if (!walkZ() || !walkX()) return null;
    }
    return cells;
  };

  for (let gy = minGy; gy < ny; gy++) {
    const pathXZ = traceCandidate(gy, true);
    if (pathXZ) return { cellPath: pathXZ, layerGy: gy };
    const pathZX = traceCandidate(gy, false);
    if (pathZX) return { cellPath: pathZX, layerGy: gy };
  }

  return null;
}

function findPath3D(
  grid: RoutingGrid,
  start: RiserAnchor,
  goal: RiserAnchor,
  bbRightX: number,
): number[] | null {
  const { nx, ny, nz, gridState, reservedRiserCols, gScore, cameFrom, cameDir, closed, heap } =
    grid;
  const idx3 = (gx: number, gy: number, gz: number) => (gy * nz + gz) * nx + gx;
  const idxXZ = (gx: number, gz: number) => gz * nx + gx;

  const startIdx = idx3(start.gx, start.gy, start.gz);
  const goalIdx = idx3(goal.gx, goal.gy, goal.gz);

  if (startIdx === goalIdx) {
    return [startIdx];
  }

  gScore.fill(Infinity);
  cameFrom.fill(-1);
  cameDir.fill(-1);
  closed.fill(0);
  heap.clear();

  const hCost = (gx: number, gy: number, gz: number) =>
    (Math.abs(gx - goal.gx) + Math.abs(gz - goal.gz)) * 0.55 + Math.abs(gy - goal.gy) * 1.25;

  gScore[startIdx] = 0;
  heap.push(startIdx, hCost(start.gx, start.gy, start.gz));

  const sliceXZ = nx * nz;

  while (heap.size > 0) {
    const currIdx = heap.pop();
    if (closed[currIdx]) continue;
    closed[currIdx] = 1;

    if (currIdx === goalIdx) {
      const path: number[] = [];
      let p = currIdx;
      while (p !== -1) {
        path.push(p);
        p = cameFrom[p];
      }
      path.reverse();
      return path;
    }

    const gy = Math.floor(currIdx / sliceXZ);
    const rem = currIdx - gy * sliceXZ;
    const gz = Math.floor(rem / nx);
    const gx = rem - gz * nx;
    const currG = gScore[currIdx];
    const prevDir = cameDir[currIdx];

    for (let dir = 0; dir < 6; dir++) {
      const ngx = gx + DIR_DX[dir];
      const ngy = gy + DIR_DY[dir];
      const ngz = gz + DIR_DZ[dir];
      if (ngx < 0 || ngx >= nx || ngy < 0 || ngy >= ny || ngz < 0 || ngz >= nz) continue;

      const nIdx = idx3(ngx, ngy, ngz);
      if (closed[nIdx]) continue;

      const cellState = gridState[nIdx];
      // Hard wall only for physical component obstacles; existing wires are a soft +12 crossing penalty!
      if (cellState === BLOCKED_OBSTACLE) continue;

      // Prevent vertical jumps in columns already claimed by or within MIN_RISER_SEP of another vertical riser
      if (DIR_DY[dir] !== 0) {
        if (
          reservedRiserCols[idxXZ(ngx, ngz)] !== 0 &&
          nIdx !== goalIdx &&
          !(ngx === start.gx && ngz === start.gz)
        ) {
          continue;
        }
        const yMin = Math.min(LAYER_Y[gy], LAYER_Y[ngy]);
        const yMax = Math.max(LAYER_Y[gy], LAYER_Y[ngy]);
        if (hasRiserConflict(gxToWorld(ngx), gzToWorld(ngz), yMin, yMax, grid.reservedRiserCoords)) {
          continue;
        }
      }

      let stepCost =
        DIR_DY[dir] !== 0 ? 1.8 : getCellTraversalWeight(ngx, ngy, ngz, bbRightX);

      // Strongly penalize wire crossings (+220) so perpendicular wires hop to an open LAYER_Y instead of intersecting
      if (cellState === RESERVED_WIRE && nIdx !== goalIdx) {
        stepCost += 220.0;
      }

      // Heavy turn penalty (+4) so straight runs & single L-bends strictly beat zig-zag staircases
      if (prevDir !== -1 && prevDir !== dir) {
        stepCost += 4.0;
      }

      const nextG = currG + stepCost;
      if (nextG < gScore[nIdx]) {
        gScore[nIdx] = nextG;
        cameFrom[nIdx] = currIdx;
        cameDir[nIdx] = dir;
        heap.push(nIdx, nextG + hCost(ngx, ngy, ngz));
      }
    }
  }

  return null;
}

function appendOrthoPoint(pts: THREE.Vector3[], next: THREE.Vector3) {
  const prev = pts[pts.length - 1];
  if (!prev || prev.distanceToSquared(next) > _dedupeEps * _dedupeEps) {
    pts.push(next);
  }
}

function appendOrthoSegment(pts: THREE.Vector3[], target: THREE.Vector3) {
  const prev = pts[pts.length - 1];
  if (!prev) {
    pts.push(target.clone());
    return;
  }
  const dx = Math.abs(prev.x - target.x);
  const dy = Math.abs(prev.y - target.y);
  const dz = Math.abs(prev.z - target.z);

  if (dx <= _dedupeEps && dy <= _dedupeEps && dz <= _dedupeEps) return;

  // Enforce axis-by-axis orthogonality: Y first if climbing/dropping, then X, then Z
  let cx = prev.x;
  let cy = prev.y;
  let cz = prev.z;
  if (dy > _dedupeEps) {
    cy = target.y;
    appendOrthoPoint(pts, new THREE.Vector3(cx, cy, cz));
  }
  if (dx > _dedupeEps) {
    cx = target.x;
    appendOrthoPoint(pts, new THREE.Vector3(cx, cy, cz));
  }
  if (dz > _dedupeEps) {
    cz = target.z;
    appendOrthoPoint(pts, new THREE.Vector3(cx, cy, cz));
  }
}

function mergeCollinearWaypoints(pts: THREE.Vector3[]): THREE.Vector3[] {
  if (pts.length <= 2) return pts;
  const out: THREE.Vector3[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const v1 = new THREE.Vector3().subVectors(b, a);
    const v2 = new THREE.Vector3().subVectors(c, b);
    const l1 = v1.length();
    const l2 = v2.length();
    if (l1 < _dedupeEps) continue;
    if (l2 < _dedupeEps) continue;
    v1.divideScalar(l1);
    v2.divideScalar(l2);
    if (v1.dot(v2) > 0.996) continue;
    out.push(b);
  }
  const last = pts[pts.length - 1];
  if (out[out.length - 1].distanceToSquared(last) > _dedupeEps * _dedupeEps) {
    out.push(last);
  }
  return out;
}

function commitGridPath(
  cellPath: number[],
  startAnchor: RiserAnchor,
  endAnchor: RiserAnchor,
  startCoord: SocketCoord,
  endCoord: SocketCoord,
  grid: RoutingGrid,
): THREE.Vector3[] {
  const { nx, nz, gridState, reservedRiserCols, reservedRiserCoords } = grid;
  const idxXZ = (gx: number, gz: number) => gz * nx + gx;
  const sliceXZ = nx * nz;

  const decodeCell = (cellIdx: number) => {
    const gy = Math.floor(cellIdx / sliceXZ);
    const rem = cellIdx - gy * sliceXZ;
    const gz = Math.floor(rem / nx);
    const gx = rem - gz * nx;
    return { gx, gy, gz };
  };

  // Reserve all traversed 3D grid cells and vertical riser columns
  reservedRiserCols[idxXZ(startAnchor.gx, startAnchor.gz)] = 1;
  reservedRiserCols[idxXZ(endAnchor.gx, endAnchor.gz)] = 1;
  reservedRiserCoords.push({
    x: startAnchor.riserX,
    z: startAnchor.riserZ,
    minY: Math.min(startAnchor.stubY, LAYER_Y[startAnchor.gy]),
    maxY: Math.max(startAnchor.stubY, LAYER_Y[startAnchor.gy]),
  });
  reservedRiserCoords.push({
    x: endAnchor.riserX,
    z: endAnchor.riserZ,
    minY: Math.min(endAnchor.stubY, LAYER_Y[endAnchor.gy]),
    maxY: Math.max(endAnchor.stubY, LAYER_Y[endAnchor.gy]),
  });

  let prevDecoded: { gx: number; gy: number; gz: number } | null = null;
  for (const cellIdx of cellPath) {
    gridState[cellIdx] = RESERVED_WIRE;
    const cur = decodeCell(cellIdx);
    if (prevDecoded && prevDecoded.gy !== cur.gy) {
      reservedRiserCols[idxXZ(cur.gx, cur.gz)] = 1;
      reservedRiserCoords.push({
        x: gxToWorld(cur.gx),
        z: gzToWorld(cur.gz),
        minY: Math.min(LAYER_Y[prevDecoded.gy], LAYER_Y[cur.gy]),
        maxY: Math.max(LAYER_Y[prevDecoded.gy], LAYER_Y[cur.gy]),
      });
    }
    prevDecoded = cur;
  }

  // Build world-space strictly orthogonal polyline with guaranteed straight vertical rise out of DuPont boots
  const pts: THREE.Vector3[] = [];
  const startLayerY = LAYER_Y[startAnchor.gy];
  const endLayerY = LAYER_Y[endAnchor.gy];

  pts.push(new THREE.Vector3(startCoord.pos.x, startAnchor.stubY, startCoord.pos.z));
  appendOrthoPoint(pts, new THREE.Vector3(startCoord.pos.x, startLayerY, startCoord.pos.z));

  if (!startAnchor.usedExactSocket) {
    appendOrthoSegment(
      pts,
      new THREE.Vector3(startAnchor.riserX, startLayerY, startAnchor.riserZ),
    );
  }

  for (const cellIdx of cellPath) {
    const { gx, gy, gz } = decodeCell(cellIdx);
    appendOrthoSegment(pts, new THREE.Vector3(gxToWorld(gx), LAYER_Y[gy], gzToWorld(gz)));
  }

  appendOrthoSegment(
    pts,
    new THREE.Vector3(endAnchor.riserX, endLayerY, endAnchor.riserZ),
  );
  if (!endAnchor.usedExactSocket) {
    appendOrthoSegment(pts, new THREE.Vector3(endCoord.pos.x, endLayerY, endCoord.pos.z));
  }
  appendOrthoPoint(pts, new THREE.Vector3(endCoord.pos.x, endAnchor.stubY, endCoord.pos.z));

  return mergeCollinearWaypoints(pts);
}

/**
 * 3D Grid Lane-Reservation A* Wire Router.
 * Routes each wire sequentially across a discrete (gx, gy, gz) voxel grid:
 * - Pre-marks component bounding boxes (including HC-SR04 body & Uno PCB keep-out)
 * - Reserves traversed cells so parallel wires maintain > 2 * WIRE_RADIUS clearance
 * - Stacks vertical risers in a side-by-side (X, Z) pattern so wires never Z-fight
 */
export function routeCircuitWiresWithAvoidance(
  specs: WireNetSpec[],
  obstacles: ComponentObstacle[],
): WireNetSpec[] {
  const bbRightX = getBbRightX();
  let maxCoordX = bbRightX + 3.4;
  for (const spec of specs) {
    const s = getSocketCoord(spec.fromSocketId);
    const e = getSocketCoord(spec.toSocketId);
    if (s.pos.x + 1.5 > maxCoordX) maxCoordX = s.pos.x + 1.5;
    if (e.pos.x + 1.5 > maxCoordX) maxCoordX = e.pos.x + 1.5;
  }

  const grid = createRoutingGrid(obstacles, maxCoordX);

  return specs.map((spec, wireIdx) => {
    const startRaw = getSocketCoord(spec.fromSocketId);
    const endRaw = getSocketCoord(spec.toSocketId);
    const startIsUno = startRaw.zone === 'uno_top' || startRaw.zone === 'uno_bot';
    const endIsUno = endRaw.zone === 'uno_top' || endRaw.zone === 'uno_bot';

    // Normalize Uno -> Target direction during routing, reversing afterward if needed
    const flip = endIsUno && !startIsUno;
    const start = flip ? endRaw : startRaw;
    const end = flip ? startRaw : endRaw;

    // Allocate riser anchors biased toward each other's quadrant so stubs never jog backward
    let startAnchor = allocateRiserAnchor(start, grid, end, false);
    let endAnchor = allocateRiserAnchor(end, grid, start, false);

    // 1. Try L-shape fast-path first (X->Z or Z->X with zero obstacles & zero crossings)
    const fastL = tryLShapeFastPath(grid, startAnchor, endAnchor);
    let cellPath: number[] | null = null;
    if (fastL) {
      startAnchor = { ...startAnchor, gy: fastL.layerGy };
      endAnchor = { ...endAnchor, gy: fastL.layerGy };
      cellPath = fastL.cellPath;
    } else {
      // 2. Full 3D A* with heavy +4 turn penalty and soft +12 wire crossing cost
      cellPath = findPath3D(grid, startAnchor, endAnchor, bbRightX);
      if (!cellPath) {
        startAnchor = allocateRiserAnchor(start, grid, end, true);
        endAnchor = allocateRiserAnchor(end, grid, start, true);
        cellPath = findPath3D(grid, startAnchor, endAnchor, bbRightX);
      }
    }

    let pts: THREE.Vector3[];
    if (cellPath) {
      pts = commitGridPath(cellPath, startAnchor, endAnchor, start, end, grid);
    } else {
      const safeY = LAYER_Y[wireIdx % LAYER_Y.length] + Math.floor(wireIdx / LAYER_Y.length) * 0.2;
      const startStubY = getSocketWireExitY(start);
      const endStubY = getSocketWireExitY(end);
      pts = mergeCollinearWaypoints([
        new THREE.Vector3(start.pos.x, startStubY, start.pos.z),
        new THREE.Vector3(start.pos.x, safeY, start.pos.z),
        new THREE.Vector3(end.pos.x, safeY, start.pos.z),
        new THREE.Vector3(end.pos.x, safeY, end.pos.z),
        new THREE.Vector3(end.pos.x, endStubY, end.pos.z),
      ]);
    }

    const finalPts = mergeCollinearWaypoints(flip ? [...pts].reverse() : pts);
    return {
      ...spec,
      waypoints: finalPts,
    };
  });
}

/**
 * Returns pre-routed collision-free waypoints when present, or routes a single L-shaped wire cleanly.
 */
export function routeManhattanWaypoints(spec: WireNetSpec): THREE.Vector3[] {
  if (spec.waypoints && spec.waypoints.length >= 2) {
    return mergeCollinearWaypoints(spec.waypoints);
  }
  const start = getSocketCoord(spec.fromSocketId);
  const end = getSocketCoord(spec.toSocketId);
  const startStubY = getSocketWireExitY(start);
  const endStubY = getSocketWireExitY(end);
  const y = Math.max(startStubY, endStubY, BB_TOP_Y + 0.56, UNO_SOCKET_TOP_Y + 0.52) + 0.08;
  return mergeCollinearWaypoints([
    new THREE.Vector3(start.pos.x, startStubY, start.pos.z),
    new THREE.Vector3(start.pos.x, y, start.pos.z),
    new THREE.Vector3(end.pos.x, y, start.pos.z),
    new THREE.Vector3(end.pos.x, y, end.pos.z),
    new THREE.Vector3(end.pos.x, endStubY, end.pos.z),
  ]);
}

/**
 * Converts orthogonal waypoints into a crisp CurvePath with tight 90-degree corner fillets.
 */
export function buildFilletedManhattanCurve(
  waypoints: THREE.Vector3[],
  cornerRadius = 0.08,
): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  if (waypoints.length < 2) return path;

  if (waypoints.length === 2) {
    path.add(new THREE.LineCurve3(waypoints[0].clone(), waypoints[1].clone()));
    return path;
  }

  let cursor = waypoints[0].clone();

  for (let i = 1; i < waypoints.length - 1; i++) {
    const pCurr = waypoints[i];
    const pNext = waypoints[i + 1];

    const vIn = new THREE.Vector3().subVectors(pCurr, cursor);
    const vOut = new THREE.Vector3().subVectors(pNext, pCurr);
    const lenIn = vIn.length();
    const lenOut = vOut.length();

    if (lenIn < 0.002 || lenOut < 0.002) {
      continue;
    }

    const r = Math.min(cornerRadius, lenIn * 0.42, lenOut * 0.42);
    const dirIn = vIn.normalize();
    const dirOut = vOut.normalize();

    if (dirIn.dot(dirOut) > 0.995) {
      continue;
    }

    const cornerStart = pCurr.clone().addScaledVector(dirIn, -r);
    const cornerEnd = pCurr.clone().addScaledVector(dirOut, r);

    if (cursor.distanceTo(cornerStart) > 0.002) {
      path.add(new THREE.LineCurve3(cursor.clone(), cornerStart));
    }
    path.add(new THREE.QuadraticBezierCurve3(cornerStart, pCurr.clone(), cornerEnd));
    cursor = cornerEnd;
  }

  const last = waypoints[waypoints.length - 1].clone();
  if (cursor.distanceTo(last) > 0.002) {
    path.add(new THREE.LineCurve3(cursor, last));
  }

  return path;
}
