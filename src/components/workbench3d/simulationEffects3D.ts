import * as THREE from 'three';
import type { CircuitFault, WireFlowTelemetry, WireSignalKind } from './studentCircuitTypes';
import type { WireMeshHandle } from './wireMeshes3D';

interface SmokeParticle {
  active: boolean;
  age: number;
  maxAge: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  scale0: number;
}

interface SparkParticle {
  active: boolean;
  age: number;
  maxAge: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
}

const MAX_SMOKE = 96;
const MAX_SPARKS = 48;
const MAX_ELECTRON_BEADS = 512;

/**
 * Stylized, kid-friendly 3D "Magic Smoke" & Spark Burst System (Zero-GC InstancedMesh).
 * Spawns 2–3 quick orange sparks + rising cartoonish gray smoke puffs directly at any
 * faulted component's world position without crashing or blocking the simulation.
 */
export class MagicSmokeSystem3D {
  public readonly group = new THREE.Group();
  private smokeMesh: THREE.InstancedMesh;
  private sparkMesh: THREE.InstancedMesh;
  private smokeGeo: THREE.IcosahedronGeometry;
  private sparkGeo: THREE.OctahedronGeometry;
  private smokeMat: THREE.MeshStandardMaterial;
  private sparkMat: THREE.MeshStandardMaterial;

  private smokePool: SmokeParticle[] = [];
  private sparkPool: SparkParticle[] = [];
  private faultBurstTimers = new Map<string, number>();
  private seenFaultIds = new Set<string>();

  private dummy = new THREE.Object3D();

  constructor() {
    this.smokeGeo = new THREE.IcosahedronGeometry(0.18, 1);
    this.smokeMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.92,
      metalness: 0.0,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(this.smokeGeo, this.smokeMat, MAX_SMOKE);
    this.smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.renderOrder = 10;

    this.sparkGeo = new THREE.OctahedronGeometry(0.085, 0);
    this.sparkMat = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xff6b00,
      emissiveIntensity: 3.6,
      roughness: 0.2,
      toneMapped: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_SPARKS);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 11;

