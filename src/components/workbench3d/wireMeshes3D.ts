import * as THREE from 'three';
import { getSharedCrumbMaterials } from '../../sim/crumbMaterials';
import { createBentSolidWire } from '../../sim/crumbPrimitives';
import {
  DUPONT_BOOT_HEIGHT,
  FEMALE_SLEEVE_HEIGHT,
  routeManhattanWaypoints,
  WIRE_RADIUS,
  type WireNetSpec,
} from './manhattanRouter';
import { roundedBox } from './pcbDetailKit';
import { getSocketCoord, type SocketCoord } from './socketRegistry';

export interface WireMeshHandle {
  spec: WireNetSpec;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  curve: THREE.CurvePath<THREE.Vector3>;
  totalLength: number;
  setXRayMode: (enabled: boolean) => void;
  updateVisualState: (params: {
    hovered: boolean;
    disconnected: boolean;
    energized: boolean;
    delta: number;
  }) => void;
  dispose: () => void;
}

/**
 * Builds crisp CRUMB-style 90°-routed jumper wires using createBentSolidWire:
 * - Breadboard-to-breadboard jumpers render as authentic solid-core bent wires with exposed
 *   stripped tinned-copper vertical leads plunging directly into the breadboard sockets.
 * - Board/header/bench jumpers pair TubeGeometry solid-core runs with matte-black beveled
 *   DuPont connector housings:
 *   • Female terminals (breadboard, Uno): male DuPont boot with rigid tinned steel pin.
 *   • Male terminals (Raspberry Pi GPIO): female DuPont housing sleeved down over the gold pin
 *     flush against the header base with no protruding silver pin.
 */
