import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useProjectStore } from '../../state/projectStateStore';
import {
  autoRouteTsFallback,
  convertComponentsToPcb,
  runDrcTsFallback,
} from '../../state/projectStateBridge';
import { getWasmEngine } from '../../workers/tinkerWasmClient';
import ManufactureExportModal from './ManufactureExportModal';

interface PcbStudioProps {
  onOpenCasing?: () => void;
}

export default function PcbStudio({ onOpenCasing }: PcbStudioProps = {}) {
  const {
    components,
    pcb,
    setPcbState,
    moveFootprint,
    setCasingState,
    setActiveStudio,
  } = useProjectStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [showTop, setShowTop] = useState(true);
  const [showBottom, setShowBottom] = useState(true);
  const [showRatsnest, setShowRatsnest] = useState(true);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [engineTag, setEngineTag] = useState<'rust-wasm' | 'ts-fallback'>('ts-fallback');

  const drcErrors = pcb.drcIssues.filter((d) => d.severity === 'error').length;

  const getTransform = useCallback(() => {
    const container = containerRef.current;
    if (!container) return { scale: 6, offsetX: 40, offsetY: 40 };
    const rect = container.getBoundingClientRect();
    const pad = 48;
    const sx = (rect.width - pad * 2) / Math.max(pcb.boardWidthMm, 1);
    const sy = (rect.height - pad * 2) / Math.max(pcb.boardHeightMm, 1);
    const scale = Math.max(2, Math.min(sx, sy, 9));
    return {
      scale,
      offsetX: (rect.width - pcb.boardWidthMm * scale) / 2,
      offsetY: (rect.height - pcb.boardHeightMm * scale) / 2,
    };
  }, [pcb.boardWidthMm, pcb.boardHeightMm]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const rect = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#070D17';
    ctx.fillRect(0, 0, rect.width, rect.height);

    const { scale, offsetX, offsetY } = getTransform();
    const toPx = (xMm: number, yMm: number) => ({
      x: offsetX + xMm * scale,
      y: offsetY + yMm * scale,
    });

    // Millimeter PCB substrate
    const bw = pcb.boardWidthMm * scale;
    const bh = pcb.boardHeightMm * scale;
    ctx.fillStyle = '#0D3B2E';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(offsetX, offsetY, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    // 5mm PCB grid inside board
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 5; x < pcb.boardWidthMm; x += 5) {
      const p1 = toPx(x, 0);
      const p2 = toPx(x, pcb.boardHeightMm);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
    for (let y = 5; y < pcb.boardHeightMm; y += 5) {
      const p1 = toPx(0, y);
      const p2 = toPx(pcb.boardWidthMm, y);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();

    // Dimension labels
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${pcb.boardWidthMm.toFixed(1)} mm`, offsetX + bw / 2 - 22, offsetY - 10);
    ctx.fillText(`${pcb.boardHeightMm.toFixed(1)} mm`, offsetX + bw + 8, offsetY + bh / 2 + 4);

    // Mounting holes
    pcb.mountingHolesMm.forEach((h) => {
      const p = toPx(h.xMm, h.yMm);
      ctx.fillStyle = '#070D17';
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (h.drillMm / 2) * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Bottom Copper Traces (Cyan)
    if (showBottom) {
      pcb.traces
        .filter((t) => t.layer === 'bottom')
        .forEach((tr) => {
          if (tr.points.length < 2) return;
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = Math.max(2, tr.widthMm * scale);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          tr.points.forEach((pt, i) => {
            const p = toPx(pt.xMm, pt.yMm);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.stroke();
        });
    }

    // Top Copper Traces (Red/Coral)
    if (showTop) {
      pcb.traces
        .filter((t) => t.layer === 'top')
        .forEach((tr) => {
          if (tr.points.length < 2) return;
          ctx.strokeStyle = '#FB7185';
          ctx.lineWidth = Math.max(2, tr.widthMm * scale);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          tr.points.forEach((pt, i) => {
            const p = toPx(pt.xMm, pt.yMm);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.stroke();
        });
    }

    // Vias
    pcb.vias.forEach((v) => {
      const p = toPx(v.xMm, v.yMm);
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, (v.diameterMm / 2) * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#070D17';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, (v.drillMm / 2) * scale), 0, Math.PI * 2);
      ctx.fill();
    });

    // Ratsnest lines
    if (showRatsnest && pcb.traces.length < pcb.ratsnest.length) {
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      pcb.ratsnest.forEach((r) => {
        const p1 = toPx(r.x1Mm, r.y1Mm);
        const p2 = toPx(r.x2Mm, r.y2Mm);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      });
      ctx.restore();
    }

    // Footprints + Pads + Silkscreen
    pcb.footprints.forEach((fp) => {
      const topLeft = toPx(fp.xMm - fp.widthMm / 2, fp.yMm - fp.depthMm / 2);
      const fw = fp.widthMm * scale;
      const fh = fp.depthMm * scale;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(topLeft.x, topLeft.y, fw, fh);
      ctx.fillRect(topLeft.x, topLeft.y, fw, fh);

      // RefDes silkscreen
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${fp.refDes} (${fp.kind})`, topLeft.x + 3, topLeft.y - 4);

      // Pads
      fp.absPads.forEach((pad) => {
        const p = toPx(pad.xMm, pad.yMm);
        const pw = Math.max(5, pad.widthMm * scale);
        const ph = Math.max(5, pad.heightMm * scale);
        ctx.fillStyle = pad.netName === 'GND' ? '#38BDF8' : pad.netName === 'VCC_5V' ? '#F43F5E' : '#F59E0B';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.min(pw, ph) / 2, 0, Math.PI * 2);
        ctx.fill();
        if (pad.drillMm > 0) {
          ctx.fillStyle = '#070D17';
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.8, (pad.drillMm / 2) * scale), 0, Math.PI * 2);
          ctx.fill();
        }
      });
    });

    // DRC Markers
    pcb.drcIssues.forEach((issue) => {
      if (issue.xMm === undefined || issue.yMm === undefined) return;
      const p = toPx(issue.xMm, issue.yMm);
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.stroke();
    });
  }, [pcb, showTop, showBottom, showRatsnest, getTransform]);

  useEffect(() => {
    draw();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [draw]);

  const handleConvert = () => {
    const res = convertComponentsToPcb(components, pcb.boardWidthMm, pcb.boardHeightMm);
    setPcbState({
      converted: true,
      footprints: res.footprints,
      ratsnest: res.ratsnest,
      traces: [],
      vias: [],
      drcIssues: [],
    });
    setCasingState({ cutouts: res.cutouts });
  };

  const handleAutoRoute = async () => {
    setBusyAction('route');
    try {
      const wasm = getWasmEngine();
      const rustResult = await wasm.autoRoute({
        boardWidthMm: pcb.boardWidthMm,
        boardHeightMm: pcb.boardHeightMm,
        clearanceMm: pcb.clearanceMm,
        trackWidthMm: pcb.trackWidthMm,
        footprints: pcb.footprints,
        ratsnest: pcb.ratsnest,
      });

      if (rustResult) {
        setEngineTag('rust-wasm');
        setPcbState({
          traces: rustResult.traces,
          vias: rustResult.vias,
          lastRouteMs: rustResult.durationMs,
        });
        // Run DRC immediately after routing
        const drc = await wasm.runDrc({
          boardWidthMm: pcb.boardWidthMm,
          boardHeightMm: pcb.boardHeightMm,
          clearanceMm: pcb.clearanceMm,
          footprints: pcb.footprints,
          traces: rustResult.traces,
          ratsnest: pcb.ratsnest,
        });
        if (drc) {
          setPcbState({ drcIssues: drc.issues, lastDrcMs: drc.durationMs });
        }
      } else {
        setEngineTag('ts-fallback');
        const tsResult = autoRouteTsFallback(pcb.footprints, pcb.ratsnest, pcb.trackWidthMm);
        const drc = runDrcTsFallback(
          pcb.boardWidthMm,
          pcb.boardHeightMm,
          pcb.clearanceMm,
          pcb.footprints,
          tsResult.traces,
          pcb.ratsnest,
        );
        setPcbState({
          traces: tsResult.traces,
          vias: tsResult.vias,
          lastRouteMs: tsResult.durationMs,
          drcIssues: drc.issues,
          lastDrcMs: drc.durationMs,
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunDrc = async () => {
    setBusyAction('drc');
    try {
      const wasm = getWasmEngine();
      const rustDrc = await wasm.runDrc({
        boardWidthMm: pcb.boardWidthMm,
        boardHeightMm: pcb.boardHeightMm,
        clearanceMm: pcb.clearanceMm,
        footprints: pcb.footprints,
        traces: pcb.traces,
        ratsnest: pcb.ratsnest,
      });
      if (rustDrc) {
        setEngineTag('rust-wasm');
        setPcbState({ drcIssues: rustDrc.issues, lastDrcMs: rustDrc.durationMs });
      } else {
        setEngineTag('ts-fallback');
        const tsDrc = runDrcTsFallback(
          pcb.boardWidthMm,
          pcb.boardHeightMm,
          pcb.clearanceMm,
          pcb.footprints,
          pcb.traces,
          pcb.ratsnest,
        );
        setPcbState({ drcIssues: tsDrc.issues, lastDrcMs: tsDrc.durationMs });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const pointerToMm = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { xMm: 0, yMm: 0 };
    const { scale, offsetX, offsetY } = getTransform();
    return {
      xMm: (clientX - rect.left - offsetX) / scale,
      yMm: (clientY - rect.top - offsetY) / scale,
    };
  };

  const onMouseDown = (e: React.MouseEvent) => {
    const { xMm, yMm } = pointerToMm(e.clientX, e.clientY);
    for (let i = pcb.footprints.length - 1; i >= 0; i--) {
      const fp = pcb.footprints[i];
      if (
        xMm >= fp.xMm - fp.widthMm / 2 &&
        xMm <= fp.xMm + fp.widthMm / 2 &&
        yMm >= fp.yMm - fp.depthMm / 2 &&
        yMm <= fp.yMm + fp.depthMm / 2
      ) {
        setDraggingId(fp.partId);
        return;
      }
    }
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!draggingId) return;
    const { xMm, yMm } = pointerToMm(e.clientX, e.clientY);
    moveFootprint(draggingId, Math.round(xMm * 2) / 2, Math.round(yMm * 2) / 2);
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#070D17] text-[#F1F5F9]">
      {/* PCB Toolbar */}
      <div className="h-11 shrink-0 bg-[#0F172A] border-b border-[#1E293B] px-3 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold tracking-wide text-amber-400 uppercase">2D PCB Studio</span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1E293B] text-[#94A3B8]">
            {pcb.footprints.length} footprints · {pcb.traces.length} traces · {pcb.vias.length} vias
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            {engineTag}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleConvert}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-[#00878F] hover:bg-[#00737A] text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5" /> Convert to PCB
          </button>
          <button
            type="button"
            onClick={() => void handleAutoRoute()}
            disabled={busyAction === 'route' || pcb.footprints.length === 0}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> Auto-Route
          </button>
          <button
            type="button"
            onClick={() => void handleRunDrc()}
            disabled={busyAction === 'drc'}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-[#1E293B] hover:bg-[#334155] border border-[#334155] text-[#E2E8F0] inline-flex items-center gap-1 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Run DRC
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Manufacture / Export
          </button>
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 min-h-0 flex">
        <div ref={containerRef} className="flex-1 relative min-w-0">
          <canvas
            ref={canvasRef}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={() => setDraggingId(null)}
            onMouseLeave={() => setDraggingId(null)}
            className="w-full h-full block cursor-grab active:cursor-grabbing"
          />

          {/* Layer toggles pill */}
          <div className="absolute bottom-3 left-3 flex items-center gap-1.5 bg-[#0F172A]/95 border border-[#334155] rounded-lg px-2 py-1.5 text-[11px]">
            <Layers className="w-3.5 h-3.5 text-[#94A3B8]" />
            <button
              type="button"
              onClick={() => setShowTop((v) => !v)}
              className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${showTop ? 'bg-rose-500/25 text-rose-300' : 'text-[#64748B]'}`}
            >
              F.Cu (Top)
            </button>
            <button
              type="button"
              onClick={() => setShowBottom((v) => !v)}
              className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${showBottom ? 'bg-sky-500/25 text-sky-300' : 'text-[#64748B]'}`}
            >
              B.Cu (Bottom)
            </button>
            <button
              type="button"
              onClick={() => setShowRatsnest((v) => !v)}
              className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${showRatsnest ? 'bg-slate-600/40 text-slate-200' : 'text-[#64748B]'}`}
            >
              Ratsnest
            </button>
          </div>
        </div>

        {/* Right DRC + Board Outline Sidebar */}
        <aside className="w-72 shrink-0 bg-[#0F172A] border-l border-[#1E293B] flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[#1E293B] space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">Board Outline (mm)</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="block">
                <span className="text-[10px] text-[#94A3B8]">Width</span>
                <input
                  type="number"
                  min={40}
                  max={250}
                  value={pcb.boardWidthMm}
                  onChange={(e) => setPcbState({ boardWidthMm: Number(e.target.value) || 100 })}
                  className="w-full mt-0.5 px-2 py-1 rounded bg-[#1E293B] border border-[#334155] font-mono text-white"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#94A3B8]">Height</span>
                <input
                  type="number"
                  min={30}
                  max={200}
                  value={pcb.boardHeightMm}
                  onChange={(e) => setPcbState({ boardHeightMm: Number(e.target.value) || 72 })}
                  className="w-full mt-0.5 px-2 py-1 rounded bg-[#1E293B] border border-[#334155] font-mono text-white"
                />
              </label>
            </div>
            <div className="flex justify-between text-[10px] font-mono text-[#94A3B8]">
              <span>Route: {pcb.lastRouteMs !== null ? `${pcb.lastRouteMs.toFixed(2)} ms` : '—'}</span>
              <span>DRC: {pcb.lastDrcMs !== null ? `${pcb.lastDrcMs.toFixed(2)} ms` : '—'}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">Live DRC</h3>
              <span className={`text-[10px] font-bold ${drcErrors > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {drcErrors} error(s)
              </span>
            </div>

            {pcb.drcIssues.length === 0 ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">DRC Passed (0 errors)</p>
                  <p className="text-emerald-200/80 mt-0.5">Clearances and board margins meet JLCPCB 2-layer rules.</p>
                </div>
              </div>
            ) : (
              pcb.drcIssues.map((d) => (
                <div
                  key={d.id}
                  className={`rounded-lg border p-2.5 text-xs ${
                    d.severity === 'error'
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  }`}
                >
                  <div className="font-mono text-[10px] font-bold flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> {d.code}
                  </div>
                  <div className="mt-0.5">{d.message}</div>
                </div>
              ))
            )}

            <button
              type="button"
              onClick={() => {
                setActiveStudio('casing');
                onOpenCasing?.();
              }}
              className="w-full mt-3 px-3 py-2 rounded-lg text-xs font-semibold bg-[#1E293B] hover:bg-[#334155] border border-[#334155] text-cyan-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Open 3D Casing Studio
            </button>
          </div>
        </aside>
      </div>

      <ManufactureExportModal isOpen={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}
