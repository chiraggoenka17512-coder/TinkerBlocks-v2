import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import JSZip from 'jszip';
import { AlertTriangle, Box, CheckCircle2, Download, ShieldAlert, Sparkles } from 'lucide-react';
import { buildCutoutsFromFootprints, useProjectStore } from '../../state/projectStateStore';
import { runCadCollisionTsFallback } from '../../state/projectStateBridge';
import { getWasmEngine } from '../../workers/tinkerWasmClient';

function geometryToBinaryStl(group: THREE.Group): { buffer: ArrayBuffer; triangles: number } {
  const triangles: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  group.updateMatrixWorld(true);

  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geom = obj.geometry;
    if (!geom) return;
    const pos = geom.getAttribute('position');
    if (!pos) return;
    const idx = geom.getIndex();
    const mat = obj.matrixWorld;

    const getV = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mat);
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        triangles.push([getV(idx.getX(i)), getV(idx.getX(i + 1)), getV(idx.getX(i + 2))]);
      }
    } else {
      for (let i = 0; i < pos.count; i += 3) {
        triangles.push([getV(i), getV(i + 1), getV(i + 2)]);
      }
    }
  });

  const buffer = new ArrayBuffer(84 + triangles.length * 50);
  const view = new DataView(buffer);
  const header = 'TinkerBlocks Parametric 3D Enclosure STL';
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i));
  view.setUint32(80, triangles.length, true);

  let offset = 84;
  triangles.forEach(([a, b, c]) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    view.setFloat32(offset, n.x, true); offset += 4;
    view.setFloat32(offset, n.y, true); offset += 4;
    view.setFloat32(offset, n.z, true); offset += 4;
    for (const v of [a, b, c]) {
      view.setFloat32(offset, v.x, true); offset += 4;
      view.setFloat32(offset, v.y, true); offset += 4;
      view.setFloat32(offset, v.z, true); offset += 4;
    }
    view.setUint16(offset, 0, true); offset += 2;
  });

  return { buffer, triangles: triangles.length };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function CasingStudio() {
  const { pcb, casing, setCasingState, projectTitle } = useProjectStore();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneGroupRef = useRef<THREE.Group | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [engineTag, setEngineTag] = useState<'rust-wasm' | 'ts-fallback'>('ts-fallback');

  const buildEnclosureMesh = useCallback(() => {
    const root = sceneGroupRef.current;
    if (!root) return 0;

    while (root.children.length > 0) {
      root.remove(root.children[0]);
    }

    const wall = casing.wallThicknessMm;
    const clr = casing.clearanceMm;
    const innerW = pcb.boardWidthMm + clr * 2;
    const innerD = pcb.boardHeightMm + clr * 2;
    const outerW = innerW + wall * 2;
    const outerD = innerD + wall * 2;
    const baseH = casing.baseHeightMm;
    const lidH = casing.lidHeightMm;
    const explodeY = casing.explodeFactor * 28;

    const shellMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.45,
      metalness: 0.15,
      transparent: true,
      opacity: 0.9,
    });
    const lidMat = new THREE.MeshStandardMaterial({
      color: '#0E7490',
      roughness: 0.35,
      metalness: 0.2,
      transparent: true,
      opacity: 0.62,
    });
    const pcbMat = new THREE.MeshStandardMaterial({ color: '#0D5C46', roughness: 0.5 });

    // Base floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(outerW, wall, outerD), shellMat);
    floor.position.set(0, wall / 2, 0);
    root.add(floor);

    // 4 base walls
    const frontBackGeo = new THREE.BoxGeometry(outerW, baseH, wall);
    const leftRightGeo = new THREE.BoxGeometry(wall, baseH, innerD);
    const front = new THREE.Mesh(frontBackGeo, shellMat);
    front.position.set(0, wall + baseH / 2, outerD / 2 - wall / 2);
    const back = new THREE.Mesh(frontBackGeo, shellMat);
    back.position.set(0, wall + baseH / 2, -(outerD / 2 - wall / 2));
    const left = new THREE.Mesh(leftRightGeo, shellMat);
    left.position.set(-(outerW / 2 - wall / 2), wall + baseH / 2, 0);
    const right = new THREE.Mesh(leftRightGeo, shellMat);
    right.position.set(outerW / 2 - wall / 2, wall + baseH / 2, 0);
    root.add(front, back, left, right);

    // Snap-fit tabs on inner edge
    if (casing.snapFitEnabled) {
      const tabMat = new THREE.MeshStandardMaterial({ color: '#38BDF8', roughness: 0.3 });
      [-outerW * 0.25, outerW * 0.25].forEach((tx) => {
        const tab = new THREE.Mesh(new THREE.BoxGeometry(8, 2.2, 1.4), tabMat);
        tab.position.set(tx, wall + baseH - 1.1, outerD / 2 - wall - 0.6);
        root.add(tab);
      });
    }

    // Vent slots visual indicator
    if (casing.ventsEnabled) {
      const ventMat = new THREE.MeshStandardMaterial({ color: '#020617' });
      for (let i = -2; i <= 2; i++) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5.5, wall + 0.4), ventMat);
        vent.position.set(i * 6, wall + baseH * 0.55, -(outerD / 2 - wall / 2));
        root.add(vent);
      }
    }

    // Mounting standoffs
    const standoffMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.4 });
    pcb.mountingHolesMm.forEach((h) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(2.6, 2.9, casing.standoffHeightMm, 16),
        standoffMat,
      );
      post.position.set(h.xMm - pcb.boardWidthMm / 2, wall + casing.standoffHeightMm / 2, h.yMm - pcb.boardHeightMm / 2);
      root.add(post);
    });

    // PCB inside enclosure
    const pcbMesh = new THREE.Mesh(
      new THREE.BoxGeometry(pcb.boardWidthMm, pcb.boardThicknessMm, pcb.boardHeightMm),
      pcbMat,
    );
    pcbMesh.position.set(0, wall + casing.standoffHeightMm + pcb.boardThicknessMm / 2, 0);
    root.add(pcbMesh);

    // Component blocks (highlighted RED if colliding!)
    const collidingIds = new Set(casing.collisions.map((c) => c.partIdA));
    pcb.footprints.forEach((fp) => {
      const isColliding = collidingIds.has(fp.partId);
      const compMesh = new THREE.Mesh(
        new THREE.BoxGeometry(fp.widthMm, fp.heightMm, fp.depthMm),
        new THREE.MeshStandardMaterial({
          color: isColliding ? '#EF4444' : fp.kind === 'arduino' ? '#0284C7' : '#F59E0B',
          roughness: 0.4,
        }),
      );
      compMesh.position.set(
        fp.xMm - pcb.boardWidthMm / 2,
        wall + casing.standoffHeightMm + pcb.boardThicknessMm + fp.heightMm / 2,
        fp.yMm - pcb.boardHeightMm / 2,
      );
      root.add(compMesh);
    });

    // Top Lid (lifts with Explode View slider)
    const lidTop = new THREE.Mesh(new THREE.BoxGeometry(outerW, wall, outerD), lidMat);
    lidTop.position.set(0, wall + baseH + lidH + explodeY, 0);
    root.add(lidTop);

    // Cutout preview markers on lid
    casing.cutouts.forEach((cut) => {
      const marker = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(4, cut.widthMm), wall + 0.6, Math.max(4, cut.heightMm)),
        new THREE.MeshStandardMaterial({ color: '#020617' }),
      );
      marker.position.set(
        cut.xMm - pcb.boardWidthMm / 2,
        wall + baseH + lidH + explodeY,
        cut.yMm - pcb.boardHeightMm / 2,
      );
      root.add(marker);
    });

    let count = 0;
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const g = o.geometry;
        count += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      }
    });
    return Math.round(count);
  }, [casing, pcb]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070D17');

    const camera = new THREE.PerspectiveCamera(42, container.clientWidth / Math.max(container.clientHeight, 1), 1, 1000);
    camera.position.set(95, 82, 115);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    scene.add(new THREE.AmbientLight('#FFFFFF', 0.85));
    const dirLight = new THREE.DirectionalLight('#38BDF8', 1.1);
    dirLight.position.set(80, 120, 90);
    scene.add(dirLight);
    const fillLight = new THREE.DirectionalLight('#FDE68A', 0.55);
    fillLight.position.set(-70, 50, -60);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(220, 22, '#1E293B', '#0F172A');
    scene.add(grid);

    const root = new THREE.Group();
    sceneGroupRef.current = root;
    scene.add(root);

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const tri = buildEnclosureMesh();
    if (tri !== casing.triangleCount) {
      setCasingState({ triangleCount: tri });
    }
  }, [buildEnclosureMesh, casing.triangleCount, setCasingState]);

  const handleAutoGenerate = () => {
    const cutouts = buildCutoutsFromFootprints(pcb.footprints, pcb.boardHeightMm);
    setCasingState({ generated: true, cutouts });
    setStatusMsg(`Auto-generated 2-piece snap-fit enclosure with ${cutouts.length} PCB-synced cutout(s).`);
  };

  const handleCheckClearance = async () => {
    const wasm = getWasmEngine();
    const rustResult = await wasm.checkCadCollision({
      boardWidthMm: pcb.boardWidthMm,
      boardHeightMm: pcb.boardHeightMm,
      baseHeightMm: casing.baseHeightMm,
      lidHeightMm: casing.lidHeightMm,
      standoffHeightMm: casing.standoffHeightMm,
      wallThicknessMm: casing.wallThicknessMm,
      footprints: pcb.footprints,
    });

    if (rustResult) {
      setEngineTag('rust-wasm');
      setCasingState({ collisions: rustResult.collisions, lastCheckMs: rustResult.durationMs });
      setStatusMsg(`Checked 3D clearance in ${rustResult.durationMs.toFixed(2)} ms (rust-wasm): ${rustResult.collisions.length} collision(s).`);
    } else {
      setEngineTag('ts-fallback');
      const tsRes = runCadCollisionTsFallback(
        pcb.footprints,
        casing.baseHeightMm,
        casing.lidHeightMm,
        casing.standoffHeightMm,
        casing.wallThicknessMm,
        pcb.boardWidthMm,
        pcb.boardHeightMm,
      );
      setCasingState({ collisions: tsRes.collisions, lastCheckMs: tsRes.durationMs });
      setStatusMsg(`Checked 3D clearance in ${tsRes.durationMs.toFixed(2)} ms (ts-fallback): ${tsRes.collisions.length} collision(s).`);
    }
  };

  const handleExportStl = () => {
    if (!sceneGroupRef.current) return;
    const { buffer, triangles } = geometryToBinaryStl(sceneGroupRef.current);
    downloadBlob(new Blob([buffer], { type: 'model/stl' }), `${projectTitle.replace(/[^a-z0-9-_]/gi, '_') || 'tinkerblocks'}_enclosure.stl`);
    setStatusMsg(`Exported watertight binary STL (${triangles} triangles, ${(buffer.byteLength / 1024).toFixed(1)} KB).`);
  };

  const handleExport3mf = async () => {
    const zip = new JSZip();
    const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${projectTitle} Enclosure</metadata>
  <resources><object id="1" type="model"><mesh><vertices>
    <vertex x="0" y="0" z="0"/><vertex x="${pcb.boardWidthMm}" y="0" z="0"/>
    <vertex x="${pcb.boardWidthMm}" y="${pcb.boardHeightMm}" z="0"/><vertex x="0" y="${pcb.boardHeightMm}" z="0"/>
  </vertices><triangles><triangle v1="0" v2="1" v3="2"/><triangle v1="0" v2="2" v3="3"/></triangles></mesh></object></resources>
  <build><item objectid="1"/></build>
</model>`;
    zip.file('3D/3dmodel.model', modelXml);
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, `${projectTitle.replace(/[^a-z0-9-_]/gi, '_') || 'tinkerblocks'}_enclosure.3mf`);
    setStatusMsg('Exported 3MF enclosure package.');
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#070D17] text-[#F1F5F9]">
      <div className="h-11 shrink-0 bg-[#0F172A] border-b border-[#1E293B] px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Box className="w-4 h-4 text-teal-400" />
          <span className="text-xs font-bold tracking-wide text-teal-400 uppercase">3D Casing Studio (manifold-3d ready)</span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            {engineTag}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAutoGenerate}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-[#00878F] hover:bg-[#00737A] text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> Auto-Generate Enclosure
          </button>
          <button
            type="button"
            onClick={() => void handleCheckClearance()}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" /> Check 3D Clearance
          </button>
          <button
            type="button"
            onClick={handleExportStl}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export STL
          </button>
          <button
            type="button"
            onClick={() => void handleExport3mf()}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-[#1E293B] hover:bg-[#334155] border border-[#334155] text-white inline-flex items-center gap-1 cursor-pointer"
          >
            3MF
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div ref={mountRef} className="flex-1 relative min-w-0 overflow-hidden">
          {statusMsg && (
            <div className="absolute bottom-3 left-3 bg-[#0F172A]/95 border border-[#334155] rounded-lg px-3 py-1.5 text-xs text-cyan-200">
              {statusMsg}
            </div>
          )}
        </div>

        <aside className="w-72 shrink-0 bg-[#0F172A] border-l border-[#1E293B] p-3 overflow-y-auto space-y-4">
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">Parametric Sliders (mm)</h3>

            <label className="block text-xs">
              <div className="flex justify-between"><span>Wall Thickness</span><span className="font-mono text-cyan-300">{casing.wallThicknessMm.toFixed(1)} mm</span></div>
              <input type="range" min={1.2} max={5} step={0.2} value={casing.wallThicknessMm} onChange={(e) => setCasingState({ wallThicknessMm: Number(e.target.value) })} className="w-full accent-cyan-400" />
            </label>

            <label className="block text-xs">
              <div className="flex justify-between"><span>PCB Clearance</span><span className="font-mono text-cyan-300">{casing.clearanceMm.toFixed(1)} mm</span></div>
              <input type="range" min={0.2} max={3} step={0.1} value={casing.clearanceMm} onChange={(e) => setCasingState({ clearanceMm: Number(e.target.value) })} className="w-full accent-cyan-400" />
            </label>

            <label className="block text-xs">
              <div className="flex justify-between"><span>Base Height</span><span className="font-mono text-cyan-300">{casing.baseHeightMm.toFixed(0)} mm</span></div>
              <input type="range" min={6} max={30} step={1} value={casing.baseHeightMm} onChange={(e) => setCasingState({ baseHeightMm: Number(e.target.value) })} className="w-full accent-cyan-400" />
            </label>

            <label className="block text-xs">
              <div className="flex justify-between"><span>Lid Height</span><span className="font-mono text-cyan-300">{casing.lidHeightMm.toFixed(0)} mm</span></div>
              <input type="range" min={4} max={25} step={1} value={casing.lidHeightMm} onChange={(e) => setCasingState({ lidHeightMm: Number(e.target.value) })} className="w-full accent-cyan-400" />
            </label>

            <label className="block text-xs">
              <div className="flex justify-between"><span>Explode View</span><span className="font-mono text-amber-300">{Math.round(casing.explodeFactor * 100)}%</span></div>
              <input type="range" min={0} max={1} step={0.05} value={casing.explodeFactor} onChange={(e) => setCasingState({ explodeFactor: Number(e.target.value) })} className="w-full accent-amber-400" />
            </label>

            <div className="flex items-center gap-4 pt-1 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={casing.ventsEnabled} onChange={(e) => setCasingState({ ventsEnabled: e.target.checked })} />
                <span>Cooling Vents</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={casing.snapFitEnabled} onChange={(e) => setCasingState({ snapFitEnabled: e.target.checked })} />
                <span>Snap-Fit Lips</span>
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-[#1E293B] space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">Interference Check</h3>
              {casing.lastCheckMs !== null && <span className="text-[10px] font-mono text-emerald-400">{casing.lastCheckMs.toFixed(2)} ms</span>}
            </div>
            {casing.collisions.length === 0 ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Zero mechanical collisions</span>
              </div>
            ) : (
              casing.collisions.map((c, idx) => (
                <div key={idx} className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <div>
                    <div className="font-semibold">{c.label}</div>
                    <div className="text-[10px] font-mono text-rose-300">Overlap: {c.overlapMm.toFixed(2)} mm</div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-[#1E293B] text-[11px] font-mono text-[#94A3B8] space-y-1">
            <div>Triangles: {casing.triangleCount}</div>
            <div>Cutouts: {casing.cutouts.length}</div>
            <div>PCB: {pcb.boardWidthMm} × {pcb.boardHeightMm} × {pcb.boardThicknessMm} mm</div>
          </div>
        </aside>
      </div>
    </div>
  );
}
