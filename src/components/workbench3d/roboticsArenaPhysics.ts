import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  CHASSIS_AXLE_Z,
  CHASSIS_DECK_Y,
  CHASSIS_HALF_TRACK,
  CHASSIS_WHEEL_HALF_WIDTH,
  CHASSIS_WHEEL_RADIUS,
  createRobotChassisAssembly3D,
  type RobotChassisAssemblyHandle,
} from './roboticsChassis3D';

export interface ArenaObstacleProp {
  id: string;
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  halfExtents: { x: number; y: number; z: number };
  isVirtualHand?: boolean;
}

export interface RoboticsArenaStepOutput {
  sonarDistanceCm: number;
  sonarEchoUs: number;
  obstacleDetected: boolean;
  roverSpeedCmS: number;
}

export interface RoboticsArenaHandle {
  group: THREE.Group;
  chassis: RobotChassisAssemblyHandle;
  draggablePropMeshes: THREE.Mesh[];
  ready: boolean;
  setDriveMode: (driving: boolean) => void;
  setSonarConeVisible: (visible: boolean) => void;
  moveDraggableProp: (propId: string, worldX: number, worldZ: number) => void;
  resetRoverAndObstacles: () => void;
  step: (params: {
    delta: number;
    driveMode: boolean;
    leftMotorRpm: number;
    rightMotorRpm: number;
    hasUltrasonic: boolean;
  }) => RoboticsArenaStepOutput;
  dispose: () => void;
}

let rapierInitPromise: Promise<void> | null = null;
function ensureRapierInitialized(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  return rapierInitPromise;
}

import { THEME_HEX, THEME_TOKENS } from '../../theme/tokens';

/** Arena palette bound strictly to centralized src/theme/tokens.ts. */
const ARENA_THEME = {
  floorBgHex: THEME_TOKENS.arenaFloor,
  minorGridRgba: 'rgba(153, 163, 173, 0.14)',
  majorGridRgba: 'rgba(59, 163, 184, 0.30)',
  crosshairRgba: 'rgba(59, 163, 184, 0.50)',
  startBoxHex: THEME_HEX.accentCyan,
  wallBodyHex: THEME_HEX.arenaWall,
  wallStripeHex: THEME_HEX.accentTeal,
  blockCapHex: THEME_HEX.arenaCap,
  props: {
    virtualHand: THEME_HEX.accentOrange,
    obstacleA: THEME_HEX.accentBlue,
    obstacleB: THEME_HEX.accentGreen,
    obstacleC: THEME_HEX.accentIndigo,
  },
} as const;

/** Data-driven differential-drive physics parameters (zero slipping/drift). */
const DRIVE_PHYSICS = {
  wheelSpeedScale: 0.55,
  maxLinearAccel: 14.0,
  maxLinearDecel: 22.0,
  maxAngularAccel: 12.0,
  maxYawRate: 2.8,
  floorFriction: 1.4,
  wallFriction: 0.12,
  tireLateralDeadband: 0.002,
} as const;