    this.group.add(this.smokeMesh, this.sparkMesh);

    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool.push({
        active: false,
        age: 0,
        maxAge: 1,
        px: 0,
        py: -100,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale0: 0.5,
      });
    }
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPool.push({
        active: false,
        age: 0,
        maxAge: 0.4,
        px: 0,
        py: -100,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }
  }

  private spawnSmokePuff(x: number, y: number, z: number): void {
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = this.smokePool[i];
      if (!p.active) {
        p.active = true;
        p.age = 0;
        p.maxAge = 1.25 + Math.random() * 0.65;
        p.px = x + (Math.random() - 0.5) * 0.16;
        p.py = y + Math.random() * 0.08;
        p.pz = z + (Math.random() - 0.5) * 0.16;
        p.vx = (Math.random() - 0.5) * 0.28;
        p.vy = 0.85 + Math.random() * 0.45;
        p.vz = (Math.random() - 0.5) * 0.28;
        p.scale0 = 0.48 + Math.random() * 0.35;
        return;
      }
    }
  }

  private spawnSparkBurst(x: number, y: number, z: number, count = 3): void {
    let spawned = 0;
    for (let i = 0; i < MAX_SPARKS && spawned < count; i++) {
      const s = this.sparkPool[i];
      if (!s.active) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.1 + Math.random() * 1.4;
        s.active = true;
        s.age = 0;
        s.maxAge = 0.24 + Math.random() * 0.16;
        s.px = x;
        s.py = y;
        s.pz = z;
        s.vx = Math.cos(angle) * speed;
        s.vy = 1.5 + Math.random() * 1.3;
        s.vz = Math.sin(angle) * speed;
        spawned++;
      }
    }
  }

  /**
   * Updates particle simulation every frame. Returns newly triggered fault IDs
   * so caller can trigger Web Audio pop/fizz once per fresh fault event.
   */
  public update(faults: CircuitFault[], delta: number): string[] {
    const dt = Math.min(0.05, Math.max(0.001, delta));
    const currentIds = new Set<string>();
    const newlyTriggered: string[] = [];

    for (const f of faults) {
      currentIds.add(f.id);
      const anchor = f.worldAnchor;
      if (!anchor) continue;

      if (!this.seenFaultIds.has(f.id)) {
        this.seenFaultIds.add(f.id);
        newlyTriggered.push(f.id);
        this.spawnSparkBurst(anchor.x, anchor.y, anchor.z, 3);
        this.spawnSmokePuff(anchor.x, anchor.y, anchor.z);
        this.spawnSmokePuff(anchor.x, anchor.y + 0.12, anchor.z);
        this.faultBurstTimers.set(f.id, 0);
      } else {
        const prev = (this.faultBurstTimers.get(f.id) ?? 0) + dt;
        if (prev >= 0.24) {
          this.faultBurstTimers.set(f.id, 0);
          this.spawnSmokePuff(anchor.x, anchor.y, anchor.z);
          if (Math.random() < 0.25) {
            this.spawnSparkBurst(anchor.x, anchor.y, anchor.z, 2);
          }
        } else {
          this.faultBurstTimers.set(f.id, prev);
        }
      }
    }

    // Clear resolved faults so re-triggering later plays the pop + spark burst again
    for (const oldId of Array.from(this.seenFaultIds)) {
      if (!currentIds.has(oldId)) {
        this.seenFaultIds.delete(oldId);
        this.faultBurstTimers.delete(oldId);
      }
    }

    // Advance smoke puffs
    let activeSmoke = 0;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = this.smokePool[i];
      if (!p.active) {
        this.dummy.position.set(0, -200, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.dummy.position.set(0, -200, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      activeSmoke++;
      const t = p.age / p.maxAge;
      p.px += p.vx * dt;
      p.py += p.vy * dt * (1 - t * 0.35);
      p.pz += p.vz * dt;

      const puffScale = p.scale0 * (0.55 + t * 1.45) * (t > 0.72 ? (1 - t) / 0.28 : 1);
      this.dummy.position.set(p.px, p.py, p.pz);
      this.dummy.rotation.set(p.age * 1.2, p.age * 0.9, 0);
      this.dummy.scale.setScalar(Math.max(0.001, puffScale));
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }

    // Advance sparks
    let activeSparks = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparkPool[i];
      if (!s.active) {
        this.dummy.position.set(0, -200, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        this.dummy.position.set(0, -200, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      activeSparks++;
      s.vy -= 7.2 * dt;
      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;

      const scale = Math.max(0.01, 1 - s.age / s.maxAge);
      this.dummy.position.set(s.px, s.py, s.pz);
      this.dummy.rotation.set(s.age * 14, s.age * 9, 0);
      this.dummy.scale.set(scale * 0.7, scale * 1.6, scale * 0.7);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.smokeMesh.visible = activeSmoke > 0;
    this.sparkMesh.visible = activeSparks > 0;
    if (activeSmoke > 0) this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (activeSparks > 0) this.sparkMesh.instanceMatrix.needsUpdate = true;

    return newlyTriggered;
  }

  public dispose(): void {
    this.smokeGeo.dispose();
    this.sparkGeo.dispose();
    this.smokeMat.dispose();
    this.sparkMat.dispose();
  }
}

const FLOW_COLOR_POWER = new THREE.Color(0xff3b30);   // Red = Power (+5V / +3.3V / +V)
const FLOW_COLOR_GROUND = new THREE.Color(0x38bdf8);  // Blue = Ground (0V)
const FLOW_COLOR_PWM = new THREE.Color(0xfacc15);     // Pulsing Yellow = PWM / Signal
const FLOW_COLOR_IDLE = new THREE.Color(0x64748b);    // Dim Gray = No current

/**
 * Live Electron Flow ("X-Ray Mode") GPU-Instanced Renderer (Zero-GC per frame).
 * Animates glowing spheres along every wire spline in the true direction of current flow,
 * color-coded by Power / Ground / PWM-Signal / Idle and scaled proportionally to solved MNA current.
 */
export class XRayFlowSystem3D {
  public readonly group = new THREE.Group();
  private beadGeo: THREE.SphereGeometry;
  private beadMat: THREE.MeshBasicMaterial;
  private beadMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();
  private tmpColor = new THREE.Color();
  private phase = 0;

  constructor() {
    this.beadGeo = new THREE.SphereGeometry(0.056, 10, 8);
    this.beadMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.beadMesh = new THREE.InstancedMesh(this.beadGeo, this.beadMat, MAX_ELECTRON_BEADS);
    this.beadMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.beadMesh.frustumCulled = false;
    this.beadMesh.renderOrder = 6;
    this.beadMesh.visible = false;

    // Pre-allocate instanceColor attribute
    const initColor = new THREE.Color(0xffffff);
    for (let i = 0; i < MAX_ELECTRON_BEADS; i++) {
      this.beadMesh.setColorAt(i, initColor);
    }
    this.group.add(this.beadMesh);
  }

  public update(params: {
    enabled: boolean;
    wires: WireMeshHandle[];
    wireFlows: Record<string, WireFlowTelemetry>;
    elapsedSec: number;
    delta: number;
  }): void {
    const { enabled, wires, wireFlows, elapsedSec, delta } = params;
    this.beadMesh.visible = enabled && wires.length > 0;
    if (!this.beadMesh.visible) return;

    this.phase += Math.min(0.05, delta);
    let idx = 0;

    for (let wIdx = 0; wIdx < wires.length && idx < MAX_ELECTRON_BEADS; wIdx++) {
      const handle = wires[wIdx];
      const flow = wireFlows[handle.spec.id];
      const signalKind: WireSignalKind = flow?.signalKind ?? 'idle';
      const dir = flow?.direction ?? 0;
      const currentAmps = flow?.currentAmps ?? 0;

      // Choose bead color & pulse
      if (signalKind === 'power') {
        this.tmpColor.copy(FLOW_COLOR_POWER);
      } else if (signalKind === 'ground') {
        this.tmpColor.copy(FLOW_COLOR_GROUND);
      } else if (signalKind === 'pwm' || signalKind === 'signal') {
        const pulse = 0.72 + 0.28 * Math.sin(elapsedSec * 12);
        this.tmpColor.copy(FLOW_COLOR_PWM).multiplyScalar(pulse);
      } else {
        this.tmpColor.copy(FLOW_COLOR_IDLE);
      }

      const len = Math.max(0.8, handle.totalLength);
      const beadsPerWire = Math.max(3, Math.min(14, Math.round(len * 1.15)));

      // Animation speed scales proportionally with actual solved MNA branch current!
      // 10mA -> gentle crawl, 20mA -> steady flow, 150mA+ -> energetic rush
      const speedNorm =
        dir === 0 || signalKind === 'idle'
          ? 0
          : Math.min(2.6, 0.28 + Math.sqrt(Math.max(0.002, currentAmps)) * 2.1);

      const beadRadiusScale = signalKind === 'idle' ? 0.62 : 1.0;

      for (let b = 0; b < beadsPerWire && idx < MAX_ELECTRON_BEADS; b++) {
        let u = b / beadsPerWire;
        if (dir !== 0 && speedNorm > 0) {
          const travel = (this.phase * speedNorm) / Math.max(1.2, len * 0.45);
          u = (((u + travel * dir) % 1) + 1) % 1;
        }
        handle.curve.getPointAt(u, this.tmpPos);
        this.dummy.position.copy(this.tmpPos);
        this.dummy.scale.setScalar(beadRadiusScale);
        this.dummy.updateMatrix();
        this.beadMesh.setMatrixAt(idx, this.dummy.matrix);
        this.beadMesh.setColorAt(idx, this.tmpColor);
        idx++;
      }
    }

    this.beadMesh.count = idx;
    this.beadMesh.instanceMatrix.needsUpdate = true;
    if (this.beadMesh.instanceColor) {
      this.beadMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.beadGeo.dispose();
    this.beadMat.dispose();
  }
}
