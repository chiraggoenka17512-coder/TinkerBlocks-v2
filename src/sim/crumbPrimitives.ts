import * as THREE from 'three';
import {
  createGoldSolderPadMaterial,
  createKnurledPlasticMaterial,
  createPcbSolderMaskMaterial,
  createTinnedMetalMaterial,
  createTinnedSolderPadMaterial,
  createWireInsulationMaterial,
} from './crumbMaterials';

// ============================================================================
// 1. createDipLegs — InstancedMesh of Shouldered, Tapered Tinned DIP Pins
// ============================================================================

export interface DipLegsOptions {
  /** Dual-inline row spacing along Z (default 0.762 cm = 3 breadboard holes across ravine) */
  rowSpacing?: number;
  /** Single-row SIP vs dual-inline DIP layout (default true = dual-inline) */
  dualInline?: boolean;
  /** Total pin height from bottom tip to top bend into IC package (default 0.34) */
  pinHeight?: number;
  /** Optional shared material override (defaults to CRUMB tinned metal leads) */
  material?: THREE.Material;
}

export interface DipLegsHandle {
  group: THREE.Group;
  instancedMesh: THREE.InstancedMesh;
  dispose: () => void;
}

/**
 * Builds an InstancedMesh of authentic shouldered, tapered tinned DIP/SIP leads.
 * Each pin features a wide upper mounting shoulder, chamfered taper neck, and narrow
 * breadboard-ready tip centered around X = 0, Z = 0 with bottom tips at Y = 0.
 */
