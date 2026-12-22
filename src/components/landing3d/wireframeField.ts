import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { SharedMaterialLibrary } from './materials';

interface FloatingWireBox {
  mesh: LineSegments2;
  material: LineMaterial;
  restPos: THREE.Vector3;
  mergeTarget: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  bobAmp: number;
  bobSpeed: number;
  bobPhase: number;
  appearDelay: number; // 0..1 normalized within 0.8-2.2s
  baseScale: number;
  labelSprite?: THREE.Sprite;
  labelMat?: THREE.SpriteMaterial;
}

export interface WireframeFieldHandle {
  group: THREE.Group;
  update: (
    elapsedSeconds: number,
    drawProgress: number, // 0..1 during 0.8s-2.2s
    mergeProgress: number, // 0..1 during 2.2s-3.4s
    floorLatticeOpacity: number, // 0.8 during intro -> 0.3 under completed board
    dissolveProgress: number, // 0..1 during 0%-10% scroll exit
  ) => void;
  dispose: () => void;
}

const VERTEX_IDS = [
  'U1', '38', '43', '54', '61', 'C3', 'R2', 'D13', '72', '19',
  'A0', '84', 'C1', '27', '65', 'R4', 'TX', '91', '52', '14',
  'Y1', '49', '33', '77', 'C2', 'RX', '68', '21', 'VR1', '88',
];

function createMonospaceLabelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = '600 24px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = '#F2F7FF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 48, 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Creates Reference 1's sprawling elevated isometric wireframe terrain:
 * - Triangulated geometric grid lattice with diagonal cross-lines fading into fog
 * - 40 floating wireframe boxes (EdgesGeometry + LineSegments2) slowly rotating & bobbing
 * - Tiny 9px-equivalent monospace vertex/ID sprites scattered at grid intersections
 */