function moveTowards(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function createArenaFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Rich matte competition-slate robotics mat (balanced under AgXToneMapping)
  ctx.fillStyle = ARENA_THEME.floorBgHex;
  ctx.fillRect(0, 0, size, size);

  // Fine anti-slip rubber micro-grain
  for (let i = 0; i < 9000; i++) {
    const x = (i * 197) % size;
    const y = (i * 353) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  // 10cm minor calibration grid
  ctx.strokeStyle = ARENA_THEME.minorGridRgba;
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // 50cm major calibration grid
  ctx.strokeStyle = ARENA_THEME.majorGridRgba;
  ctx.lineWidth = 2.4;
  for (let i = 0; i <= size; i += 256) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Precision crosshairs at major intersections
  ctx.strokeStyle = ARENA_THEME.crosshairRgba;
  ctx.lineWidth = 2.2;
  for (let x = 256; x < size; x += 256) {
    for (let y = 256; y < size; y += 256) {
      ctx.beginPath();
      ctx.moveTo(x - 10, y);
      ctx.lineTo(x + 10, y);
      ctx.moveTo(x, y - 10);
      ctx.lineTo(x, y + 10);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Full Rapier.js (`@dimforge/rapier3d-compat`) + Three.js 3D Robotics Arena.
 * - Differential drive chassis with Rapier revolute wheel joints driven by L298N RPM.
 * - Dark non-glare robotics track floor, perimeter bumper walls, movable obstacle blocks, and draggable "Virtual Hand / Box" prop.
 * - 7-ray full-width HC-SR04 ultrasonic sweep + instant zero-latency analytical ray-AABB checks against moved blocks!
 */
export async function createRoboticsArena3D(
  maxAnisotropy: number,
): Promise<RoboticsArenaHandle> {
  await ensureRapierInitialized();

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  const chassis = createRobotChassisAssembly3D();
  group.add(chassis.root, chassis.leftWheelGroup, chassis.rightWheelGroup);

  // Rapier Physics World (cm-ish scale with tuned gravity so robot drives crisply)
  const world = new RAPIER.World({ x: 0, y: -16.0, z: 0 });
  const ARENA_HALF = 13.5;

  // 1. Arena Floor Mesh + Static Collider
  const floorTex = track(createArenaFloorTexture(maxAnisotropy));
  const floorMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2)),
    track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.88,
        metalness: 0.03,
        envMapIntensity: 0.24,
      }),
    ),
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Painted Start-Box outline around rover spawn (x=0, z=2.5)
  const startBoxGeo = track(new THREE.RingGeometry(2.65, 2.8, 4));
  startBoxGeo.rotateX(-Math.PI / 2);
  startBoxGeo.rotateY(Math.PI / 4);
  const startBox = new THREE.Mesh(
    startBoxGeo,
    track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    ),
  );
  startBox.position.set(0, 0.015, 2.5);
  group.add(startBox);

  const floorBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(ARENA_HALF, 0.5, ARENA_HALF).setFriction(DRIVE_PHYSICS.floorFriction),
    floorBody,
  );

  // 2. Arena Perimeter Bumper Walls (visual + Rapier static colliders — zero bounce, zero coplanar faces!)
  const wallMat = track(
    new THREE.MeshStandardMaterial({ color: ARENA_THEME.wallBodyHex, roughness: 0.58, metalness: 0.22, envMapIntensity: 0.36 }),
  );
  const wallStripMat = track(
    new THREE.MeshStandardMaterial({ color: ARENA_THEME.wallStripeHex, roughness: 0.36, metalness: 0.28, envMapIntensity: 0.45 }),
  );
  const wallSpecs: Array<{ x: number; z: number; hx: number; hz: number }> = [
    { x: 0, z: -ARENA_HALF, hx: ARENA_HALF, hz: 0.35 },
    { x: 0, z: ARENA_HALF, hx: ARENA_HALF, hz: 0.35 },
    { x: -ARENA_HALF, z: 0, hx: 0.35, hz: ARENA_HALF },
    { x: ARENA_HALF, z: 0, hx: 0.35, hz: ARENA_HALF },
  ];
  for (const ws of wallSpecs) {
    const wMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(ws.hx * 2, 1.34, ws.hz * 2)),
      wallMat,
    );
    wMesh.position.set(ws.x, 0.67, ws.z);
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    group.add(wMesh);

    const stripe = new THREE.Mesh(
      track(new THREE.BoxGeometry(ws.hx * 2 + 0.04, 0.16, ws.hz * 2 + 0.04)),
      wallStripMat,
    );
    stripe.position.set(ws.x, 1.42, ws.z);
    stripe.castShadow = true;
    stripe.receiveShadow = true;
    group.add(stripe);

    const wb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(ws.x, 1.5, ws.z),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(ws.hx, 1.5, ws.hz).setFriction(0.12).setRestitution(0.0),
      wb,
    );
  }

  // 3. Unified Dynamic Chassis + Rigid Wheel-Envelope Colliders (zero joint-explosion, zero crooked wheels!)
  const CHASSIS_START_POS = { x: 0, y: 0.92, z: 2.5 };

  const chassisBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(CHASSIS_START_POS.x, CHASSIS_START_POS.y, CHASSIS_START_POS.z)
      .enabledTranslations(true, false, true)
      .enabledRotations(false, true, false)
      .setLinearDamping(0.0)
      .setAngularDamping(0.0)
      .setCcdEnabled(true),
  );
  // Main chassis deck collider covering front bumper to rear battery bay
  const chassisCollider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(1.42, 0.45, 2.85)
      .setTranslation(0, 0.12, 0.25)
      .setDensity(2.4)
      .setFriction(0.08)
      .setRestitution(0.0),
    chassisBody,
  );
  // Rigid left & right wheel side-guard colliders so wheels stay strictly parallel & never clip walls
  const leftWheelCollider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(CHASSIS_WHEEL_HALF_WIDTH + 0.04, 0.42, CHASSIS_WHEEL_RADIUS * 0.92)
      .setTranslation(-CHASSIS_HALF_TRACK, 0, CHASSIS_AXLE_Z)
      .setDensity(1.0)
      .setFriction(0.08)
      .setRestitution(0.0),
    chassisBody,
  );
  const rightWheelCollider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(CHASSIS_WHEEL_HALF_WIDTH + 0.04, 0.42, CHASSIS_WHEEL_RADIUS * 0.92)
      .setTranslation(CHASSIS_HALF_TRACK, 0, CHASSIS_AXLE_Z)
      .setDensity(1.0)
      .setFriction(0.08)
      .setRestitution(0.0),
    chassisBody,
  );

  const robotColliderHandles = new Set<number>([
    chassisCollider.handle,
    leftWheelCollider.handle,
    rightWheelCollider.handle,
  ]);

  // 4. Movable Arena Obstacles & Draggable "Virtual Hand / Box" Prop (smooth velocity-safe kinematic bodies)
  const initialPropSpecs = [
    {
      id: 'virtual-hand-box',
      label: 'Virtual Hand / Box (Drag Me!)',
      x: 0,
      z: -4.2,
      hx: 1.05,
      hy: 1.1,
      hz: 0.65,
      color: ARENA_THEME.props.virtualHand,
      isVirtualHand: true,
    },
    {
      id: 'obstacle-wall-left',
      label: 'Arena Obstacle Block A',
      x: -5.4,
      z: -3.2,
      hx: 1.4,
      hy: 0.95,
      hz: 0.95,
      color: ARENA_THEME.props.obstacleA,
    },
    {
      id: 'obstacle-wall-right',
      label: 'Arena Obstacle Block B',
      x: 5.2,
      z: -2.0,
      hx: 1.1,
      hy: 0.95,
      hz: 1.65,
      color: ARENA_THEME.props.obstacleB,
    },
    {
      id: 'obstacle-pillar-far',
      label: 'Arena Obstacle Block C',
      x: -2.2,
      z: -8.6,
      hx: 2.1,
      hy: 1.05,
      hz: 0.75,
      color: ARENA_THEME.props.obstacleC,
    },
  ];

  const props: Array<ArenaObstacleProp & { targetX: number; targetZ: number }> = [];
  const draggablePropMeshes: THREE.Mesh[] = [];
  const blockCapMat = track(
    new THREE.MeshStandardMaterial({ color: ARENA_THEME.blockCapHex, roughness: 0.52, metalness: 0.22, envMapIntensity: 0.4 }),
  );

  for (const spec of initialPropSpecs) {
    const capH = 0.14;
    const bodyH = spec.hy * 2 - capH;
    const mat = track(
      new THREE.MeshPhysicalMaterial({
        color: spec.color,
        roughness: 0.56,
        metalness: 0.06,
        clearcoat: 0.16,
        clearcoatRoughness: 0.4,
        envMapIntensity: 0.42,
      }),
    );
    const bodyGeo = track(new THREE.BoxGeometry(spec.hx * 2, bodyH, spec.hz * 2));
    bodyGeo.translate(0, -capH / 2, 0);
    const mesh = new THREE.Mesh(bodyGeo, mat);

    const capMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(spec.hx * 2 + 0.04, capH, spec.hz * 2 + 0.04)),
      blockCapMat,
    );
    capMesh.position.y = spec.hy - capH / 2;
    capMesh.castShadow = true;
    capMesh.receiveShadow = true;
    mesh.add(capMesh);

    mesh.position.set(spec.x, spec.hy, spec.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = {
      interactiveType: 'arena_prop',
      propId: spec.id,
      partLabel: spec.label,
      labelWorldPos: mesh.position,
    };
    group.add(mesh);
    draggablePropMeshes.push(mesh);

    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spec.x, spec.hy, spec.z),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(spec.hx, spec.hy, spec.hz).setFriction(0.12).setRestitution(0.0),
      body,
    );
    props.push({
      id: spec.id,
      mesh,
      body,
      halfExtents: { x: spec.hx, y: spec.hy, z: spec.hz },
      isVirtualHand: spec.isVirtualHand,
      targetX: spec.x,
      targetZ: spec.z,
    });
  }

  let isDriveMode = false;
  let sonarConeVisible = true;
  let physicsAccum = 0;
  let leftWheelSpinAngle = 0;
  let rightWheelSpinAngle = 0;

  // Zero-GC scratch objects reused every animation frame
  const _chassisPos = new THREE.Vector3();
  const _chassisQuat = new THREE.Quaternion();
  const _wheelOffset = new THREE.Vector3();
  const _wheelSpinQuat = new THREE.Quaternion();
  const _xAxis = new THREE.Vector3(1, 0, 0);
  const _rayOrigin = new THREE.Vector3();
  const _rayDir = new THREE.Vector3();
  const _localOriginScratch = new THREE.Vector3();
  const _localForward = new THREE.Vector3(0, 0, -1);
  const _localRight = new THREE.Vector3(1, 0, 0);
  const _worldForward = new THREE.Vector3();
  const _worldRight = new THREE.Vector3();
  const _rayAngleQuat = new THREE.Quaternion();
  const _upAxis = new THREE.Vector3(0, 1, 0);

  // 7-ray wide-coverage transducer sweep spanning full rover wheel-track clearance (±27°)
  const _sonarRaySpecs: Array<{ offsetX: number; angleRad: number }> = [
    { offsetX: -0.78, angleRad: 0.46 },
    { offsetX: -0.58, angleRad: 0.28 },
    { offsetX: -0.32, angleRad: 0.13 },
    { offsetX: 0.0, angleRad: 0.0 },
    { offsetX: 0.32, angleRad: -0.13 },
    { offsetX: 0.58, angleRad: -0.28 },
    { offsetX: 0.78, angleRad: -0.46 },
  ];

  // Analytical ray-vs-AABB intersection against live prop mesh positions (zero physics latency mid-drag!)
  const rayIntersectAabb = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    maxDist: number,
  ): number | null => {
    let tMin = 0;
    let tMax = maxDist;
    const invX = Math.abs(dx) > 1e-6 ? 1 / dx : Infinity;
    const invY = Math.abs(dy) > 1e-6 ? 1 / dy : Infinity;
    const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : Infinity;

    if (invX === Infinity) {
      if (ox < minX || ox > maxX) return null;
    } else {
      let t1 = (minX - ox) * invX;
      let t2 = (maxX - ox) * invX;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
    if (invY === Infinity) {
      if (oy < minY || oy > maxY) return null;
    } else {
      let t1 = (minY - oy) * invY;
      let t2 = (maxY - oy) * invY;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
    if (invZ === Infinity) {
      if (oz < minZ || oz > maxZ) return null;
    } else {
      let t1 = (minZ - oz) * invZ;
      let t2 = (maxZ - oz) * invZ;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
    return tMin >= 0 && tMin <= maxDist ? tMin : null;
  };

  const syncVisualTransforms = () => {
    const ct = chassisBody.translation();
    const cr = chassisBody.rotation();
    // Chassis visual origin sits at floor (y = 0) when body center is at y = 0.92
    _chassisPos.set(ct.x, ct.y - 0.92, ct.z);
    _chassisQuat.set(cr.x, cr.y, cr.z, cr.w);

    chassis.root.position.copy(_chassisPos);
    chassis.root.quaternion.copy(_chassisQuat);

    // Position left & right wheels rigidly in chassis axle mounts + exact pure-rolling spin around local X
    _wheelOffset.set(-CHASSIS_HALF_TRACK, CHASSIS_WHEEL_RADIUS, CHASSIS_AXLE_Z).applyQuaternion(_chassisQuat);
    chassis.leftWheelGroup.position.copy(_chassisPos).add(_wheelOffset);
    _wheelSpinQuat.setFromAxisAngle(_xAxis, leftWheelSpinAngle);
    chassis.leftWheelGroup.quaternion.copy(_chassisQuat).multiply(_wheelSpinQuat);

    _wheelOffset.set(CHASSIS_HALF_TRACK, CHASSIS_WHEEL_RADIUS, CHASSIS_AXLE_Z).applyQuaternion(_chassisQuat);
    chassis.rightWheelGroup.position.copy(_chassisPos).add(_wheelOffset);
    _wheelSpinQuat.setFromAxisAngle(_xAxis, rightWheelSpinAngle);
    chassis.rightWheelGroup.quaternion.copy(_chassisQuat).multiply(_wheelSpinQuat);
  };

  // Exact rover footprint in chassis-local XZ space (covers main deck + front bumper + both wheel guards)
  const ROVER_LOCAL_HALF_X = CHASSIS_HALF_TRACK + CHASSIS_WHEEL_HALF_WIDTH + 0.08;
  const ROVER_LOCAL_Z_CENTER = 0.25; // chassis spans z in [-2.60, +3.10] -> center +0.25, halfZ 2.85
  const ROVER_LOCAL_HALF_Z = 2.92;
  const PROP_ROVER_MARGIN = 0.16;

  /**
   * 2D Separating Axis Theorem (SAT) test between an axis-aligned obstacle block
   * at (px, pz) and the rover's true rotated chassis+wheels OBB.
   * Returns null if separated, or the minimum translation vector (pushX, pushZ)
   * that moves the block cleanly outside the rover footprint.
   */
  const computePropRoverMtv = (
    prop: { halfExtents: { x: number; y: number; z: number } },
    px: number,
    pz: number,
  ): { pushX: number; pushZ: number } | null => {
    const ct = chassisBody.translation();
    const cr = chassisBody.rotation();
    _chassisQuat.set(cr.x, cr.y, cr.z, cr.w);
    _worldRight.copy(_localRight).applyQuaternion(_chassisQuat);
    _worldForward.copy(_localForward).applyQuaternion(_chassisQuat);

    // Rover OBB center in world XZ (offset along rover's +Z = -_worldForward)
    const rcx = ct.x - _worldForward.x * ROVER_LOCAL_Z_CENTER;
    const rcz = ct.z - _worldForward.z * ROVER_LOCAL_Z_CENTER;

    const rHalfX = ROVER_LOCAL_HALF_X + PROP_ROVER_MARGIN;
    const rHalfZ = ROVER_LOCAL_HALF_Z + PROP_ROVER_MARGIN;
    const pHalfX = prop.halfExtents.x;
    const pHalfZ = prop.halfExtents.z;

    // Vector from rover OBB center to prop center
    const dx = px - rcx;
    const dz = pz - rcz;

    // 4 SAT axes in XZ: world X, world Z, rover local X (_worldRight), rover local -Z (_worldForward)
    const axes: Array<[number, number]> = [
      [1, 0],
      [0, 1],
      [_worldRight.x, _worldRight.z],
      [_worldForward.x, _worldForward.z],
    ];

    let minOverlap = Infinity;
    let bestAx = 1;
    let bestAz = 0;

    for (let i = 0; i < axes.length; i++) {
      const [ax, az] = axes[i];
      const len = Math.hypot(ax, az);
      if (len < 1e-6) continue;
      const nx = ax / len;
      const nz = az / len;

      const distProj = dx * nx + dz * nz;
      const roverProj =
        Math.abs(nx * _worldRight.x + nz * _worldRight.z) * rHalfX +
        Math.abs(nx * _worldForward.x + nz * _worldForward.z) * rHalfZ;
      const propProj = Math.abs(nx) * pHalfX + Math.abs(nz) * pHalfZ;

      const overlap = roverProj + propProj - Math.abs(distProj);
      if (overlap <= 0) return null; // Cleanly separated!

      if (overlap < minOverlap) {
        minOverlap = overlap;
        const sign = distProj >= 0 ? 1 : -1;
        bestAx = nx * sign;
        bestAz = nz * sign;
      }
    }

    return {
      pushX: bestAx * (minOverlap + 0.02),
      pushZ: bestAz * (minOverlap + 0.02),
    };
  };

  /**
   * Prevents a dragged obstacle block from overlapping inside the rover's exact rotated footprint
   * or pinching the rover against an arena wall — guarantees blocks can touch right up against
   * the rover without ever penetrating or launching it.
   */
  const clampPropOutsideRover = (
    prop: { halfExtents: { x: number; y: number; z: number } },
    x: number,
    z: number,
    fallbackX?: number,
    fallbackZ?: number,
  ): { x: number; z: number } => {
    const minX = -ARENA_HALF + prop.halfExtents.x + 0.5;
    const maxX = ARENA_HALF - prop.halfExtents.x - 0.5;
    const minZ = -ARENA_HALF + prop.halfExtents.z + 0.5;
    const maxZ = ARENA_HALF - prop.halfExtents.z - 0.5;

    let cx = Math.max(minX, Math.min(maxX, x));
    let cz = Math.max(minZ, Math.min(maxZ, z));

    const mtv = computePropRoverMtv(prop, cx, cz);
    if (mtv) {
      cx = Math.max(minX, Math.min(maxX, cx + mtv.pushX));
      cz = Math.max(minZ, Math.min(maxZ, cz + mtv.pushZ));

      // If arena wall clamping forced the block back into the rover (corner pinch!),
      // hold the block at its last known safe position instead of wedging into the rover.
      if (computePropRoverMtv(prop, cx, cz) && fallbackX !== undefined && fallbackZ !== undefined) {
        return { x: fallbackX, z: fallbackZ };
      }
    }
    return { x: cx, z: cz };
  };

  const resetRoverAndObstacles = () => {
    chassisBody.setTranslation(CHASSIS_START_POS, true);
    chassisBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    leftWheelSpinAngle = 0;
    rightWheelSpinAngle = 0;

    props.forEach((p, i) => {
      const s = initialPropSpecs[i];
      p.targetX = s.x;
      p.targetZ = s.z;
      p.body.setNextKinematicTranslation({ x: s.x, y: s.hy, z: s.z });
      p.body.setTranslation({ x: s.x, y: s.hy, z: s.z }, true);
      p.mesh.position.set(s.x, s.hy, s.z);
    });

    syncVisualTransforms();
  };

  syncVisualTransforms();

  return {
    group,
    chassis,
    draggablePropMeshes,
    ready: true,
    setDriveMode: (driving) => {
      isDriveMode = driving;
      if (!driving) {
        chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    },
    setSonarConeVisible: (visible) => {
      sonarConeVisible = visible;
    },
    moveDraggableProp: (propId, worldX, worldZ) => {
      const prop = props.find((p) => p.id === propId);
      if (!prop) return;
      const cur = prop.body.translation();
      const safe = clampPropOutsideRover(prop, worldX, worldZ, cur.x, cur.z);
      prop.targetX = safe.x;
      prop.targetZ = safe.z;
      prop.mesh.position.set(safe.x, prop.halfExtents.y, safe.z);
    },
    resetRoverAndObstacles,
    step: ({ delta, driveMode, leftMotorRpm, rightMotorRpm, hasUltrasonic }) => {
      const clampedDt = Math.min(0.05, Math.max(0.001, delta));
      isDriveMode = driveMode;

      // Exact differential-drive rim linear velocities (world units/sec; 1 unit = 10 cm)
      const vLeft = driveMode
        ? (leftMotorRpm / 60) * Math.PI * 2 * CHASSIS_WHEEL_RADIUS * DRIVE_PHYSICS.wheelSpeedScale
        : 0;
      const vRight = driveMode
        ? (rightMotorRpm / 60) * Math.PI * 2 * CHASSIS_WHEEL_RADIUS * DRIVE_PHYSICS.wheelSpeedScale
        : 0;
      const targetFwdSpeed = (vLeft + vRight) * 0.5;
      const targetYawRate = THREE.MathUtils.clamp(
        (vRight - vLeft) / (2 * CHASSIS_HALF_TRACK),
        -DRIVE_PHYSICS.maxYawRate,
        DRIVE_PHYSICS.maxYawRate,
      );

      // Fixed 60Hz sub-stepping with non-holonomic rubber tire grip + zero-recoil collision clamping
      physicsAccum += clampedDt;
      const fixedStep = 1 / 60;
      let subSteps = 0;
      while (physicsAccum >= fixedStep && subSteps < 3) {
        // 1. Reposition dragged obstacle bodies with ZERO kinematic velocity impulse
        //    (setting both translation & nextKinematicTranslation prevents infinite-mass launches!)
        for (let i = 0; i < props.length; i++) {
          const p = props[i];
          const cur = p.body.translation();
          const safe = clampPropOutsideRover(p, p.targetX, p.targetZ, cur.x, cur.z);
          const dx = safe.x - cur.x;
          const dz = safe.z - cur.z;
          const dist = Math.hypot(dx, dz);
          const maxStep = 12.0 * fixedStep;
          let nx = dist > maxStep ? cur.x + (dx / dist) * maxStep : safe.x;
          let nz = dist > maxStep ? cur.z + (dz / dist) * maxStep : safe.z;
          // Double-check intermediate step never clips the rover
          if (computePropRoverMtv(p, nx, nz)) {
            nx = cur.x;
            nz = cur.z;
          }
          p.body.setTranslation({ x: nx, y: p.halfExtents.y, z: nz }, true);
          p.body.setNextKinematicTranslation({ x: nx, y: p.halfExtents.y, z: nz });
          p.mesh.position.set(nx, p.halfExtents.y, nz);
        }

        // 2. Capture pre-step pose for exact 1:1 ground-contact rolling wheel measurement
        const prePos = chassisBody.translation();
        const preRot = chassisBody.rotation();
        const preYaw = Math.atan2(
          2 * (preRot.w * preRot.y + preRot.x * preRot.z),
          1 - 2 * (preRot.y * preRot.y + preRot.z * preRot.z),
        );

        // 3. Apply non-holonomic rubber tire traction (zero sideways skidding!)
        _chassisQuat.set(preRot.x, preRot.y, preRot.z, preRot.w);
        _worldForward.copy(_localForward).applyQuaternion(_chassisQuat).normalize();
        _worldRight.copy(_localRight).applyQuaternion(_chassisQuat).normalize();

        const lv = chassisBody.linvel();
        const curFwd = lv.x * _worldForward.x + lv.z * _worldForward.z;
        const curYaw = chassisBody.angvel().y;
        const hasDriveCmd =
          driveMode && (Math.abs(targetFwdSpeed) > 0.015 || Math.abs(targetYawRate) > 0.015);

        if (hasDriveCmd) {
          chassisBody.wakeUp();
          const reversing = Math.sign(targetFwdSpeed) !== Math.sign(curFwd) && Math.abs(curFwd) > 0.02;
          const linRate = reversing || Math.abs(targetFwdSpeed) < Math.abs(curFwd)
            ? DRIVE_PHYSICS.maxLinearDecel
            : DRIVE_PHYSICS.maxLinearAccel;
          const nextFwd = moveTowards(curFwd, targetFwdSpeed, linRate * fixedStep);
          const nextYaw = moveTowards(curYaw, targetYawRate, DRIVE_PHYSICS.maxAngularAccel * fixedStep);

          // Pure forward/reverse velocity along wheel heading — zero lateral velocity!
          chassisBody.setLinvel(
            {
              x: _worldForward.x * nextFwd,
              y: 0,
              z: _worldForward.z * nextFwd,
            },
            true,
          );
          chassisBody.setAngvel({ x: 0, y: nextYaw, z: 0 }, true);
        } else {
          chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
          chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }

        world.step();

        // 4. Strict post-step dead-stop & anti-shoot guard:
        //    Touching a block or wall MUST stop the rover smoothly — NEVER bounce, recoil,
        //    skid sideways, or launch the robot!
        let postPos = chassisBody.translation();
        let postRot = chassisBody.rotation();
        let postYaw = Math.atan2(
          2 * (postRot.w * postRot.y + postRot.x * postRot.z),
          1 - 2 * (postRot.y * postRot.y + postRot.z * postRot.z),
        );

        if (!hasDriveCmd) {
          // Motors stopped or out of drive mode: lock rover completely still
          chassisBody.setTranslation({ x: prePos.x, y: CHASSIS_START_POS.y, z: prePos.z }, true);
          chassisBody.setRotation(preRot, true);
          chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
          chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
          postPos = prePos;
          postRot = preRot;
          postYaw = preYaw;
        } else {
          // Decompose actual displacement into forward & sideways components
          const rawMoveX = postPos.x - prePos.x;
          const rawMoveZ = postPos.z - prePos.z;
          let fwdDisp = rawMoveX * _worldForward.x + rawMoveZ * _worldForward.z;
          let latDisp = rawMoveX * _worldRight.x + rawMoveZ * _worldRight.z;

          const maxFwdStep = Math.abs(targetFwdSpeed) * fixedStep + 0.008;
          let clamped = false;

          // Kill any recoil opposing commanded travel & cap forward jump
          if (targetFwdSpeed >= 0) {
            const cFwd = THREE.MathUtils.clamp(fwdDisp, 0, maxFwdStep);
            if (Math.abs(cFwd - fwdDisp) > 1e-4) {
              fwdDisp = cFwd;
              clamped = true;
            }
          } else {
            const cFwd = THREE.MathUtils.clamp(fwdDisp, -maxFwdStep, 0);
            if (Math.abs(cFwd - fwdDisp) > 1e-4) {
              fwdDisp = cFwd;
              clamped = true;
            }
          }

          // Rubber tires grip the floor — prevent sudden sideways ejection/skidding
          const maxLatStep = DRIVE_PHYSICS.tireLateralDeadband;
          const cLat = THREE.MathUtils.clamp(latDisp, -maxLatStep, maxLatStep);
          if (Math.abs(cLat - latDisp) > 1e-4) {
            latDisp = cLat;
            clamped = true;
          }

          if (clamped) {
            const safeX = prePos.x + _worldForward.x * fwdDisp + _worldRight.x * latDisp;
            const safeZ = prePos.z + _worldForward.z * fwdDisp + _worldRight.z * latDisp;
            chassisBody.setTranslation({ x: safeX, y: CHASSIS_START_POS.y, z: safeZ }, true);
            postPos = { x: safeX, y: CHASSIS_START_POS.y, z: safeZ };
          }

          // Clamp post-step linear velocity to pure forward/reverse within commanded speed (zero bounce/skid!)
          const postLv = chassisBody.linvel();
          const postFwdRaw = postLv.x * _worldForward.x + postLv.z * _worldForward.z;
          const postFwdSafe =
            targetFwdSpeed >= 0
              ? THREE.MathUtils.clamp(postFwdRaw, 0, targetFwdSpeed)
              : THREE.MathUtils.clamp(postFwdRaw, targetFwdSpeed, 0);
          chassisBody.setLinvel(
            {
              x: _worldForward.x * postFwdSafe,
              y: 0,
              z: _worldForward.z * postFwdSafe,
            },
            true,
          );

          // Cap angular velocity & per-step yaw jump so grazing a block never spins the rover out
          const maxSafeYawRate = Math.max(Math.abs(targetYawRate) + 0.15, 0.15);
          const postAv = chassisBody.angvel();
          if (Math.abs(postAv.y) > maxSafeYawRate) {
            chassisBody.setAngvel(
              { x: 0, y: Math.sign(postAv.y) * maxSafeYawRate, z: 0 },
              true,
            );
          }

          let rawDeltaYaw = postYaw - preYaw;
          if (rawDeltaYaw > Math.PI) rawDeltaYaw -= Math.PI * 2;
          if (rawDeltaYaw < -Math.PI) rawDeltaYaw += Math.PI * 2;
          const maxYawStep = maxSafeYawRate * fixedStep + 0.005;
          if (Math.abs(rawDeltaYaw) > maxYawStep) {
            const clampedYaw = preYaw + Math.sign(rawDeltaYaw) * maxYawStep;
            _rayAngleQuat.setFromAxisAngle(_upAxis, clampedYaw);
            chassisBody.setRotation(
              { x: _rayAngleQuat.x, y: _rayAngleQuat.y, z: _rayAngleQuat.z, w: _rayAngleQuat.w },
              true,
            );
            postYaw = clampedYaw;
          }
        }

        // 5. Measure ACTUAL ground travel & yaw to drive 1:1 non-skidding wheel rotation!
        let deltaYaw = postYaw - preYaw;
        if (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        if (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

        const moveX = postPos.x - prePos.x;
        const moveZ = postPos.z - prePos.z;
        const actualFwdDist = moveX * _worldForward.x + moveZ * _worldForward.z;

        const dsLeft = actualFwdDist - deltaYaw * CHASSIS_HALF_TRACK;
        const dsRight = actualFwdDist + deltaYaw * CHASSIS_HALF_TRACK;
        // Right-hand rule around +X: rolling forward (-Z) rotates wheel negatively around +X
        leftWheelSpinAngle -= dsLeft / CHASSIS_WHEEL_RADIUS;
        rightWheelSpinAngle -= dsRight / CHASSIS_WHEEL_RADIUS;

        physicsAccum -= fixedStep;
        subSteps++;
      }

      syncVisualTransforms();

      // Cast 7-ray wide-coverage ultrasonic sweep across full wheel-track width!
      // Combines Rapier colliders AND direct live prop mesh AABBs so moving any block
      // mid-movement is sensed instantaneously with ZERO latency!
      let nearestWorldDist = 20.0; // 200 cm max range (1 world unit = 10 cm in Arena)
      if (hasUltrasonic) {
        const ct = chassisBody.translation();
        const cr = chassisBody.rotation();
        _chassisPos.set(ct.x, ct.y - 0.92, ct.z);
        _chassisQuat.set(cr.x, cr.y, cr.z, cr.w);

        for (let i = 0; i < _sonarRaySpecs.length; i++) {
          const spec = _sonarRaySpecs[i];
          _localOriginScratch.set(spec.offsetX, CHASSIS_DECK_Y + 0.16, -2.65);
          _rayOrigin.copy(_localOriginScratch).applyQuaternion(_chassisQuat).add(_chassisPos);

          _rayAngleQuat.setFromAxisAngle(_upAxis, spec.angleRad);
          _rayDir
            .copy(_localForward)
            .applyQuaternion(_rayAngleQuat)
            .applyQuaternion(_chassisQuat)
            .normalize();

          // 1) Rapier collider raycast (arena walls + obstacles)
          const ray = new RAPIER.Ray(
            { x: _rayOrigin.x, y: _rayOrigin.y, z: _rayOrigin.z },
            { x: _rayDir.x, y: _rayDir.y, z: _rayDir.z },
          );
          const hit = world.castRay(
            ray,
            20.0,
            true,
            undefined,
            undefined,
            undefined,
            undefined,
            (col) => !robotColliderHandles.has(col.handle),
          );
          if (hit && hit.timeOfImpact < nearestWorldDist) {
            nearestWorldDist = hit.timeOfImpact;
          }

          // 2) Live analytical AABB check against every movable prop's instantaneous mesh position
          //    (adds 0.15 wheel-clearance margin around each block for safe obstacle avoidance!)
          for (let pIdx = 0; pIdx < props.length; pIdx++) {
            const p = props[pIdx];
            const px = p.mesh.position.x;
            const py = p.mesh.position.y;
            const pz = p.mesh.position.z;
            const pad = 0.14;
            const tHit = rayIntersectAabb(
              _rayOrigin.x,
              _rayOrigin.y,
              _rayOrigin.z,
              _rayDir.x,
              _rayDir.y,
              _rayDir.z,
              px - p.halfExtents.x - pad,
              px + p.halfExtents.x + pad,
              py - p.halfExtents.y,
              py + p.halfExtents.y + 0.35,
              pz - p.halfExtents.z - pad,
              pz + p.halfExtents.z + pad,
              nearestWorldDist,
            );
            if (tHit !== null && tHit < nearestWorldDist) {
              nearestWorldDist = tHit;
            }
          }
        }
      }

      const sonarDistanceCm = Math.max(2, Math.min(200, Math.round(nearestWorldDist * 10)));
      const sonarEchoUs = Math.round(sonarDistanceCm * 58); // Standard HC-SR04 pulseIn() formula!
      const obstacleDetected = hasUltrasonic && sonarDistanceCm < 44;

      chassis.setSonarVisual(hasUltrasonic && sonarConeVisible, sonarDistanceCm, obstacleDetected);

      const lv = chassisBody.linvel();
      const roverSpeedCmS = Math.round(Math.hypot(lv.x, lv.z) * 10);

      return {
        sonarDistanceCm,
        sonarEchoUs,
        obstacleDetected,
        roverSpeedCmS,
      };
    },
    dispose: () => {
      chassis.dispose();
      disposables.forEach((d) => d.dispose());
      world.free();
    },
  };
}