export function createDipLegs(
  pinCount: number,
  pitch = 0.254,
  options: DipLegsOptions = {},
): DipLegsHandle {
  const {
    rowSpacing = 0.762,
    dualInline = true,
    pinHeight = 0.34,
    material: externalMat,
  } = options;

  const disposables: Array<{ dispose: () => void }> = [];
  const count = Math.max(1, Math.round(pinCount));

  // Build authentic shouldered + tapered DIP leg profile in XY, then extrude thinly in Z
  const shoulderW = 0.044; // half-width at top shoulder (total ~0.088)
  const tipW = 0.018; // half-width at bottom breadboard prong (total ~0.036)
  const shoulderY = pinHeight * 0.56;
  const taperY = pinHeight * 0.44;
  const tipPointY = pinHeight * 0.08;

  const shape = new THREE.Shape();
  shape.moveTo(-shoulderW, pinHeight);
  shape.lineTo(shoulderW, pinHeight);
  shape.lineTo(shoulderW, shoulderY);
  shape.lineTo(tipW, taperY);
  shape.lineTo(tipW, tipPointY);
  shape.lineTo(tipW * 0.55, 0);
  shape.lineTo(-tipW * 0.55, 0);
  shape.lineTo(-tipW, tipPointY);
  shape.lineTo(-tipW, taperY);
  shape.lineTo(-shoulderW, shoulderY);
  shape.closePath();

  const legGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 1,
  });
  legGeo.translate(0, 0, -0.012);
  disposables.push(legGeo);

  const legMat = externalMat ?? createTinnedMetalMaterial();
  if (!externalMat) disposables.push(legMat);

  const instancedMesh = new THREE.InstancedMesh(legGeo, legMat, count);
  instancedMesh.castShadow = true;
  instancedMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  if (dualInline && count >= 2) {
    const perSide = Math.ceil(count / 2);
    const halfSpan = ((perSide - 1) * pitch) / 2;
    let idx = 0;
    // Bottom row (+Z) then top row (-Z)
    for (let side = 0; side < 2; side++) {
      const zSign = side === 0 ? 1 : -1;
      for (let c = 0; c < perSide && idx < count; c++) {
        dummy.position.set(-halfSpan + c * pitch, 0, zSign * (rowSpacing * 0.5));
        dummy.rotation.set(zSign * -0.04, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        instancedMesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
  } else {
    const halfSpan = ((count - 1) * pitch) / 2;
    for (let i = 0; i < count; i++) {
      dummy.position.set(-halfSpan + i * pitch, 0, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      instancedMesh.setMatrixAt(i, dummy.matrix);
    }
  }

  instancedMesh.instanceMatrix.needsUpdate = true;
  instancedMesh.computeBoundingSphere();

  const group = new THREE.Group();
  group.add(instancedMesh);

  return {
    group,
    instancedMesh,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// ============================================================================
// 2. createPcbBoard — Beveled PCB with Copper Traces, Mounting Pads & Silkscreen
// ============================================================================

export interface PcbSilkscreenHelpers {
  /** Converts board-local world coordinates (x in -w/2..w/2, z in -h/2..h/2) to canvas px */
  toPx: (wx: number, wz: number) => [number, number];
  /** Draws a raised copper trace underneath the solder mask */
  drawTrace: (points: Array<[number, number]>, widthWorld?: number) => void;
  /** Draws an exposed gold/tinned solder pad or through-hole via */
  drawPad: (wx: number, wz: number, outerR: number, drillR?: number) => void;
  /** Draws crisp screen-printed white silkscreen text */
  drawLabel: (
    text: string,
    wx: number,
    wz: number,
    sizeWorld: number,
    opts?: { color?: string; align?: CanvasTextAlign; rotate?: number },
  ) => void;
}

export type PcbSilkscreenDrawer = (
  ctx: CanvasRenderingContext2D,
  pxW: number,
  pxH: number,
  helpers: PcbSilkscreenHelpers,
) => void;

export interface PcbBoardOptions {
  thickness?: number;
  cornerRadius?: number;
  bevelSize?: number;
  /** Mounting hole coordinates in board-local XZ; defaults to 4 symmetric corner holes */
  mountingHoles?: Array<[number, number]>;
  /** Use ENIG gold rings instead of tinned HASL rings on mounting pads */
  goldFinish?: boolean;
  /** Canvas pixel resolution along the longest axis (default 1024) */
  textureResolution?: number;
  maxAnisotropy?: number;
}

export interface PcbBoardHandle {
  group: THREE.Group;
  boardMesh: THREE.Mesh;
  topMaterial: THREE.MeshPhysicalMaterial;
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Builds a beveled FR-4 PCB with synchronized procedural copper traces, glossy tinned/gold
 * mounting holes & pads, clearcoat 0.5 solder mask, and crisp HTML5 Canvas silkscreen.
 * Centered at X=0, Z=0 with bottom at Y=0 and top surface at Y=thickness.
 */
export function createPcbBoard(
  w: number,
  h: number,
  color: THREE.ColorRepresentation = '#145A38',
  silkscreenDrawer?: PcbSilkscreenDrawer,
  options: PcbBoardOptions = {},
): PcbBoardHandle {
  const {
    thickness = 0.16,
    cornerRadius = Math.min(0.12, Math.min(w, h) * 0.08),
    bevelSize = 0.016,
    goldFinish = true,
    textureResolution = 1024,
    maxAnisotropy = 8,
  } = options;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };

  const baseColor = new THREE.Color(color);
  const traceColor = baseColor.clone().offsetHSL(0, 0.04, 0.075);
  const padHex = goldFinish ? '#E2B857' : '#D8E0E8';

  const aspect = w / Math.max(0.1, h);
  const pxW = aspect >= 1 ? textureResolution : Math.max(256, Math.round(textureResolution * aspect));
  const pxH = aspect >= 1 ? Math.max(256, Math.round(textureResolution / aspect)) : textureResolution;
  const pxPerUnitX = pxW / w;
  const pxPerUnitZ = pxH / h;
  const pxPerUnit = (pxPerUnitX + pxPerUnitZ) * 0.5;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = pxW;
  albedoCanvas.height = pxH;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = pxW;
  roughCanvas.height = pxH;
  const rCtx = roughCanvas.getContext('2d')!;

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = pxW;
  metalCanvas.height = pxH;
  const mCtx = metalCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = pxW;
  bumpCanvas.height = pxH;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base solder mask fill
  aCtx.fillStyle = `#${baseColor.getHexString()}`;
  aCtx.fillRect(0, 0, pxW, pxH);
  rCtx.fillStyle = '#7A7A7A'; // ~0.48 satin solder mask
  rCtx.fillRect(0, 0, pxW, pxH);
  mCtx.fillStyle = '#080808'; // non-metallic resin
  mCtx.fillRect(0, 0, pxW, pxH);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, pxW, pxH);

  // Subtle FR-4 fiberglass micro-weave
  aCtx.fillStyle = 'rgba(255,255,255,0.022)';
  for (let y = 0; y < pxH; y += 8) {
    aCtx.fillRect(0, y, pxW, 1);
  }
  for (let x = 0; x < pxW; x += 8) {
    aCtx.fillRect(x, 0, 1, pxH);
  }

  // White silkscreen perimeter border
  const insetPx = Math.max(10, Math.round(pxPerUnit * 0.08));
  aCtx.strokeStyle = 'rgba(241, 245, 249, 0.42)';
  aCtx.lineWidth = Math.max(2, pxPerUnit * 0.014);
  aCtx.strokeRect(insetPx, insetPx, pxW - insetPx * 2, pxH - insetPx * 2);

  const toPx = (wx: number, wz: number): [number, number] => [
    ((wx + w / 2) / w) * pxW,
    ((wz + h / 2) / h) * pxH,
  ];

  const drawTrace = (points: Array<[number, number]>, widthWorld = 0.045) => {
    if (points.length < 2) return;
    const lw = Math.max(2, widthWorld * pxPerUnit);
    const traceHex = `#${traceColor.getHexString()}`;
    const strokePath = (ctx: CanvasRenderingContext2D, stroke: string, widthPx: number) => {
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = widthPx;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      points.forEach(([wx, wz], i) => {
        const [px, py] = toPx(wx, wz);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    };
    strokePath(aCtx, traceHex, lw);
    strokePath(bCtx, '#A8A8A8', lw);
    strokePath(rCtx, '#6A6A6A', lw);
  };

  const drawPad = (wx: number, wz: number, outerR: number, drillR = outerR * 0.48) => {
    const [px, py] = toPx(wx, wz);
    const rOut = Math.max(3, outerR * pxPerUnit);
    const rIn = Math.max(1.5, drillR * pxPerUnit);

    // Metallic pad ring
    aCtx.fillStyle = padHex;
    aCtx.beginPath();
    aCtx.arc(px, py, rOut, 0, Math.PI * 2);
    aCtx.fill();

    rCtx.fillStyle = '#2A2A2A'; // glossy ~0.16 solder pad
    rCtx.beginPath();
    rCtx.arc(px, py, rOut, 0, Math.PI * 2);
    rCtx.fill();

    mCtx.fillStyle = '#F2F2F2'; // high metalness ~0.95
    mCtx.beginPath();
    mCtx.arc(px, py, rOut, 0, Math.PI * 2);
    mCtx.fill();

    bCtx.fillStyle = '#C8C8C8';
    bCtx.beginPath();
    bCtx.arc(px, py, rOut, 0, Math.PI * 2);
    bCtx.fill();

    if (drillR > 0.001) {
      aCtx.fillStyle = '#090D12';
      aCtx.beginPath();
      aCtx.arc(px, py, rIn, 0, Math.PI * 2);
      aCtx.fill();

      mCtx.fillStyle = '#000000';
      mCtx.beginPath();
      mCtx.arc(px, py, rIn, 0, Math.PI * 2);
      mCtx.fill();

      rCtx.fillStyle = '#E8E8E8';
      rCtx.beginPath();
      rCtx.arc(px, py, rIn, 0, Math.PI * 2);
      rCtx.fill();

      bCtx.fillStyle = '#242424';
      bCtx.beginPath();
      bCtx.arc(px, py, rIn, 0, Math.PI * 2);
      bCtx.fill();
    }
  };

  const drawLabel = (
    text: string,
    wx: number,
    wz: number,
    sizeWorld: number,
    opts?: { color?: string; align?: CanvasTextAlign; rotate?: number },
  ) => {
    const [px, py] = toPx(wx, wz);
    const fontSize = Math.max(10, Math.round(sizeWorld * pxPerUnit));
    aCtx.save();
    aCtx.translate(px, py);
    if (opts?.rotate) aCtx.rotate(opts.rotate);
    aCtx.fillStyle = opts?.color ?? '#F1F5F9';
    aCtx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    aCtx.textAlign = opts?.align ?? 'center';
    aCtx.textBaseline = 'middle';
    aCtx.fillText(text, 0, 0);
    aCtx.restore();
  };

  // Default 4 corner mounting holes
  const holeInset = Math.min(0.24, Math.min(w, h) * 0.14);
  const mountingHoles: Array<[number, number]> =
    options.mountingHoles ?? [
      [-w / 2 + holeInset, -h / 2 + holeInset],
      [w / 2 - holeInset, -h / 2 + holeInset],
      [-w / 2 + holeInset, h / 2 - holeInset],
      [w / 2 - holeInset, h / 2 - holeInset],
    ];

  // Subtle decorative background routing traces if caller draws custom silkscreen on top
  drawTrace(
    [
      [-w * 0.36, -h * 0.25],
      [-w * 0.14, -h * 0.25],
      [-w * 0.06, -h * 0.15],
      [w * 0.22, -h * 0.15],
    ],
    0.036,
  );
  drawTrace(
    [
      [-w * 0.34, h * 0.22],
      [w * 0.08, h * 0.22],
      [w * 0.18, h * 0.12],
      [w * 0.36, h * 0.12],
    ],
    0.036,
  );

  for (const [hx, hz] of mountingHoles) {
    drawPad(hx, hz, 0.11, 0.058);
  }

  if (silkscreenDrawer) {
    silkscreenDrawer(aCtx, pxW, pxH, { toPx, drawTrace, drawPad, drawLabel });
  }

  const makeTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = track(new THREE.CanvasTexture(canvas));
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  const albedoMap = makeTex(albedoCanvas, true);
  const roughnessMap = makeTex(roughCanvas, false);
  const metalnessMap = makeTex(metalCanvas, false);
  const bumpMap = makeTex(bumpCanvas, false);

  // Beveled ExtrudeGeometry PCB body with normalized planar UVs
  const hw = w / 2 - bevelSize;
  const hd = h / 2 - bevelSize;
  const r = Math.min(cornerRadius, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hd - r);
  shape.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hd);
  shape.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hd + r);
  shape.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);

  const boardGeo = track(
    new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.015, thickness - bevelSize * 2),
      bevelEnabled: true,
      bevelThickness: bevelSize,
      bevelSize,
      bevelSegments: 2,
      curveSegments: 10,
    }),
  );
  boardGeo.rotateX(-Math.PI / 2);
  boardGeo.translate(0, bevelSize, 0);

  const posAttr = boardGeo.attributes.position;
  const uvAttr = boardGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    uvAttr.setXY(i, (vx + w / 2) / w, 1 - (vz + h / 2) / h);
  }
  uvAttr.needsUpdate = true;

  const topMaterial = track(
    createPcbSolderMaskMaterial(0xffffff, null, {
      map: albedoMap,
      roughnessMap,
      metalnessMap,
      bumpMap,
      bumpScale: 0.012,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.22,
    }),
  );

  const edgeColor = baseColor.clone().multiplyScalar(0.55);
  const sideMaterial = track(
    createPcbSolderMaskMaterial(edgeColor, null, {
      roughness: 0.74,
      clearcoat: 0.12,
    }),
  );

  const boardMesh = new THREE.Mesh(boardGeo, [topMaterial, sideMaterial]);
  boardMesh.castShadow = true;
  boardMesh.receiveShadow = true;

  const group = new THREE.Group();
  group.add(boardMesh);

  // Subtle physical raised metallic mounting eyelets on corners
  if (mountingHoles.length > 0) {
    const eyeletGeo = track(new THREE.TorusGeometry(0.082, 0.018, 8, 18));
    eyeletGeo.rotateX(Math.PI / 2);
    const eyeletMat = track(
      goldFinish ? createGoldSolderPadMaterial() : createTinnedSolderPadMaterial(),
    );
    const eyelets = new THREE.InstancedMesh(eyeletGeo, eyeletMat, mountingHoles.length);
    const dummy = new THREE.Object3D();
    mountingHoles.forEach(([hx, hz], idx) => {
      dummy.position.set(hx, thickness + 0.004, hz);
      dummy.updateMatrix();
      eyelets.setMatrixAt(idx, dummy.matrix);
    });
    eyelets.instanceMatrix.needsUpdate = true;
    eyelets.computeBoundingSphere();
    group.add(eyelets);
  }

  return {
    group,
    boardMesh,
    topMaterial,
    albedoMap,
    roughnessMap,
    metalnessMap,
    bumpMap,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// ============================================================================
// 3. createBentSolidWire — Neat 90°-Routed Solid-Core Jumper Wire (TubeGeometry)
// ============================================================================

export interface BentSolidWireOptions {
  /** Insulated jacket radius (default 0.052 = 22 AWG solid-core breadboard jumper) */
  radius?: number;
  /** Tight fillet corner bend radius at each 90° turn (default 0.075) */
  filletRadius?: number;
  /** Radial cylinder smoothness for TubeGeometry (default 12) */
  radialSegments?: number;
  /** Include exposed stripped tinned-copper vertical pins plunging into both endpoints (default true) */
  strippedEnds?: boolean;
  /** Length of exposed tinned-copper vertical lead tip at each end (default 0.14) */
  strippedLength?: number;
  /** Optional shared insulation material override */
  insulationMaterial?: THREE.MeshPhysicalMaterial;
  /** Optional shared tinned lead material override */
  metalMaterial?: THREE.Material;
  /** Initial X-ray translucency */
  xrayMode?: boolean;
}

export interface BentSolidWireHandle {
  group: THREE.Group;
  wireMesh: THREE.Mesh;
  insulationMat: THREE.MeshPhysicalMaterial;
  curve: THREE.CurvePath<THREE.Vector3>;
  totalLength: number;
  setXRayMode: (enabled: boolean) => void;
  dispose: () => void;
}

/**
 * Gently calibrates bright wire colors into authentic satin-PVC 22 AWG jumper insulation shades.
 */
function calibrateWireColor(color: THREE.ColorRepresentation): THREE.Color {
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const tunedS = hsl.s > 0.62 ? 0.56 + (hsl.s - 0.62) * 0.22 : hsl.s;
  const tunedL = hsl.l > 0.52 ? 0.48 + (hsl.l - 0.52) * 0.34 : hsl.l;
  c.setHSL(hsl.h, tunedS, tunedL);
  return c;
}

/**
 * Builds a clean CurvePath of straight LineCurve3 runs joined by tight QuadraticBezierCurve3
 * fillets at every bend so solid-core breadboard wires sit crisp and flat with realistic bends.
 */
export function buildSolidWireCurvePath(
  rawPoints: THREE.Vector3[],
  filletRadius = 0.075,
): THREE.CurvePath<THREE.Vector3> {
  // 1. Deduplicate near-identical consecutive points
  const pts: THREE.Vector3[] = [];
  for (const p of rawPoints) {
    if (pts.length === 0 || p.distanceToSquared(pts[pts.length - 1]) > 0.000025) {
      pts.push(p.clone());
    }
  }

  // 2. Remove strictly collinear intermediate points so TubeGeometry has zero kinks
  const clean: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (i === 0 || i === pts.length - 1) {
      clean.push(pts[i]);
      continue;
    }
    const prev = clean[clean.length - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const d1 = new THREE.Vector3().subVectors(curr, prev);
    const d2 = new THREE.Vector3().subVectors(next, curr);
    const l1 = d1.length();
    const l2 = d2.length();
    if (l1 < 0.003 || l2 < 0.003) continue;
    d1.divideScalar(l1);
    d2.divideScalar(l2);
    if (d1.dot(d2) > 0.997) continue;
    clean.push(curr);
  }

  const path = new THREE.CurvePath<THREE.Vector3>();
  if (clean.length < 2) {
    const a = clean[0] ?? new THREE.Vector3();
    path.add(new THREE.LineCurve3(a, a.clone().add(new THREE.Vector3(0, 0.01, 0))));
    return path;
  }

  if (clean.length === 2) {
    path.add(new THREE.LineCurve3(clean[0], clean[1]));
    return path;
  }

  let cursor = clean[0].clone();
  for (let i = 1; i < clean.length - 1; i++) {
    const curr = clean[i];
    const next = clean[i + 1];
    const vIn = new THREE.Vector3().subVectors(curr, cursor);
    const vOut = new THREE.Vector3().subVectors(next, curr);
    const lenIn = vIn.length();
    const lenOut = vOut.length();
    if (lenIn < 0.004 || lenOut < 0.004) continue;

    const dirIn = vIn.clone().divideScalar(lenIn);
    const dirOut = vOut.clone().divideScalar(lenOut);
    const r = Math.min(filletRadius, lenIn * 0.42, lenOut * 0.42);

    const pEnter = curr.clone().addScaledVector(dirIn, -r);
    const pExit = curr.clone().addScaledVector(dirOut, r);

    if (cursor.distanceTo(pEnter) > 0.003) {
      path.add(new THREE.LineCurve3(cursor.clone(), pEnter));
    }
    path.add(new THREE.QuadraticBezierCurve3(pEnter, curr.clone(), pExit));
    cursor = pExit;
  }

  const last = clean[clean.length - 1];
  if (cursor.distanceTo(last) > 0.003) {
    path.add(new THREE.LineCurve3(cursor, last));
  }

  return path;
}

/**
 * Builds a neat 90°-routed solid-core breadboard jumper wire using TubeGeometry along a
 * tight-fillet CurvePath, optionally terminated with stripped tinned-copper vertical leads
 * and bevelled insulation cut-shoulders matching CRUMB hardware fidelity.
 */
export function createBentSolidWire(
  points: THREE.Vector3[],
  color: THREE.ColorRepresentation,
  options: BentSolidWireOptions = {},
): BentSolidWireHandle {
  const {
    radius = 0.052,
    filletRadius = 0.075,
    radialSegments = 12,
    strippedEnds = true,
    strippedLength = 0.14,
    insulationMaterial: externalInsMat,
    metalMaterial: externalMetalMat,
    xrayMode = false,
  } = options;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };

  // Clone points and optionally trim vertical stripped tips off the insulation jacket path
  // so bare tinned copper cleanly enters the breadboard sockets!
  const jacketPts = points.map((p) => p.clone());
  let startPinTop: THREE.Vector3 | null = null;
  let endPinTop: THREE.Vector3 | null = null;

  if (strippedEnds && jacketPts.length >= 2) {
    const p0 = jacketPts[0];
    const p1 = jacketPts[1];
    const d0 = p0.distanceTo(p1);
    if (d0 > strippedLength + 0.025) {
      const trim0 = p0.clone().lerp(p1, strippedLength / d0);
      startPinTop = trim0.clone();
      jacketPts[0] = trim0;
    }

    const pn = jacketPts[jacketPts.length - 1];
    const pnPrev = jacketPts[jacketPts.length - 2];
    const dn = pn.distanceTo(pnPrev);
    if (dn > strippedLength + 0.025) {
      const trimN = pn.clone().lerp(pnPrev, strippedLength / dn);
      endPinTop = trimN.clone();
      jacketPts[jacketPts.length - 1] = trimN;
    }
  }

  const curve = buildSolidWireCurvePath(jacketPts, filletRadius);
  const totalLength = Math.max(0.15, curve.getLength());
  const tubularSegments = Math.max(16, Math.min(180, Math.round(totalLength * 18)));

  const tubeGeo = track(
    new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false),
  );

  const insulationMat =
    externalInsMat ??
    track(
      createWireInsulationMaterial(calibrateWireColor(color), {
        transparent: xrayMode,
        opacity: xrayMode ? 0.24 : 1.0,
        depthWrite: !xrayMode,
      }),
    );

  const wireMesh = new THREE.Mesh(tubeGeo, insulationMat);
  wireMesh.castShadow = true;
  wireMesh.receiveShadow = true;

  const group = new THREE.Group();
  group.add(wireMesh);

  // Add crisp end-caps on the insulation jacket + exposed tinned-copper stripped leads
  const capGeo = track(new THREE.SphereGeometry(radius * 0.98, 10, 8));
  const firstPt = jacketPts[0];
  const lastPt = jacketPts[jacketPts.length - 1];
  if (firstPt && lastPt) {
    const capStart = new THREE.Mesh(capGeo, insulationMat);
    capStart.position.copy(firstPt);
    const capEnd = new THREE.Mesh(capGeo, insulationMat);
    capEnd.position.copy(lastPt);
    group.add(capStart, capEnd);
  }

  if (strippedEnds && points.length >= 2) {
    const leadMat = externalMetalMat ?? track(createTinnedMetalMaterial());
    const leadRadius = Math.max(0.02, radius * 0.44);
    const up = new THREE.Vector3(0, 1, 0);

    const addStrippedTip = (tipBase: THREE.Vector3, jacketStart: THREE.Vector3) => {
      const dir = new THREE.Vector3().subVectors(jacketStart, tipBase);
      const len = dir.length();
      if (len < 0.005) return;
      const pinGeo = track(
        new THREE.CylinderGeometry(leadRadius, leadRadius * 0.88, len + 0.03, 10),
      );
      const pinMesh = new THREE.Mesh(pinGeo, leadMat);
      pinMesh.position.addVectors(tipBase, jacketStart).multiplyScalar(0.5);
      pinMesh.quaternion.setFromUnitVectors(up, dir.divideScalar(len));
      pinMesh.castShadow = true;
      group.add(pinMesh);
    };

    if (startPinTop) addStrippedTip(points[0], startPinTop);
    if (endPinTop) addStrippedTip(points[points.length - 1], endPinTop);
  }

  return {
    group,
    wireMesh,
    insulationMat,
    curve,
    totalLength,
    setXRayMode: (enabled: boolean) => {
      insulationMat.transparent = enabled;
      insulationMat.opacity = enabled ? 0.24 : 1.0;
      insulationMat.depthWrite = !enabled;
      insulationMat.needsUpdate = true;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// ============================================================================
// 4. createKnurledKnob — Fluted/Knurled Shaft & Dial Geometry
// ============================================================================

export interface KnurledKnobOptions {
  /** Number of fluted ribs around the knob perimeter (default 20) */
  fluteCount?: number;
  /** Depth of each flute groove as fraction of radius (default 0.085) */
  fluteDepth?: number;
  /** Base polymer color (default #232730 charcoal) */
  color?: THREE.ColorRepresentation;
  /** Indicator pointer stripe color on top crown (default #F8FAFC) */
  indicatorColor?: THREE.ColorRepresentation;
  /** Include metallic aluminum top inlay cap (default true) */
  metallicCap?: boolean;
  /** Optional material override for the knurled body */
  material?: THREE.Material;
}

export interface KnurledKnobHandle {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  dispose: () => void;
}

/**
 * Builds a tactile fluted/knurled shaft & dial knob with beveled crown, optional brushed
 * metal inlay cap, and crisp pointer indicator notch centered at X=0, Z=0 with base at Y=0.
 */
export function createKnurledKnob(
  radius = 0.28,
  height = 0.56,
  options: KnurledKnobOptions = {},
): KnurledKnobHandle {
  const {
    fluteCount = 20,
    fluteDepth = 0.085,
    color = 0x232730,
    indicatorColor = 0xf8fafc,
    metallicCap = true,
    material: externalMat,
  } = options;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };

  const bevel = Math.min(radius * 0.14, height * 0.12, 0.036);
  const baseR = Math.max(0.04, radius - bevel * 0.65);
  const groove = baseR * fluteDepth;
  const totalSteps = fluteCount * 4;

  const shape = new THREE.Shape();
  for (let i = 0; i <= totalSteps; i++) {
    const t = (i / totalSteps) * Math.PI * 2;
    // Crisp trapezoidal/sinusoidal knurl fluting
    const wave = Math.sin(t * fluteCount);
    const ridge = Math.sign(wave) * Math.pow(Math.abs(wave), 0.72);
    const r = baseR + ridge * groove;
    const x = Math.cos(t) * r;
    const y = Math.sin(t) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const extrudeDepth = Math.max(0.04, height - bevel * 2);
  const knobGeo = track(
    new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel * 0.7,
      bevelSegments: 2,
    }),
  );
  knobGeo.rotateX(-Math.PI / 2);
  knobGeo.translate(0, bevel, 0);

  const bodyMat = externalMat ?? track(createKnurledPlasticMaterial(undefined, { color }));
  const bodyMesh = new THREE.Mesh(knobGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;

  const group = new THREE.Group();
  group.add(bodyMesh);

  // Tapered bottom skirt flange so the knob seats visually against potentiometer bushings
  const skirtGeo = track(
    new THREE.CylinderGeometry(radius * 1.06, radius * 1.14, Math.min(0.08, height * 0.16), 24),
  );
  const skirtMesh = new THREE.Mesh(skirtGeo, bodyMat);
  skirtMesh.position.y = Math.min(0.04, height * 0.08);
  skirtMesh.castShadow = true;
  group.add(skirtMesh);

  if (metallicCap) {
    const capGeo = track(new THREE.CylinderGeometry(radius * 0.74, radius * 0.76, 0.018, 24));
    const capMat = track(
      createTinnedMetalMaterial(undefined, {
        color: 0xcbd5e1,
        metalness: 0.9,
        roughness: 0.26,
      }),
    );
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.position.y = height + 0.008;
    group.add(capMesh);
  }

  // Crisp pointer indicator groove along -Z on the top crown
  const indW = Math.max(0.028, radius * 0.16);
  const indL = radius * 0.68;
  const indGeo = track(new THREE.BoxGeometry(indW, 0.022, indL));
  const indMat = track(
    new THREE.MeshStandardMaterial({
      color: indicatorColor,
      roughness: 0.35,
      metalness: 0.05,
    }),
  );
  const indMesh = new THREE.Mesh(indGeo, indMat);
  indMesh.position.set(0, height + 0.018, -radius * 0.34);
  group.add(indMesh);

  return {
    group,
    bodyMesh,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// ============================================================================
// 5. createDotMatrixDisplay — Crisp Backlit LCD / 5×7 Dot-Matrix / 7-Seg Canvas
// ============================================================================

export type DotMatrixDisplayTheme = 'green' | 'blue' | 'amber' | 'red' | 'oled_cyan' | 'oled_white';

export interface DotMatrixDisplayOptions {
  /** Pixel resolution per character cell (default 32×44) */
  cellPxW?: number;
  cellPxH?: number;
  maxAnisotropy?: number;
}

export interface DotMatrixDisplayHandle {
  texture: THREE.CanvasTexture;
  material: THREE.MeshPhysicalMaterial;
  canvas: HTMLCanvasElement;
  /** Draws text lines (e.g. ["TinkerBlocks", "Temp: 24.5C"]) on the 5×7 dot matrix */
  drawText: (lines: string[], powered?: boolean) => void;
  /** Toggles display backlight power without changing text buffer */
  setPowered: (powered: boolean) => void;
  dispose: () => void;
}

// Compact 5×7 uppercase + digit + symbol bitmap font for authentic HD44780 LCD crispness
const FONT_5X7: Record<string, string[]> = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '%': ['11001', '11010', '00100', '00100', '01011', '10011', '00000'],
  '/': ['00001', '00010', '00100', '00100', '01000', '10000', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '?': ['01110', '10001', '00010', '00100', '00100', '00000', '00100'],
};

const DISPLAY_THEMES: Record<
  DotMatrixDisplayTheme,
  {
    bgOn: string;
    bgOff: string;
    ghostDot: string;
    activeDot: string;
    emissiveHex: number;
    emissiveOn: number;
  }
> = {
  green: {
    bgOn: '#8AB83E',
    bgOff: '#44572B',
    ghostDot: 'rgba(20, 44, 12, 0.14)',
    activeDot: '#102408',
    emissiveHex: 0x7cb528,
    emissiveOn: 0.42,
  },
  blue: {
    bgOn: '#1554A8',
    bgOff: '#0E2444',
    ghostDot: 'rgba(186, 230, 253, 0.11)',
    activeDot: '#E0F2FE',
    emissiveHex: 0x2563eb,
    emissiveOn: 0.55,
  },
  amber: {
    bgOn: '#291708',
    bgOff: '#170E07',
    ghostDot: 'rgba(245, 158, 11, 0.08)',
    activeDot: '#FBBF24',
    emissiveHex: 0xf59e0b,
    emissiveOn: 0.85,
  },
  red: {
    bgOn: '#240B0E',
    bgOff: '#14090A',
    ghostDot: 'rgba(248, 113, 113, 0.08)',
    activeDot: '#FF3B4E',
    emissiveHex: 0xef4444,
    emissiveOn: 0.9,
  },
  oled_cyan: {
    bgOn: '#05080E',
    bgOff: '#05070B',
    ghostDot: 'rgba(56, 189, 248, 0.04)',
    activeDot: '#38BDF8',
    emissiveHex: 0x38bdf8,
    emissiveOn: 0.95,
  },
  oled_white: {
    bgOn: '#06080C',
    bgOff: '#05070A',
    ghostDot: 'rgba(241, 245, 249, 0.04)',
    activeDot: '#F8FAFC',
    emissiveHex: 0xf1f5f9,
    emissiveOn: 0.92,
  },
};

/**
 * Generates a crisp backlit HD44780 / OLED 5×7 dot-matrix display CanvasTexture & glass
 * MeshPhysicalMaterial with authentic ghost pixel cells, soft backlight vignette, and live updates.
 */
export function createDotMatrixDisplay(
  cols = 16,
  rows = 2,
  color: DotMatrixDisplayTheme = 'green',
  options: DotMatrixDisplayOptions = {},
): DotMatrixDisplayHandle {
  const cellPxW = options.cellPxW ?? 34;
  const cellPxH = options.cellPxH ?? 48;
  const maxAnisotropy = options.maxAnisotropy ?? 8;
  const theme = DISPLAY_THEMES[color] ?? DISPLAY_THEMES.green;

  const padX = 22;
  const padY = 18;
  const gapX = 6;
  const gapY = 10;

  const canvasW = padX * 2 + cols * cellPxW + Math.max(0, cols - 1) * gapX;
  const canvasH = padY * 2 + rows * cellPxH + Math.max(0, rows - 1) * gapY;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = maxAnisotropy;

  const material = new THREE.MeshPhysicalMaterial({
    map: texture,
    emissiveMap: texture,
    emissive: new THREE.Color(theme.emissiveHex),
    emissiveIntensity: theme.emissiveOn,
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.85,
  });

  let lastLines: string[] = Array.from({ length: rows }, () => '');
  let lastPowered = true;

  const renderCanvas = (lines: string[], powered: boolean) => {
    lastLines = lines;
    lastPowered = powered;

    ctx.fillStyle = powered ? theme.bgOn : theme.bgOff;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Soft glass edge shadow vignette
    const grad = ctx.createRadialGradient(
      canvasW * 0.5,
      canvasH * 0.5,
      Math.min(canvasW, canvasH) * 0.15,
      canvasW * 0.5,
      canvasH * 0.5,
      Math.max(canvasW, canvasH) * 0.65,
    );
    grad.addColorStop(0, 'rgba(255,255,255,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasW, canvasH);

    const dotStepX = cellPxW / 5;
    const dotStepY = cellPxH / 7;
    const dotW = Math.max(2, dotStepX - 1.5);
    const dotH = Math.max(2, dotStepY - 1.5);

    for (let r = 0; r < rows; r++) {
      const lineStr = (lines[r] ?? '').toUpperCase();
      const cy0 = padY + r * (cellPxH + gapY);
      for (let c = 0; c < cols; c++) {
        const ch = lineStr[c] ?? ' ';
        const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
        const cx0 = padX + c * (cellPxW + gapX);

        for (let py = 0; py < 7; py++) {
          const rowBits = glyph[py];
          for (let px = 0; px < 5; px++) {
            const lit = powered && rowBits[px] === '1';
            ctx.fillStyle = lit ? theme.activeDot : theme.ghostDot;
            ctx.fillRect(cx0 + px * dotStepX, cy0 + py * dotStepY, dotW, dotH);
          }
        }
      }
    }

    material.emissiveIntensity = powered ? theme.emissiveOn : 0.02;
    texture.needsUpdate = true;
  };

  renderCanvas(lastLines, true);

  return {
    texture,
    material,
    canvas,
    drawText: (lines, powered = true) => renderCanvas(lines, powered),
    setPowered: (powered) => renderCanvas(lastLines, powered),
    dispose: () => {
      texture.dispose();
      material.dispose();
    },
  };
}
