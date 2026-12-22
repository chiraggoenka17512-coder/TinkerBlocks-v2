import * as THREE from 'three';
import {
  BB_D,
  BB_LEFT_X,
  BB_LOCAL_Z,
  BB_POS,
  BB_ROWS,
  BB_TOP_Y,
  bbColLocalX,
  bbRailColForIndex,
  getBbCols,
  getBbRailHoleCount,
  getBbWidth,
  PITCH,
  type BreadboardRail,
  type BreadboardRow,
} from './socketRegistry';
import {
  createFemaleSocketCollarGeometry,
  createStippleMaps,
  roundedBox,
} from './pcbDetailKit';
import { createContactShadowTexture } from './workbenchScene';

export interface BreadboardModelHandle {
  group: THREE.Group;
  rayTargets: THREE.Object3D[];
  dispose: () => void;
  setRowHighlightState: (params: {
    validRows: BreadboardRow[];
    activeRows: BreadboardRow[];
    hoveredStrip?: { col: number; half: 'top' | 'bottom' } | null;
    powerRailHighlight?: BreadboardRail | null;
    snapPinPositions?: THREE.Vector3[];
  }) => void;
}

/**
 * Generates crisp off-white micro-grained ABS breadboard top-face texture scaled to bbCols
 * with high-contrast red/blue power rail stripes, row letters (a-j), and column numbers (1..bbCols).
 */