export function createWireframeField(materials: SharedMaterialLibrary): WireframeFieldHandle {
  const group = new THREE.Group();
  group.name = 'WireframeField';

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const rand = seededRand(42071);

  // --- 1) Sprawling Triangulated Floor Lattice (matching Reference 1) ---
  const latticeMat = materials.createWireframeMaterial(0.0, 1.15, 0xe8f0ff);
  const latticePositions: number[] = [];
  const cellSize = 2.4;
  const halfCells = 6;

  // Deterministic gentle terrain height peaks on perimeter (flat center under Uno)
  const heightAt = (ix: number, iz: number): number => {
    const x = ix * cellSize;
    const z = iz * cellSize;
    const dist = Math.hypot(x, z);
    if (dist < 4.4) return 0.0;
    const h =
      Math.max(0, Math.sin(ix * 0.9 + iz * 0.5) * 0.95 + Math.cos(ix * 0.45 - iz * 0.85) * 0.65) *
      Math.min(1, (dist - 4.4) / 4.2);
    return h;
  };

  const latticeLabelPositions: Array<{ pos: THREE.Vector3; label: string; delay: number }> = [];
  let labelIdx = 0;

  for (let ix = -halfCells; ix < halfCells; ix++) {
    for (let iz = -halfCells; iz < halfCells; iz++) {
      const x0 = ix * cellSize;
      const x1 = (ix + 1) * cellSize;
      const z0 = iz * cellSize;
      const z1 = (iz + 1) * cellSize;

      const distCenter = Math.hypot((x0 + x1) * 0.5, (z0 + z1) * 0.5);
      if (distCenter > 15.2) continue;

      const y00 = heightAt(ix, iz);
      const y10 = heightAt(ix + 1, iz);
      const y01 = heightAt(ix, iz + 1);
      const y11 = heightAt(ix + 1, iz + 1);

      // Horizontal & vertical grid edges
      latticePositions.push(x0, y00, z0, x1, y10, z0);
      latticePositions.push(x0, y00, z0, x0, y01, z1);

      // Diagonal triangulation line (Reference 1 signature)
      if ((ix + iz) % 2 === 0) {
        latticePositions.push(x0, y00, z0, x1, y11, z1);
      } else {
        latticePositions.push(x1, y10, z0, x0, y01, z1);
      }

      // Scatter sparse 9px monospace vertex numbers at select outer intersections
      if (distCenter > 4.2 && distCenter < 13.4 && rand() > 0.7) {
        latticeLabelPositions.push({
          pos: new THREE.Vector3(x0, y00 + 0.14, z0),
          label: VERTEX_IDS[labelIdx % VERTEX_IDS.length],
          delay: rand() * 0.65,
        });
        labelIdx++;
      }
    }
  }

  const latticeGeo = new LineSegmentsGeometry();
  latticeGeo.setPositions(latticePositions);
  ownedGeos.push(latticeGeo);

  const latticeLines = new LineSegments2(latticeGeo, latticeMat);
  latticeLines.computeLineDistances();
  latticeLines.renderOrder = 3;
  group.add(latticeLines);

  // Lattice intersection vertex sprites
  const latticeLabels: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; delay: number }> = [];
  for (const item of latticeLabelPositions) {
    const tex = createMonospaceLabelTexture(item.label);
    ownedTextures.push(tex);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: new THREE.Color('#F0F6FF'),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      fog: true,
    });
    ownedMats.push(mat);
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(item.pos);
    sprite.scale.set(0.76, 0.38, 1);
    sprite.renderOrder = 6;
    group.add(sprite);
    latticeLabels.push({ sprite, mat, delay: item.delay });
  }

  // --- 2) 40 Floating Geometric Wireframe Boxes ---
  const boxes: FloatingWireBox[] = [];
  const boxCount = 40;

  // Reuse 4 distinct architectural box aspect ratios for crisp hardware-module silhouettes
  const baseUnitGeos = [
    new THREE.BoxGeometry(1.0, 0.55, 1.0),
    new THREE.BoxGeometry(1.45, 0.38, 0.72),
    new THREE.BoxGeometry(0.8, 0.8, 0.8),
    new THREE.BoxGeometry(1.2, 0.28, 1.2),
  ];
  const baseEdgeSegGeos = baseUnitGeos.map((bg) => {
    const edges = new THREE.EdgesGeometry(bg, 15);
    const seg = new LineSegmentsGeometry();
    seg.setPositions(edges.attributes.position.array as Float32Array);
    edges.dispose();
    bg.dispose();
    ownedGeos.push(seg);
    return seg;
  });

  for (let i = 0; i < boxCount; i++) {
    const angle = (i / boxCount) * Math.PI * 2 + (rand() - 0.5) * 0.32;
    const ringRadius = 4.6 + Math.pow(rand(), 0.75) * 8.2;
    const rx = Math.cos(angle) * ringRadius;
    const rz = Math.sin(angle) * ringRadius * 0.88;
    const ry = 0.35 + rand() * 2.8;

    const segGeo = baseEdgeSegGeos[i % baseEdgeSegGeos.length];
    const mat = materials.createWireframeMaterial(0.0, 1.35, 0xe8f0ff);
    const lineBox = new LineSegments2(segGeo, mat);
    lineBox.position.set(rx, ry, rz);
    const scale = 0.55 + rand() * 0.95;
    lineBox.scale.setScalar(scale);
    lineBox.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    lineBox.renderOrder = 4;
    group.add(lineBox);

    // Target point inside the Arduino Uno R3 PCB footprint for the 2.2s - 3.4s merge
    const mergeTarget = new THREE.Vector3(
      (rand() - 0.5) * 6.2,
      0.14 + rand() * 0.22,
      (rand() - 0.5) * 4.6,
    );

    let labelSprite: THREE.Sprite | undefined;
    let labelMat: THREE.SpriteMaterial | undefined;
    if (i < 16) {
      const lblText = VERTEX_IDS[(i + 5) % VERTEX_IDS.length];
      const tex = createMonospaceLabelTexture(lblText);
      ownedTextures.push(tex);
      labelMat = new THREE.SpriteMaterial({
        map: tex,
        color: new THREE.Color('#FFFFFF'),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        fog: true,
      });
      ownedMats.push(labelMat);
      labelSprite = new THREE.Sprite(labelMat);
      labelSprite.scale.set(0.72, 0.36, 1);
      labelSprite.position.set(rx, ry + 0.55 * scale, rz);
      labelSprite.renderOrder = 6;
      group.add(labelSprite);
    }

    boxes.push({
      mesh: lineBox,
      material: mat,
      restPos: new THREE.Vector3(rx, ry, rz),
      mergeTarget,
      rotSpeed: new THREE.Vector3(
        (rand() - 0.5) * 0.32,
        (rand() - 0.5) * 0.45,
        (rand() - 0.5) * 0.28,
      ),
      bobAmp: 0.14 + rand() * 0.2,
      bobSpeed: 0.55 + rand() * 0.65,
      bobPhase: rand() * Math.PI * 2,
      appearDelay: (i / boxCount) * 0.62,
      baseScale: scale,
      labelSprite,
      labelMat,
    });
  }

  const update = (
    elapsedSeconds: number,
    drawProgress: number,
    mergeProgress: number,
    floorLatticeOpacity: number,
    dissolveProgress: number,
  ) => {
    const alive = Math.max(0, 1 - dissolveProgress);

    // 1) Update sprawling triangulated lattice
    const latticeDraw = THREE.MathUtils.clamp(drawProgress * 1.25, 0, 1);
    const effectiveLatticeOpacity = floorLatticeOpacity * latticeDraw * alive;
    latticeMat.opacity = effectiveLatticeOpacity;
    latticeLines.visible = effectiveLatticeOpacity > 0.004;

    // Update intersection vertex IDs
    for (const lbl of latticeLabels) {
      const localAppear = THREE.MathUtils.clamp((drawProgress - lbl.delay) / 0.35, 0, 1);
      const op = localAppear * Math.min(1, floorLatticeOpacity * 1.45) * 0.72 * alive;
      lbl.mat.opacity = op;
      lbl.sprite.visible = op > 0.01;
    }

    // 2) Update 40 floating wireframe boxes (appear -> float -> merge into Uno outline)
    const smoothMerge =
      mergeProgress <= 0
        ? 0
        : mergeProgress >= 1
          ? 1
          : mergeProgress * mergeProgress * (3 - 2 * mergeProgress);

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const appear = THREE.MathUtils.clamp((drawProgress - b.appearDelay) / 0.36, 0, 1);
      if (appear <= 0.001 || (smoothMerge >= 0.995 && i % 3 !== 0)) {
        b.mesh.visible = false;
        if (b.labelSprite) b.labelSprite.visible = false;
        continue;
      }

      const bobY = Math.sin(elapsedSeconds * b.bobSpeed + b.bobPhase) * b.bobAmp;

      // First 26 boxes merge fully into the Uno wireframe outline;
      // 14 subtle outer boxes stay gently floating far on the perimeter at low opacity
      const mergesIntoUno = i % 3 !== 0;

      if (mergesIntoUno) {
        const px = THREE.MathUtils.lerp(b.restPos.x, b.mergeTarget.x, smoothMerge);
        const py = THREE.MathUtils.lerp(b.restPos.y + bobY, b.mergeTarget.y, smoothMerge);
        const pz = THREE.MathUtils.lerp(b.restPos.z, b.mergeTarget.z, smoothMerge);
        b.mesh.position.set(px, py, pz);

        const s = b.baseScale * appear * (1 - smoothMerge * 0.78);
        b.mesh.scale.setScalar(Math.max(0.01, s));

        const fadeOutOnMerge = 1 - THREE.MathUtils.smoothstep(smoothMerge, 0.72, 1.0);
        const op = appear * 0.78 * fadeOutOnMerge * alive;
        b.material.opacity = op;
        b.mesh.visible = op > 0.006;

        if (b.labelSprite && b.labelMat) {
          b.labelSprite.position.set(px, py + 0.45 * s, pz);
          b.labelMat.opacity = appear * 0.75 * (1 - THREE.MathUtils.smoothstep(smoothMerge, 0.15, 0.65)) * alive;
          b.labelSprite.visible = b.labelMat.opacity > 0.01;
        }
      } else {
        // Distant ambient wireframe boxes linger softly in the mist after merge
        const px = b.restPos.x * (1 + smoothMerge * 0.18);
        const py = b.restPos.y + bobY + dissolveProgress * 1.4;
        const pz = b.restPos.z * (1 + smoothMerge * 0.18);
        b.mesh.position.set(px, py, pz);
        b.mesh.scale.setScalar(b.baseScale * appear);

        const op = appear * THREE.MathUtils.lerp(0.68, 0.18, smoothMerge) * alive;
        b.material.opacity = op;
        b.mesh.visible = op > 0.006;

        if (b.labelSprite && b.labelMat) {
          b.labelSprite.position.set(px, py + 0.55 * b.baseScale, pz);
          b.labelMat.opacity = appear * THREE.MathUtils.lerp(0.68, 0.25, smoothMerge) * alive;
          b.labelSprite.visible = b.labelMat.opacity > 0.01;
        }
      }

      b.mesh.rotation.x += b.rotSpeed.x * 0.014;
      b.mesh.rotation.y += b.rotSpeed.y * 0.014;
      b.mesh.rotation.z += b.rotSpeed.z * 0.014;
    }
  };

  const dispose = () => {
    ownedGeos.forEach((g) => g.dispose());
    ownedMats.forEach((m) => m.dispose());
    ownedTextures.forEach((t) => t.dispose());
  };

  return {
    group,
    update,
    dispose,
  };
}
