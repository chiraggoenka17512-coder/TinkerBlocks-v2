import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { CheckCircle2, Download, FileCode2, Layers, Package, X } from 'lucide-react';
import { useProjectStore } from '../../state/projectStateStore';
import { getWasmEngine } from '../../workers/tinkerWasmClient';

interface ManufactureExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export interface GeneratedExportBundle {
  gerberFiles: Record<string, string>;
  easyEdaJson: string;
  bomCsv: string;
  cplCsv: string;
  zipBlob?: Blob;
  durationMs: number;
  engineUsed: 'rust-wasm' | 'ts-fallback';
}

export function buildGerberFilesTs(project: ReturnType<typeof useProjectStore.getState>): Record<string, string> {
  const { pcb, components, projectTitle } = project;
  const fmt = (mm: number) => Math.round(mm * 10000); // RS-274X 4.4 metric format

  const header = (layer: string) =>
    [
      `G04 TinkerBlocks Gerber RS-274X - ${layer}*`,
      `G04 Project: ${projectTitle}*`,
      '%FSLAX44Y44*%',
      '%MOMM*%',
      '%ADD10C,0.4000*%',
      '%ADD11C,1.7000*%',
      '%ADD12C,0.9000*%',
      'D10*',
    ].join('\n');

  const drawTraceLayer = (layer: 'top' | 'bottom') => {
    const lines = [header(layer === 'top' ? 'Top Copper (F.Cu)' : 'Bottom Copper (B.Cu)')];
    pcb.traces
      .filter((t) => t.layer === layer)
      .forEach((tr) => {
        if (tr.points.length < 2) return;
        lines.push(`X${fmt(tr.points[0].xMm)}Y${fmt(tr.points[0].yMm)}D02*`);
        for (let i = 1; i < tr.points.length; i++) {
          lines.push(`X${fmt(tr.points[i].xMm)}Y${fmt(tr.points[i].yMm)}D01*`);
        }
      });
    lines.push('D11*');
    pcb.footprints.forEach((fp) => {
      fp.absPads.forEach((pad) => {
        lines.push(`X${fmt(pad.xMm)}Y${fmt(pad.yMm)}D03*`);
      });
    });
    lines.push('M02*');
    return lines.join('\n');
  };

  const drawMaskLayer = (side: string) => {
    const lines = [header(`Solder Mask (${side})`), 'D11*'];
    pcb.footprints.forEach((fp) => {
      fp.absPads.forEach((pad) => lines.push(`X${fmt(pad.xMm)}Y${fmt(pad.yMm)}D03*`));
    });
    lines.push('M02*');
    return lines.join('\n');
  };

  const drawSilkLayer = () => {
    const lines = [header('Silkscreen (F.SilkS)'), 'D10*'];
    pcb.footprints.forEach((fp) => {
      const x0 = fmt(fp.xMm - fp.widthMm / 2);
      const y0 = fmt(fp.yMm - fp.depthMm / 2);
      const x1 = fmt(fp.xMm + fp.widthMm / 2);
      const y1 = fmt(fp.yMm + fp.depthMm / 2);
      lines.push(`X${x0}Y${y0}D02*`);
      lines.push(`X${x1}Y${y0}D01*`);
      lines.push(`X${x1}Y${y1}D01*`);
      lines.push(`X${x0}Y${y1}D01*`);
      lines.push(`X${x0}Y${y0}D01*`);
    });
    lines.push('M02*');
    return lines.join('\n');
  };

  const outline = [
    header('Board Outline (Edge.Cuts)'),
    `X0Y0D02*`,
    `X${fmt(pcb.boardWidthMm)}Y0D01*`,
    `X${fmt(pcb.boardWidthMm)}Y${fmt(pcb.boardHeightMm)}D01*`,
    `X0Y${fmt(pcb.boardHeightMm)}D01*`,
    `X0Y0D01*`,
    'M02*',
  ].join('\n');

  const drillLines = [
    'M48',
    'METRIC,TZ',
    'T1C0.90',
    'T2C3.20',
    '%',
    'G90',
    'T1',
  ];
  pcb.footprints.forEach((fp) => {
    fp.absPads.forEach((pad) => {
      if (pad.drillMm > 0) {
        drillLines.push(`X${pad.xMm.toFixed(3)}Y${pad.yMm.toFixed(3)}`);
      }
    });
  });
  drillLines.push('T2');
  pcb.mountingHolesMm.forEach((h) => {
    drillLines.push(`X${h.xMm.toFixed(3)}Y${h.yMm.toFixed(3)}`);
  });
  drillLines.push('M30');

  const bomCsv = [
    'Comment,Designator,Footprint,Quantity,Unit Cost USD,Current mA',
    ...components.map(
      (c) =>
        `"${c.name}",${c.refDes},${c.packageName},1,${c.unitCostUsd.toFixed(2)},${c.currentDrawMa.toFixed(1)}`,
    ),
  ].join('\n');

  const cplCsv = [
    'Designator,Val,Package,Mid X,Mid Y,Rotation,Layer',
    ...pcb.footprints.map(
      (fp) =>
        `${fp.refDes},${fp.kind},${fp.packageName},${fp.xMm.toFixed(2)}mm,${fp.yMm.toFixed(2)}mm,${fp.rotationDeg},Top`,
    ),
  ].join('\n');

  return {
    'Gerber_TopLayer.GTL': drawTraceLayer('top'),
    'Gerber_BottomLayer.GBL': drawTraceLayer('bottom'),
    'Gerber_TopSolderMaskLayer.GTS': drawMaskLayer('Top'),
    'Gerber_BottomSolderMaskLayer.GBS': drawMaskLayer('Bottom'),
    'Gerber_TopSilkscreenLayer.GTO': drawSilkLayer(),
    'Gerber_BoardOutlineLayer.GKO': outline,
    'Drill_PTH_Through.DRL': drillLines.join('\n'),
    'BOM_JLCPCB.csv': bomCsv,
    'CPL_PickAndPlace.csv': cplCsv,
  };
}