function createBreadboardTopTexture(maxAnisotropy: number, bbCols: number): THREE.CanvasTexture {
  const bbWidth = getBbWidth(bbCols);
  const TEX_W = Math.min(4096, Math.round((bbWidth / 8.4) * 2048));
  const TEX_H = Math.round((BB_D / bbWidth) * TEX_W);

  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d')!;

  const px = (lx: number) => ((lx + bbWidth / 2) / bbWidth) * TEX_W;
  const pz = (lz: number) => ((lz + BB_D / 2) / BB_D) * TEX_H;
  const sc = TEX_W / bbWidth;

  const halfBbW = bbWidth / 2;
  const innerHalf = ((bbCols - 1) * PITCH) / 2;

  // Clean off-white molded ABS plastic base (#EBE8E1) matching CRUMB hardware aesthetic
  const baseGrad = ctx.createLinearGradient(0, 0, TEX_W, TEX_H);
  baseGrad.addColorStop(0, '#EFECE5');
  baseGrad.addColorStop(0.5, '#E9E6DE');
  baseGrad.addColorStop(1, '#E2DED5');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  // Subtle matte ABS micro-grain
  ctx.fillStyle = 'rgba(15, 23, 42, 0.018)';
  const grainCount = Math.round(7000 * (bbWidth / 8.4));
  for (let i = 0; i < grainCount; i++) {
    ctx.fillRect((i * 193) % TEX_W, (i * 317) % TEX_H, 2, 2);
  }

  // Molded seam grooves separating the power bus rails from the main terminal strips
  [-1.71, 1.71].forEach((rz) => {
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.28)';
    ctx.lineWidth = 0.018 * sc;
    ctx.beginPath();
    ctx.moveTo(px(-halfBbW + 0.12), pz(rz));
    ctx.lineTo(px(halfBbW - 0.12), pz(rz));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 0.012 * sc;
    ctx.beginPath();
    ctx.moveTo(px(-halfBbW + 0.12), pz(rz + 0.016));
    ctx.lineTo(px(halfBbW - 0.12), pz(rz + 0.016));
    ctx.stroke();
  });

  // Crisp Red (+5V) and Royal Blue (-GND) Power Rail Stripes
  const drawStripe = (zCm: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.046 * sc;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px(-innerHalf - 0.04), pz(zCm));
    ctx.lineTo(px(innerHalf + 0.04), pz(zCm));
    ctx.stroke();
  };

  drawStripe(-2.5, '#DC2626'); // Top + Red
  drawStripe(-1.79, '#1D4ED8'); // Top - Blue
  drawStripe(1.79, '#1D4ED8'); // Bottom - Blue
  drawStripe(2.5, '#DC2626'); // Bottom + Red

  // Bold + and - Rail Symbols
  const edgeLabelX = halfBbW - 0.27;
  ctx.font = `800 ${Math.round(0.18 * sc)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#DC2626';
  ctx.fillText('+', px(-edgeLabelX), pz(BB_LOCAL_Z.topVcc));
  ctx.fillText('+', px(edgeLabelX), pz(BB_LOCAL_Z.topVcc));
  ctx.fillText('+', px(-edgeLabelX), pz(BB_LOCAL_Z.botVcc));
  ctx.fillText('+', px(edgeLabelX), pz(BB_LOCAL_Z.botVcc));

  ctx.fillStyle = '#1D4ED8';
  ctx.fillText('-', px(-edgeLabelX), pz(BB_LOCAL_Z.topGnd));
  ctx.fillText('-', px(edgeLabelX), pz(BB_LOCAL_Z.topGnd));
  ctx.fillText('-', px(-edgeLabelX), pz(BB_LOCAL_Z.botGnd));
  ctx.fillText('-', px(edgeLabelX), pz(BB_LOCAL_Z.botGnd));

  // Crisp High-Contrast Row Letters (a-e, f-j)
  ctx.fillStyle = '#1E293B';
  ctx.font = `700 ${Math.round(0.132 * sc)}px "JetBrains Mono", monospace`;
  BB_ROWS.forEach((row) => {
    const rz = pz(BB_LOCAL_Z[row]);
    ctx.fillText(row.toUpperCase(), px(-edgeLabelX + 0.01), rz);
    ctx.fillText(row.toUpperCase(), px(edgeLabelX - 0.01), rz);
  });

  // Crisp High-Contrast Column Numbers (1, 5, 10, 15, ... bbCols)
  ctx.fillStyle = '#334155';
  ctx.font = `700 ${Math.round(0.118 * sc)}px "JetBrains Mono", monospace`;
  for (let col = 0; col < bbCols; col++) {
    if (col === 0 || (col + 1) % 5 === 0) {
      const cx = px(bbColLocalX(col, bbCols));
      ctx.fillText(String(col + 1), cx, pz(-1.61));
      ctx.fillText(String(col + 1), cx, pz(1.61));
    }
  }

  // Subtle baked ambient occlusion ring underneath each 3D socket collar for deep tactile grounding
  const aoSize = 0.195 * sc;
  const drawSocketAo = (cx: number, cz: number) => {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.fillRect(cx - aoSize / 2, cz - aoSize / 2, aoSize, aoSize);
    const holeSize = 0.112 * sc;
    ctx.fillStyle = '#06080B';
    ctx.fillRect(cx - holeSize / 2, cz - holeSize / 2, holeSize, holeSize);
  };

  for (let col = 0; col < bbCols; col++) {
    const cx = px(bbColLocalX(col, bbCols));
    BB_ROWS.forEach((row) => {
      drawSocketAo(cx, pz(BB_LOCAL_Z[row]));
    });
  }
  const railCount = getBbRailHoleCount(bbCols);
  const rails: BreadboardRail[] = ['topVcc', 'topGnd', 'botGnd', 'botVcc'];
  rails.forEach((rail) => {
    const cz = pz(BB_LOCAL_Z[rail]);
    for (let i = 0; i < railCount; i++) {
      drawSocketAo(px(bbColLocalX(bbRailColForIndex(i), bbCols)), cz);
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to create a beveled rounded-rectangle slab in XZ mapped with full breadboard planar UVs.
 */
function createBreadboardSlabGeo(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height: number,
  cornerR: number,
  bevelSize: number,
  fullBbWidth: number,
  fullBbDepth: number,
): THREE.ExtrudeGeometry {
  const x0 = minX + bevelSize;
  const x1 = maxX - bevelSize;
  const z0 = minZ + bevelSize;
  const z1 = maxZ - bevelSize;
  const r = Math.min(cornerR, (x1 - x0) * 0.25, (z1 - z0) * 0.25);

  // THREE.Shape lives in XY; after rotateX(-PI/2), shape Y maps to -worldZ
  const y0 = -z1;
  const y1 = -z0;

  const shape = new THREE.Shape();
  shape.moveTo(x0 + r, y0);
  shape.lineTo(x1 - r, y0);
  shape.quadraticCurveTo(x1, y0, x1, y0 + r);
  shape.lineTo(x1, y1 - r);
  shape.quadraticCurveTo(x1, y1, x1 - r, y1);
  shape.lineTo(x0 + r, y1);
  shape.quadraticCurveTo(x0, y1, x0, y1 - r);
  shape.lineTo(x0, y0 + r);
  shape.quadraticCurveTo(x0, y0, x0 + r, y0);

  const depth = Math.max(0.01, height - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevelSize, 0);

  // Map planar top-face UVs seamlessly to the full breadboard texture coordinates
  const posAttr = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    uvAttr.setXY(i, (vx + fullBbWidth / 2) / fullBbWidth, 1 - (vz + fullBbDepth / 2) / fullBbDepth);
  }
  uvAttr.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a crisp beveled trapezoidal dovetail interlock tab geometry.
 */
function createDovetailTabGeo(
  neckW: number,
  tipW: number,
  protrude: number,
  height: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-neckW / 2, 0);
  shape.lineTo(neckW / 2, 0);
  shape.lineTo(tipW / 2, protrude);
  shape.lineTo(-tipW / 2, protrude);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, height - 0.03),
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Builds the true-3D solderless breadboard dynamically sized to `bbCols`:
 * - Clean off-white micro-grained ABS body with a REAL 3D sunken center DIP ravine
 * - True 3D chamfered socket rims + recessed dark wells + gleaming spring-steel contact clips
 * - Physical interlocking dovetail mounting tabs & matching recessed notches
 * - Tight dark grounding contact shadows on the cutting mat
 */
export function createBreadboardModel3D(
  maxAnisotropy: number,
  bbCols = getBbCols(),
): BreadboardModelHandle {
  const localDisposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    localDisposables.push(res);
    return res;
  };

  const bbWidth = getBbWidth(bbCols);
  const railCount = getBbRailHoleCount(bbCols);
  const bbGroup = new THREE.Group();
  bbGroup.position.set(BB_LEFT_X + bbWidth / 2, 0, BB_POS.z);

  // Tight, high-contrast grounding contact shadows directly beneath the breadboard base
  const contactTex = track(createContactShadowTexture());
  const contactPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(bbWidth + 1.35, BB_D + 1.35)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.84,
      }),
    ),
  );
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.008;
  bbGroup.add(contactPlane);

  const rimShadowPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(bbWidth + 0.34, BB_D + 0.34)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.92,
      }),
    ),
  );
  rimShadowPlane.rotation.x = -Math.PI / 2;
  rimShadowPlane.position.y = 0.011;
  bbGroup.add(rimShadowPlane);

  const topTex = track(createBreadboardTopTexture(maxAnisotropy, bbCols));
  const absStipple = createStippleMaps(maxAnisotropy, track, 6);

  const topMat = track(
    new THREE.MeshPhysicalMaterial({
      map: topTex,
      bumpMap: absStipple.bumpMap,
      bumpScale: 0.0035,
      roughnessMap: absStipple.roughnessMap,
      roughness: 0.62,
      metalness: 0.0,
      clearcoat: 0.06,
      clearcoatRoughness: 0.54,
      envMapIntensity: 0.36,
    }),
  );

  const sideMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd8d4cb,
      bumpMap: absStipple.bumpMap,
      bumpScale: 0.004,
      roughnessMap: absStipple.roughnessMap,
      roughness: 0.66,
      metalness: 0.0,
      clearcoat: 0.05,
      clearcoatRoughness: 0.58,
      envMapIntensity: 0.32,
    }),
  );

  const ravineFloorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc9c4b9,
      bumpMap: absStipple.bumpMap,
      bumpScale: 0.004,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.24,
    }),
  );

  const hw = bbWidth / 2;
  const hd = BB_D / 2;
  const ravineHalfZ = 0.165;
  const ravineDepth = 0.145;
  const baseSlabH = BB_TOP_Y - ravineDepth;

  // 1) Continuous lower ABS base slab (0 -> BB_TOP_Y - ravineDepth)
  const baseGeo = track(
    createBreadboardSlabGeo(-hw, hw, -hd, hd, baseSlabH, 0.14, 0.032, bbWidth, BB_D),
  );
  const baseMesh = new THREE.Mesh(baseGeo, [ravineFloorMat, sideMat]);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  bbGroup.add(baseMesh);

  // 2) Two raised beveled top deck halves separated by the true 3D sunken center DIP ravine
  const topDeckH = ravineDepth + 0.025; // slight overlap into base slab so zero seam gap
  const topDeckY = BB_TOP_Y - topDeckH;

  const topHalfNegGeo = track(
    createBreadboardSlabGeo(-hw, hw, -hd, -ravineHalfZ, topDeckH, 0.1, 0.026, bbWidth, BB_D),
  );
  const topHalfNeg = new THREE.Mesh(topHalfNegGeo, [topMat, sideMat]);
  topHalfNeg.position.y = topDeckY;
  topHalfNeg.castShadow = true;
  topHalfNeg.receiveShadow = true;
  bbGroup.add(topHalfNeg);

  const topHalfPosGeo = track(
    createBreadboardSlabGeo(-hw, hw, ravineHalfZ, hd, topDeckH, 0.1, 0.026, bbWidth, BB_D),
  );
  const topHalfPos = new THREE.Mesh(topHalfPosGeo, [topMat, sideMat]);
  topHalfPos.position.y = topDeckY;
  topHalfPos.castShadow = true;
  topHalfPos.receiveShadow = true;
  bbGroup.add(topHalfPos);

  // Subtle dark AO shadow strip tucked into the bottom corners of the sunken DIP channel
  const ravineAoMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  );
  const ravineAoGeo = track(new THREE.PlaneGeometry(bbWidth - 0.18, ravineHalfZ * 1.92));
  ravineAoGeo.rotateX(-Math.PI / 2);
  const ravineAoMesh = new THREE.Mesh(ravineAoGeo, ravineAoMat);
  ravineAoMesh.position.set(0, baseSlabH + 0.004, 0);
  bbGroup.add(ravineAoMesh);

  // 3) Physical Interlocking Trapezoidal Dovetail Tabs (-Z & +X edges) + Recessed Notches (+Z & -X)
  const tabH = BB_TOP_Y * 0.72;
  const dovetailGeo = track(createDovetailTabGeo(0.26, 0.42, 0.16, tabH));
  const notchMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e242b,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.12,
    }),
  );
  const notchGeo = track(roundedBox(0.34, tabH * 0.94, 0.09, 0.015, 2));
  const notchGeoX = track(roundedBox(0.09, tabH * 0.94, 0.34, 0.015, 2));

  const tabXs = bbCols >= 45 ? [-bbWidth * 0.34, 0, bbWidth * 0.34] : [-bbWidth * 0.27, bbWidth * 0.27];
  tabXs.forEach((tx) => {
    // Protruding dovetail tab on back (-Z) edge
    const backTab = new THREE.Mesh(dovetailGeo, sideMat);
    backTab.position.set(tx, BB_TOP_Y * 0.14, -hd + 0.02);
    backTab.castShadow = true;
    backTab.receiveShadow = true;
    bbGroup.add(backTab);

    // Matching recessed dovetail interlock notch on front (+Z) edge
    const frontNotch = new THREE.Mesh(notchGeo, notchMat);
    frontNotch.position.set(tx, BB_TOP_Y * 0.48, hd - 0.012);
    frontNotch.receiveShadow = true;
    bbGroup.add(frontNotch);
  });

  // Right (+X) dovetail tab + Left (-X) matching notch
  const rightTab = new THREE.Mesh(dovetailGeo, sideMat);
  rightTab.rotation.y = -Math.PI / 2;
  rightTab.position.set(hw - 0.02, BB_TOP_Y * 0.14, 0);
  rightTab.castShadow = true;
  rightTab.receiveShadow = true;
  bbGroup.add(rightTab);

  const leftNotch = new THREE.Mesh(notchGeoX, notchMat);
  leftNotch.position.set(-hw + 0.012, BB_TOP_Y * 0.48, 0);
  leftNotch.receiveShadow = true;
  bbGroup.add(leftNotch);

  // 4) True 3D Recessed Chamfered Sockets via 3-layer InstancedMesh:
  //    - Layer A: Beveled square ABS rim collar catching 45° directional highlights & casting micro-shadows
  //    - Layer B: Deep dark recessed socket well
  //    - Layer C: Dual recessed gleaming spring-steel contact wipers inside every socket
  const holeCount = bbCols * 10 + 4 * railCount;

  const collarGeo = track(createFemaleSocketCollarGeometry(0.184, 0.102, 0.032, 0.012));
  const collarMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xeeebe3,
      roughness: 0.54,
      metalness: 0.0,
      clearcoat: 0.08,
      clearcoatRoughness: 0.48,
      envMapIntensity: 0.4,
    }),
  );
  const collarInst = new THREE.InstancedMesh(collarGeo, collarMat, holeCount);
  collarInst.castShadow = true;
  collarInst.receiveShadow = true;

  const holeGeo = track(roundedBox(0.102, 0.044, 0.102, 0.006, 1));
  const holeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x05070a,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.08,
    }),
  );
  const holeInst = new THREE.InstancedMesh(holeGeo, holeMat, holeCount);
  holeInst.receiveShadow = true;

  const clipGeo = track(roundedBox(0.016, 0.018, 0.064, 0.003, 1));
  const clipMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe4ef,
      metalness: 0.94,
      roughness: 0.22,
      envMapIntensity: 1.5,
    }),
  );
  const clipInst = new THREE.InstancedMesh(clipGeo, clipMat, holeCount * 2);

  const dummy = new THREE.Object3D();
  let idx = 0;
  let clipIdx = 0;

  const placeSocket = (lx: number, lz: number) => {
    // Chamfered ABS collar rising 0.014 above top face to catch crisp specular edge highlights
    dummy.position.set(lx, BB_TOP_Y - 0.018, lz);
    dummy.updateMatrix();
    collarInst.setMatrixAt(idx, dummy.matrix);

    // Deep dark recessed well floor
    dummy.position.set(lx, BB_TOP_Y - 0.018, lz);
    dummy.updateMatrix();
    holeInst.setMatrixAt(idx, dummy.matrix);

    // Pair of gleaming spring-steel contact jaws recessed inside the hole
    dummy.position.set(lx - 0.025, BB_TOP_Y - 0.003, lz);
    dummy.updateMatrix();
    clipInst.setMatrixAt(clipIdx++, dummy.matrix);

    dummy.position.set(lx + 0.025, BB_TOP_Y - 0.003, lz);
    dummy.updateMatrix();
    clipInst.setMatrixAt(clipIdx++, dummy.matrix);

    idx++;
  };

  // Main Strip Holes (a-j x bbCols)
  for (let col = 0; col < bbCols; col++) {
    const lx = bbColLocalX(col, bbCols);
    BB_ROWS.forEach((row) => {
      placeSocket(lx, BB_LOCAL_Z[row]);
    });
  }

  // Power Rail Holes (4 x railCount)
  const rails: BreadboardRail[] = ['topVcc', 'topGnd', 'botGnd', 'botVcc'];
  rails.forEach((rail) => {
    const lz = BB_LOCAL_Z[rail];
    for (let i = 0; i < railCount; i++) {
      placeSocket(bbColLocalX(bbRailColForIndex(i), bbCols), lz);
    }
  });

  collarInst.instanceMatrix.needsUpdate = true;
  holeInst.instanceMatrix.needsUpdate = true;
  clipInst.instanceMatrix.needsUpdate = true;
  collarInst.computeBoundingSphere();
  holeInst.computeBoundingSphere();
  clipInst.computeBoundingSphere();

  bbGroup.add(collarInst, holeInst, clipInst);

  // Faint cyan valid-row highlight strips (a..j) for drag-snap & tie-point hover feedback
  const overlayY = BB_TOP_Y + 0.02;
  const rowHighlightGeo = track(new THREE.PlaneGeometry(bbWidth - 0.76, 0.21));
  rowHighlightGeo.rotateX(-Math.PI / 2);
  const rowHighlights = new Map<BreadboardRow, THREE.MeshBasicMaterial>();
  BB_ROWS.forEach((row) => {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(rowHighlightGeo, mat);
    mesh.position.set(0, overlayY, BB_LOCAL_Z[row]);
    mesh.renderOrder = 3;
    mesh.visible = false;
    (mesh as unknown as { _rowMat: THREE.MeshBasicMaterial })._rowMat = mat;
    bbGroup.add(mesh);
    rowHighlights.set(row, mat);
  });

  // Hovered 5-hole vertical terminal strip highlight (shows electrically connected tie-points)
  const stripMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
  );
  const stripMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.22, 1.18)).rotateX(-Math.PI / 2),
    stripMat,
  );
  stripMesh.position.set(0, overlayY + 0.002, 0);
  stripMesh.visible = false;
  stripMesh.renderOrder = 4;
  bbGroup.add(stripMesh);

  // Up to 4 exact tie-point pin snap rings shown during grid-snapping drag
  const pinRingGeo = track(new THREE.RingGeometry(0.085, 0.135, 24));
  pinRingGeo.rotateX(-Math.PI / 2);
  const pinRingMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const pinRings: THREE.Mesh[] = Array.from({ length: 4 }, () => {
    const ring = new THREE.Mesh(pinRingGeo, pinRingMat);
    ring.visible = false;
    ring.renderOrder = 5;
    bbGroup.add(ring);
    return ring;
  });

  // Hovered horizontal power rail highlight strip (+5V / -GND)
  const railHighlightMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
  );
  const railHighlightMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(bbWidth - 0.76, 0.22)).rotateX(-Math.PI / 2),
    railHighlightMat,
  );
  railHighlightMesh.position.set(0, overlayY + 0.002, 0);
  railHighlightMesh.visible = false;
  railHighlightMesh.renderOrder = 4;
  bbGroup.add(railHighlightMesh);

  // Track row meshes to toggle visibility cleanly
  const rowMeshes = new Map<BreadboardRow, THREE.Mesh>();
  bbGroup.children.forEach((child) => {
    if (
      child instanceof THREE.Mesh &&
      (child as unknown as { _rowMat?: THREE.MeshBasicMaterial })._rowMat
    ) {
      const entry = Array.from(rowHighlights.entries()).find(
        ([, m]) => m === (child as unknown as { _rowMat?: THREE.MeshBasicMaterial })._rowMat,
      );
      if (entry) rowMeshes.set(entry[0], child);
    }
  });

  const groupCenterX = BB_LEFT_X + bbWidth / 2;

  return {
    group: bbGroup,
    rayTargets: [baseMesh, topHalfNeg, topHalfPos],
    dispose: () => {
      localDisposables.forEach((d) => d.dispose());
    },
    setRowHighlightState: ({
      validRows,
      activeRows,
      hoveredStrip,
      powerRailHighlight,
      snapPinPositions,
    }) => {
      const validSet = new Set(validRows);
      const activeSet = new Set(activeRows);
      BB_ROWS.forEach((row) => {
        const mat = rowHighlights.get(row)!;
        const mesh = rowMeshes.get(row)!;
        if (activeSet.has(row)) {
          mat.opacity = 0.28;
          mesh.visible = true;
        } else if (validSet.has(row)) {
          mat.opacity = 0.12;
          mesh.visible = true;
        } else {
          mesh.visible = false;
        }
      });

      if (hoveredStrip) {
        stripMesh.position.set(
          bbColLocalX(hoveredStrip.col, bbCols),
          overlayY + 0.002,
          hoveredStrip.half === 'top' ? -0.908 : 0.908,
        );
        stripMesh.visible = true;
      } else {
        stripMesh.visible = false;
      }

      if (powerRailHighlight) {
        railHighlightMesh.position.set(0, overlayY + 0.002, BB_LOCAL_Z[powerRailHighlight]);
        railHighlightMat.color.setHex(
          powerRailHighlight.includes('Vcc') ? 0xef4444 : 0x38bdf8,
        );
        railHighlightMesh.visible = true;
      } else {
        railHighlightMesh.visible = false;
      }

      const pins = snapPinPositions ?? [];
      pinRings.forEach((ring, i) => {
        if (i < pins.length) {
          ring.position.set(pins[i].x - groupCenterX, overlayY + 0.005, pins[i].z - BB_POS.z);
          ring.visible = true;
        } else {
          ring.visible = false;
        }
      });
    },
  };
}