export function buildManhattanWireMesh(
  spec: WireNetSpec,
  interactiveType: 'wire' | 'student_wire' = 'wire',
): WireMeshHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const crumbMats = getSharedCrumbMaterials();
  const startCoord = getSocketCoord(spec.fromSocketId);
  const endCoord = getSocketCoord(spec.toSocketId);
  const isBreadboardSolidJumper =
    spec.fromSocketId.startsWith('bb:') && spec.toSocketId.startsWith('bb:');

  let wireWaypoints: THREE.Vector3[];
  if (isBreadboardSolidJumper) {
    const startSocketTip = new THREE.Vector3(
      startCoord.pos.x,
      startCoord.pos.y - 0.025,
      startCoord.pos.z,
    );
    const endSocketTip = new THREE.Vector3(endCoord.pos.x, endCoord.pos.y - 0.025, endCoord.pos.z);

    if (spec.waypoints && spec.waypoints.length >= 2) {
      // Preserve A* obstacle-avoiding altitude while seating stripped tips cleanly into sockets
      wireWaypoints = [startSocketTip, ...spec.waypoints.map((p) => p.clone()), endSocketTip];
    } else {
      // Neat low-profile flat solid-core breadboard jumper lying tight against the board
      const flatY = Math.max(startCoord.pos.y, endCoord.pos.y) + 0.16 + (spec.lane % 4) * 0.055;
      wireWaypoints = [
        startSocketTip,
        new THREE.Vector3(startCoord.pos.x, flatY, startCoord.pos.z),
        new THREE.Vector3(endCoord.pos.x, flatY, startCoord.pos.z),
        new THREE.Vector3(endCoord.pos.x, flatY, endCoord.pos.z),
        endSocketTip,
      ];
    }
  } else {
    wireWaypoints = routeManhattanWaypoints(spec);
  }

  const solidWire = createBentSolidWire(wireWaypoints, spec.color, {
    radius: isBreadboardSolidJumper ? WIRE_RADIUS * 0.9 : WIRE_RADIUS,
    filletRadius: isBreadboardSolidJumper ? 0.072 : 0.078,
    radialSegments: 12,
    strippedEnds: isBreadboardSolidJumper,
    strippedLength: 0.14,
    metalMaterial: crumbMats.tinnedMetalLeads,
  });
  track(solidWire);

  const hitCurve = solidWire.curve;
  const totalLen = Math.max(0.5, solidWire.totalLength);

  // Pivot around source socket so clicking lifts the wire cleanly
  const group = new THREE.Group();
  group.position.copy(startCoord.pos);

  const wireInner = new THREE.Group();
  wireInner.position.set(-startCoord.pos.x, -startCoord.pos.y, -startCoord.pos.z);
  group.add(wireInner);

  wireInner.add(solidWire.group);

  const insulationMat = solidWire.insulationMat;
  const baseColor = insulationMat.color.clone();
  const hoverColor = baseColor.clone().lerp(new THREE.Color('#E2E8F0'), 0.22);
  const openColor = baseColor.clone().lerp(new THREE.Color('#C24844'), 0.35);

  // Authentic Vertical Matte-Black DuPont Connector Boots (Male Pin vs Female Sleeve)
  if (!isBreadboardSolidJumper) {
    const dupontHousingMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x15181f,
        roughness: 0.62,
        metalness: 0.04,
        clearcoat: 0.06,
        clearcoatRoughness: 0.55,
        envMapIntensity: 0.42,
      }),
    );
    const dupontRimMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x222732,
        roughness: 0.52,
        metalness: 0.06,
        clearcoat: 0.08,
        clearcoatRoughness: 0.48,
      }),
    );

    const pinGeo = track(new THREE.CylinderGeometry(0.025, 0.022, 0.16, 12));
    const maleHousingGeo = track(roundedBox(0.145, 0.31, 0.145, 0.018, 2));
    const femaleSleeveGeo = track(roundedBox(0.162, 0.46, 0.162, 0.018, 2));
    const gripCollarGeo = track(roundedBox(0.172, 0.055, 0.172, 0.014, 2));
    const neckGeo = track(new THREE.CylinderGeometry(WIRE_RADIUS * 1.15, 0.072, 0.08, 12));
    const crimpWinGeo = track(roundedBox(0.055, 0.09, 0.17, 0.01, 1));

    const addDuPontBoot = (coord: SocketCoord) => {
      const boot = new THREE.Group();
      const isMaleTarget = coord.type === 'male';

      if (isMaleTarget) {
        // Female DuPont socket: hide silver metal pin & slide black shell down over the gold male shaft
        // so it seats flush against the GPIO header shroud!
        const pinH = coord.malePinHeight ?? 0.44;
        boot.position.set(coord.pos.x, coord.pos.y - pinH, coord.pos.z);

        const sleeve = new THREE.Mesh(femaleSleeveGeo, dupontHousingMat);
        sleeve.position.y = 0.23;
        sleeve.castShadow = true;
        sleeve.receiveShadow = true;
        boot.add(sleeve);

        const crimp = new THREE.Mesh(crimpWinGeo, crumbMats.goldSolderPad);
        crimp.position.y = 0.32;
        crimp.castShadow = true;
        boot.add(crimp);

        const collar = new THREE.Mesh(gripCollarGeo, dupontRimMat);
        collar.position.y = 0.475;
        collar.castShadow = true;
        collar.receiveShadow = true;
        boot.add(collar);

        const neck = new THREE.Mesh(neckGeo, dupontHousingMat);
        neck.position.y = FEMALE_SLEEVE_HEIGHT - 0.02;
        neck.castShadow = true;
        boot.add(neck);
      } else {
        // Male DuPont plug for female sockets (breadboard holes, Arduino Uno female headers)
        boot.position.set(coord.pos.x, coord.pos.y, coord.pos.z);

        const pin = new THREE.Mesh(pinGeo, crumbMats.tinnedMetalLeads);
        pin.position.y = 0.03;
        pin.castShadow = true;
        boot.add(pin);

        const body = new THREE.Mesh(maleHousingGeo, dupontHousingMat);
        body.position.y = 0.225;
        body.castShadow = true;
        body.receiveShadow = true;
        boot.add(body);

        const crimp = new THREE.Mesh(crimpWinGeo, crumbMats.goldSolderPad);
        crimp.position.y = 0.22;
        crimp.castShadow = true;
        boot.add(crimp);

        const collar = new THREE.Mesh(gripCollarGeo, dupontRimMat);
        collar.position.y = 0.375;
        collar.castShadow = true;
        collar.receiveShadow = true;
        boot.add(collar);

        const neck = new THREE.Mesh(neckGeo, dupontHousingMat);
        neck.position.y = DUPONT_BOOT_HEIGHT - 0.02;
        neck.castShadow = true;
        boot.add(neck);
      }

      wireInner.add(boot);
    };

    addDuPontBoot(startCoord);
    addDuPontBoot(endCoord);
  }

  // Invisible raycast proxy tube for effortless clicking & probing
  const hitSegs = Math.max(12, Math.min(72, Math.round(totalLen * 8)));
  const hitGeo = track(new THREE.TubeGeometry(hitCurve, hitSegs, 0.125, 6, false));
  const hitMat = track(new THREE.MeshBasicMaterial({ visible: false }));
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.userData = {
    interactiveType,
    wireId: spec.id,
  };
  wireInner.add(hitMesh);

  let liftProgress = 0;
  let xrayActive = false;

  return {
    spec,
    group,
    hitMesh,
    curve: hitCurve,
    totalLength: totalLen,
    setXRayMode: (enabled: boolean) => {
      if (xrayActive === enabled) return;
      xrayActive = enabled;
      solidWire.setXRayMode(enabled);
    },
    updateVisualState: ({ hovered, disconnected, delta }) => {
      const targetLift = disconnected ? 1 : 0;
      liftProgress = THREE.MathUtils.damp(liftProgress, targetLift, 14, delta);

      group.position.y = startCoord.pos.y + liftProgress * 0.36;
      group.rotation.z = liftProgress * 0.055;

      insulationMat.emissiveIntensity = 0;
      if (hovered) {
        insulationMat.color.lerp(hoverColor, Math.min(1, delta * 18));
      } else if (disconnected) {
        insulationMat.color.lerp(openColor, Math.min(1, delta * 14));
      } else {
        insulationMat.color.lerp(baseColor, Math.min(1, delta * 14));
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Builds a crisp, CRUMB-style 90°-routed solid-core wire directly in chassis-local coordinates
 * routed along the left/right perimeter cable channels so wires ride rigidly with zero lag in Drive Mode
 * and never clip through the controller board, L298N heatsink, or front ultrasonic bracket.
 */
export function buildChassisLocalWireMesh(params: {
  fromLocal: THREE.Vector3;
  toLocal: THREE.Vector3;
  color: string;
  archHeight?: number;
  laneIndex?: number;
  xrayMode?: boolean;
}): {
  group: THREE.Group;
  curve: THREE.CurvePath<THREE.Vector3>;
  setXRayMode: (enabled: boolean) => void;
  dispose: () => void;
} {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const p0 = params.fromLocal.clone();
  const p3 = params.toLocal.clone();
  const lane = params.laneIndex ?? 0;
  const bootExitH = 0.22;

  const startExit = new THREE.Vector3(p0.x, p0.y + bootExitH, p0.z);
  const endExit = new THREE.Vector3(p3.x, p3.y + bootExitH, p3.z);

  const zMin = Math.min(p0.z, p3.z);
  const zMax = Math.max(p0.z, p3.z);
  const crossesL298NCore = (x1: number, x2: number, zVal: number) =>
    zVal > -2.02 && zVal < -1.16 && Math.min(x1, x2) < 0.56 && Math.max(x1, x2) > -0.56;
  const crossesBoardCore = (x1: number, x2: number, zVal: number) =>
    zVal > -0.68 && zVal < 2.12 && Math.min(x1, x2) < 0.88 && Math.max(x1, x2) > -0.88;

  const sideSign = p0.x + p3.x >= 0 ? 1 : -1;
  const channelX = sideSign * (1.26 + (lane % 4) * 0.055);
  const tierOffset = (lane % 5) * 0.044;

  // Base cruise altitude clears both pins and deck trim cleanly
  let cruiseY = Math.max(startExit.y, endExit.y, 1.32) + 0.08 + tierOffset;

  const distXZ = Math.hypot(p3.x - p0.x, p3.z - p0.z);
  const sameSideShort =
    distXZ < 1.15 &&
    !crossesL298NCore(p0.x, p3.x, (p0.z + p3.z) * 0.5) &&
    !crossesBoardCore(p0.x, p3.x, (p0.z + p3.z) * 0.5);

  const waypoints: THREE.Vector3[] = [startExit];

  if (sameSideShort) {
    waypoints.push(
      new THREE.Vector3(p0.x, cruiseY, p0.z),
      new THREE.Vector3(p3.x, cruiseY, p0.z),
      new THREE.Vector3(p3.x, cruiseY, p3.z),
    );
  } else {
    // Check if stepping horizontally at p0.z or p3.z crosses the tall L298N heatsink or board body
    if (crossesL298NCore(p0.x, channelX, p0.z) || crossesL298NCore(channelX, p3.x, p3.z)) {
      cruiseY = Math.max(cruiseY, 1.84 + (lane % 3) * 0.048);
    }
    if (crossesBoardCore(p0.x, channelX, p0.z) || crossesBoardCore(channelX, p3.x, p3.z)) {
      cruiseY = Math.max(cruiseY, 1.46 + (lane % 4) * 0.044);
    }
    // If both endpoints lie outside the chassis core along the same flank, keep profile low and sleek
    if (Math.abs(p0.x) > 0.85 && Math.abs(p3.x) > 0.85 && Math.sign(p0.x) === Math.sign(p3.x)) {
      cruiseY = Math.max(startExit.y, endExit.y, 1.24) + 0.06 + tierOffset;
    }
    const zRunStart = p0.z;
    const zRunEnd = p3.z;
    if (zMax - zMin < 0.06) {
      waypoints.push(
        new THREE.Vector3(p0.x, cruiseY, p0.z),
        new THREE.Vector3(p3.x, cruiseY, p3.z),
      );
    } else {
      waypoints.push(
        new THREE.Vector3(p0.x, cruiseY, zRunStart),
        new THREE.Vector3(channelX, cruiseY, zRunStart),
        new THREE.Vector3(channelX, cruiseY, zRunEnd),
        new THREE.Vector3(p3.x, cruiseY, zRunEnd),
      );
    }
  }
  waypoints.push(endExit);

  const solidWire = createBentSolidWire(waypoints, params.color, {
    radius: WIRE_RADIUS * 0.88,
    filletRadius: 0.055,
    radialSegments: 10,
    strippedEnds: false,
    xrayMode: Boolean(params.xrayMode),
  });
  track(solidWire);

  const group = new THREE.Group();
  group.add(solidWire.group);

  // Compact vertical beveled DuPont connector boots at both chassis-local ends
  const bootGeo = track(roundedBox(0.105, 0.19, 0.105, 0.018));
  const bootMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x161920,
      roughness: 0.6,
      metalness: 0.04,
      clearcoat: 0.06,
      clearcoatRoughness: 0.52,
    }),
  );
  [p0, p3].forEach((pt) => {
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(pt.x, pt.y + 0.09, pt.z);
    boot.castShadow = true;
    group.add(boot);
  });

  return {
    group,
    curve: solidWire.curve,
    setXRayMode: (enabled: boolean) => solidWire.setXRayMode(enabled),
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