export function buildEasyEdaJsonTs(project: ReturnType<typeof useProjectStore.getState>): string {
  const mmTo10Mil = (mm: number) => Number((mm / 0.254).toFixed(2));
  const payload = {
    editorVersion: '6.5.39',
    docType: '3',
    title: project.projectTitle,
    units: '10mil',
    conversionFactor: 'mm / 0.254',
    canvas: {
      width: mmTo10Mil(project.pcb.boardWidthMm),
      height: mmTo10Mil(project.pcb.boardHeightMm),
    },
    footprints: project.pcb.footprints.map((fp) => ({
      refDes: fp.refDes,
      package: fp.packageName,
      x: mmTo10Mil(fp.xMm),
      y: mmTo10Mil(fp.yMm),
      width: mmTo10Mil(fp.widthMm),
      height: mmTo10Mil(fp.depthMm),
      pads: fp.absPads.map((p) => ({
        pin: p.label,
        net: p.netName ?? '',
        x: mmTo10Mil(p.xMm),
        y: mmTo10Mil(p.yMm),
        drill: mmTo10Mil(p.drillMm),
      })),
    })),
    tracks: project.pcb.traces.map((tr) => ({
      id: tr.id,
      net: tr.netName,
      layer: tr.layer === 'top' ? 1 : 2,
      width: mmTo10Mil(tr.widthMm),
      points: tr.points.map((pt) => [mmTo10Mil(pt.xMm), mmTo10Mil(pt.yMm)]),
    })),
    vias: project.pcb.vias.map((v) => ({
      net: v.netName,
      x: mmTo10Mil(v.xMm),
      y: mmTo10Mil(v.yMm),
      diameter: mmTo10Mil(v.diameterMm),
      drill: mmTo10Mil(v.drillMm),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ManufactureExportModal({ isOpen, onClose }: ManufactureExportModalProps) {
  const store = useProjectStore();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lastStats, setLastStats] = useState<{ engine: string; ms: number; files: number } | null>(null);

  const bomSummary = useMemo(() => {
    const qty = store.components.length;
    const cost = store.totalCostUsd;
    const current = store.totalCurrentMa;
    const pcbEstUsd = 2.0 + (store.pcb.boardWidthMm * store.pcb.boardHeightMm > 10000 ? 3.0 : 0);
    return { qty, cost, current, pcbEstUsd };
  }, [store.components, store.totalCostUsd, store.totalCurrentMa, store.pcb.boardWidthMm, store.pcb.boardHeightMm]);

  if (!isOpen) return null;

  const handleDownloadGerberZip = async () => {
    const t0 = performance.now();
    const state = useProjectStore.getState();
    let files = buildGerberFilesTs(state);
    let engine = 'ts-fallback';

    try {
      const wasm = getWasmEngine();
      const rustFiles = await wasm.generateGerbers({
        projectTitle: state.projectTitle,
        pcb: state.pcb,
        components: state.components,
      });
      if (rustFiles) {
        files = { ...files, ...rustFiles };
        engine = 'rust-wasm';
      }
    } catch {
      // Fallback kept intact
    }

    const zip = new JSZip();
    Object.entries(files).forEach(([name, content]) => zip.file(name, content));
    const blob = await zip.generateAsync({ type: 'blob' });
    const ms = Number((performance.now() - t0).toFixed(2));
    triggerDownload(blob, `${state.projectTitle.replace(/[^a-z0-9-_]/gi, '_') || 'tinkerblocks'}_Gerber_JLCPCB.zip`);
    setLastStats({ engine, ms, files: Object.keys(files).length });
    setStatusMsg(`Exported ${Object.keys(files).length} print-ready Gerber/Excellon/BOM/CPL files in ${ms} ms (${engine}).`);
  };

  const handleDownloadEasyEda = async () => {
    const t0 = performance.now();
    const state = useProjectStore.getState();
    let jsonStr = buildEasyEdaJsonTs(state);
    let engine = 'ts-fallback';

    try {
      const wasm = getWasmEngine();
      const rustJson = await wasm.generateEasyEda({
        projectTitle: state.projectTitle,
        pcb: state.pcb,
      });
      if (rustJson) {
        jsonStr = rustJson;
        engine = 'rust-wasm';
      }
    } catch {
      // Fallback kept intact
    }

    const blob = new Blob([jsonStr], { type: 'application/json' });
    const ms = Number((performance.now() - t0).toFixed(2));
    triggerDownload(blob, `${state.projectTitle.replace(/[^a-z0-9-_]/gi, '_') || 'tinkerblocks'}_EasyEDA.json`);
    setLastStats({ engine, ms, files: 1 });
    setStatusMsg(`Exported EasyEDA JSON (10-mil units) in ${ms} ms (${engine}).`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-label="Manufacture and Export"
        className="w-full max-w-xl bg-[#0F172A] border border-[#334155] rounded-xl shadow-2xl overflow-hidden text-[#F1F5F9]"
      >
        <div className="px-5 py-3.5 border-b border-[#1E293B] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#22D3EE]" />
            <h2 className="text-sm font-bold">Manufacture / Direct Print Export</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-[#1E293B] text-[#94A3B8] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Live BOM Cost & Current Summary */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-[#1E293B]/60 border border-[#334155] p-3">
              <div className="text-[10px] uppercase font-bold text-[#94A3B8]">BOM Cost (Parts)</div>
              <div className="text-lg font-mono font-bold text-emerald-400">${bomSummary.cost.toFixed(2)}</div>
              <div className="text-[10px] text-[#94A3B8]">{bomSummary.qty} components</div>
            </div>
            <div className="rounded-lg bg-[#1E293B]/60 border border-[#334155] p-3">
              <div className="text-[10px] uppercase font-bold text-[#94A3B8]">Est. Current Draw</div>
              <div className="text-lg font-mono font-bold text-cyan-400">{bomSummary.current.toFixed(1)} mA</div>
              <div className="text-[10px] text-[#94A3B8]">Active peak est.</div>
            </div>
            <div className="rounded-lg bg-[#1E293B]/60 border border-[#334155] p-3">
              <div className="text-[10px] uppercase font-bold text-[#94A3B8]">PCB Size (2-Layer)</div>
              <div className="text-lg font-mono font-bold text-amber-400">
                {store.pcb.boardWidthMm}×{store.pcb.boardHeightMm}
              </div>
              <div className="text-[10px] text-[#94A3B8]">mm · ~${bomSummary.pcbEstUsd.toFixed(2)} fab</div>
            </div>
          </div>

          {/* Export cards */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void handleDownloadGerberZip()}
              className="w-full p-3.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 flex items-center justify-between transition-colors cursor-pointer text-left"
            >
              <div className="flex items-start gap-3">
                <Layers className="w-5 h-5 text-cyan-400 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-white">Download JLCPCB / PCBWay Gerber .ZIP</div>
                  <div className="text-[11px] text-[#94A3B8]">
                    RS-274X Top/Bottom Copper, Solder Mask, Silkscreen, Board Outline, Excellon Drill (.drl), BOM (.csv), CPL (.csv)
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-cyan-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadEasyEda()}
              className="w-full p-3.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 flex items-center justify-between transition-colors cursor-pointer text-left"
            >
              <div className="flex items-start gap-3">
                <FileCode2 className="w-5 h-5 text-indigo-400 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-white">Download EasyEDA .JSON</div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Converted from millimeters to 10-mil units (<code className="text-indigo-300">mm / 0.254</code>)
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-indigo-400 shrink-0" />
            </button>
          </div>

          {statusMsg && (
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}
          {lastStats && (
            <div className="text-[10px] font-mono text-[#64748B] flex justify-between">
              <span>Engine: {lastStats.engine}</span>
              <span>Duration: {lastStats.ms} ms · {lastStats.files} file(s)</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
