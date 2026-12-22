import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useProjectStore } from '../../state/projectStateStore';
import { createDemoStarterCircuit, runTsErc } from '../../state/projectStateBridge';
import { getWasmEngine } from '../../workers/tinkerWasmClient';

interface SchematicStudioProps {
  onLoadDemoCircuit?: (parts: ReturnType<typeof createDemoStarterCircuit>['parts'], wires: ReturnType<typeof createDemoStarterCircuit>['wires']) => void;
  onConvertToPcb?: () => void;
}

export default function SchematicStudio({ onLoadDemoCircuit, onConvertToPcb }: SchematicStudioProps) {
  const {
    components,
    nets,
    wires,
    ercIssues,
    lastErcMs,
    boardId,
    schematicPositions,
    setSchematicPosition,
    setErcResults,
    setActiveStudio,
  } = useProjectStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 20, y: 20 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragPartId, setDragPartId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isRunningErc, setIsRunningErc] = useState(false);

  const errorCount = ercIssues.filter((i) => i.severity === 'error').length;
  const warnCount = ercIssues.filter((i) => i.severity === 'warning').length;

  const pinAnchorMap = useMemo(() => {
    const map = new Map<string, { x: number; y: number; side: 'left' | 'right'; label: string }>();
    components.forEach((comp) => {
      const pos = schematicPositions[comp.id] ?? { x: 180, y: 160 };
      const isMcu = comp.kind === 'arduino';
      const w = isMcu ? 150 : 104;
      const h = Math.max(68, comp.pins.length * 22 + 24);
      comp.pins.forEach((pin, idx) => {
        const isLeft = isMcu ? idx % 2 === 1 : idx === 0;
        const rowIdx = isMcu ? Math.floor(idx / 2) : idx;
        const rowsOnSide = isMcu ? Math.ceil(comp.pins.length / 2) : comp.pins.length;
        const yStep = h / (rowsOnSide + 1);
        const px = isLeft ? pos.x - w / 2 - 16 : pos.x + w / 2 + 16;
        const py = pos.y - h / 2 + yStep * (rowIdx + 1);
        map.set(pin.pinId, { x: px, y: py, side: isLeft ? 'left' : 'right', label: pin.label });
      });
    });
    return map;
  }, [components, schematicPositions]);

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
    ctx.fillStyle = '#0B1220';
    ctx.fillRect(0, 0, rect.width, rect.height);

    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    // Subtle schematic grid (20px = 2.54mm logical pitch)
    const grid = 20;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1 / zoom;
    const startX = -Math.ceil(pan.x / zoom / grid) * grid - 200;
    const endX = startX + rect.width / zoom + 600;
    const startY = -Math.ceil(pan.y / zoom / grid) * grid - 200;
    const endY = startY + rect.height / zoom + 600;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += grid) {
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += grid) {
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
    ctx.stroke();

    // Draw orthogonal Manhattan wires
    wires.forEach((w, idx) => {
      const a = pinAnchorMap.get(w.fromSocketId);
      const b = pinAnchorMap.get(w.toSocketId);
      if (!a || !b) return;
      const isGnd = /gnd/i.test(w.label ?? '') || /gnd/i.test(w.fromSocketId) || /gnd/i.test(w.toSocketId);
      const isPwr = /5v|3\.3v|vcc/i.test(w.label ?? '') || /5v|vcc/i.test(w.fromSocketId);
      ctx.strokeStyle = isGnd ? '#64748B' : isPwr ? '#F43F5E' : '#38BDF8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const midX = (a.x + b.x) / 2 + ((idx % 3) - 1) * 14;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(midX, a.y);
      ctx.lineTo(midX, b.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Junction dots
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
      ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
      ctx.fill();

      if (w.label) {
        ctx.fillStyle = '#E2E8F0';
        ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(w.label, midX + 4, (a.y + b.y) / 2 - 4);
      }
    });

    // Draw symbols
    components.forEach((comp) => {
      const pos = schematicPositions[comp.id] ?? { x: 180, y: 160 };
      const isMcu = comp.kind === 'arduino';
      const w = isMcu ? 150 : 104;
      const h = Math.max(68, comp.pins.length * 22 + 24);
      const x = pos.x - w / 2;
      const y = pos.y - h / 2;
      const isSelected = comp.id === selectedId;
      const hasIssue = ercIssues.some((e) => e.partId === comp.id);

      // Symbol body
      ctx.fillStyle = isMcu ? '#0F2933' : '#111827';
      ctx.strokeStyle = isSelected ? '#22D3EE' : hasIssue ? '#F59E0B' : isMcu ? '#14B8A6' : '#475569';
      ctx.lineWidth = isSelected ? 2.5 : 1.75;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fill();
      ctx.stroke();

      // RefDes & title
      ctx.fillStyle = '#22D3EE';
      ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(comp.refDes, x + 8, y - 6);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(comp.kind.toUpperCase(), x + 10, y + 18);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(comp.packageName, x + 10, y + 32);

      // Pins
      comp.pins.forEach((pin) => {
        const anchor = pinAnchorMap.get(pin.pinId);
        if (!anchor) return;
        const bodyEdgeX = anchor.side === 'left' ? x : x + w;
        ctx.strokeStyle = pin.type === 'power' ? '#F43F5E' : pin.type === 'ground' ? '#94A3B8' : '#38BDF8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(bodyEdgeX, anchor.y);
        ctx.lineTo(anchor.x, anchor.y);
        ctx.stroke();

        // Pin endpoint circle
        ctx.fillStyle = pin.netName ? '#10B981' : '#334155';
        ctx.beginPath();
        ctx.arc(anchor.x, anchor.y, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Pin label
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = anchor.side === 'left' ? 'left' : 'right';
        ctx.fillText(pin.label, anchor.side === 'left' ? x + 8 : x + w - 8, anchor.y + 3);
        ctx.textAlign = 'left';

        // GND / Power glyph
        if (pin.type === 'ground') {
          const gx = anchor.x + (anchor.side === 'left' ? -10 : 10);
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(anchor.x, anchor.y);
          ctx.lineTo(gx, anchor.y);
          ctx.moveTo(gx, anchor.y);
          ctx.lineTo(gx, anchor.y + 8);
          ctx.moveTo(gx - 7, anchor.y + 8);
          ctx.lineTo(gx + 7, anchor.y + 8);
          ctx.moveTo(gx - 4, anchor.y + 12);
          ctx.lineTo(gx + 4, anchor.y + 12);
          ctx.stroke();
        }
      });
    });

    ctx.restore();
  }, [components, wires, schematicPositions, selectedId, ercIssues, pinAnchorMap, zoom, pan]);

  useEffect(() => {
    draw();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [draw]);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const pt = toWorld(e.clientX, e.clientY);
    for (let i = components.length - 1; i >= 0; i--) {
      const comp = components[i];
      const pos = schematicPositions[comp.id] ?? { x: 180, y: 160 };
      const w = comp.kind === 'arduino' ? 150 : 104;
      const h = Math.max(68, comp.pins.length * 22 + 24);
      if (pt.x >= pos.x - w / 2 && pt.x <= pos.x + w / 2 && pt.y >= pos.y - h / 2 && pt.y <= pos.y + h / 2) {
        setSelectedId(comp.id);
        setDragPartId(comp.id);
        setDragOffset({ x: pt.x - pos.x, y: pt.y - pos.y });
        return;
      }
    }
    setSelectedId(null);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragPartId) return;
    const pt = toWorld(e.clientX, e.clientY);
    setSchematicPosition(dragPartId, Math.round((pt.x - dragOffset.x) / 10) * 10, Math.round((pt.y - dragOffset.y) / 10) * 10);
  };

  const handleMouseUp = () => setDragPartId(null);

  const handleRunErc = async () => {
    setIsRunningErc(true);
    try {
      const t0 = performance.now();
      const worker = getWasmEngine();
      const res = await worker.runErc({ components, nets, wires });
      if (res) {
        setErcResults(res.issues, res.durationMs);
      } else {
        setErcResults(runTsErc(components, nets, wires), Number((performance.now() - t0).toFixed(2)));
      }
    } catch {
      setErcResults(runTsErc(components, nets, wires), 0.2);
    } finally {
      setIsRunningErc(false);
    }
  };

  const handleLoadDemo = () => {
    const demo = createDemoStarterCircuit(boardId);
    onLoadDemoCircuit?.(demo.parts, demo.wires);
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#0B1220] text-[#F1F5F9]">
      {/* Top Toolbar */}
      <div className="h-11 shrink-0 bg-[#0F172A] border-b border-[#1E293B] px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold tracking-wide text-[#22D3EE] uppercase">2D Schematic Studio</span>
          <span className="text-[11px] px-2 py-0.5 rounded bg-[#1E293B] text-[#94A3B8]">
            {components.length} parts · {nets.length} nets
          </span>
          {errorCount > 0 ? (
            <span className="text-[11px] px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1">
              <ShieldAlert className="w-3 h-3" /> {errorCount} ERC Error(s)
            </span>
          ) : warnCount > 0 ? (
            <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> {warnCount} Warning(s)
            </span>
          ) : (
            <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> ERC Clean
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {components.length === 0 && (
            <button
              type="button"
              onClick={handleLoadDemo}
              className="px-2.5 py-1 rounded text-xs font-semibold bg-[#00878F] hover:bg-[#00737A] text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Load LED Demo
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleRunErc()}
            disabled={isRunningErc}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-[#1E293B] hover:bg-[#334155] border border-[#334155] text-[#E2E8F0] inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRunningErc ? 'animate-spin' : ''}`} /> Run ERC
          </button>
          <button
            type="button"
            onClick={() => {
              onConvertToPcb?.();
              setActiveStudio('pcb');
            }}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5" /> Convert to PCB
          </button>
          <div className="w-px h-4 bg-[#334155] mx-0.5" />
          <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))} className="p-1 rounded hover:bg-[#1E293B] cursor-pointer" title="Zoom Out">
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(2.2, z + 0.15))} className="p-1 rounded hover:bg-[#1E293B] cursor-pointer" title="Zoom In">
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => { setZoom(1); setPan({ x: 20, y: 20 }); }} className="px-1.5 py-0.5 rounded text-[11px] hover:bg-[#1E293B] text-[#94A3B8] cursor-pointer">
            Reset
          </button>
        </div>
      </div>

      {/* Main Split: Canvas + Live ERC Inspector */}
      <div className="flex-1 min-h-0 flex">
        <div ref={containerRef} className="flex-1 relative min-w-0">
          <canvas
            ref={canvasRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            className="w-full h-full block cursor-grab active:cursor-grabbing"
          />
          {components.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="bg-[#0F172A]/95 border border-[#334155] rounded-xl p-6 text-center max-w-sm pointer-events-auto shadow-2xl">
                <Sparkles className="w-7 h-7 text-[#22D3EE] mx-auto mb-2" />
                <h3 className="text-sm font-bold text-white mb-1">No circuit components synced yet</h3>
                <p className="text-xs text-[#94A3B8] mb-3">
                  Spawn parts in the 3D Lab or load a wired Arduino + LED + 220Ω starter circuit to inspect the live schematic and ERC.
                </p>
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#00878F] hover:bg-[#00737A] text-white cursor-pointer"
                >
                  Load Wired Arduino + LED Demo
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="w-72 shrink-0 bg-[#0F172A] border-l border-[#1E293B] flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[#1E293B]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">Live ERC Inspector</h3>
              {lastErcMs !== null && (
                <span className="text-[10px] font-mono text-emerald-400">{lastErcMs.toFixed(2)} ms</span>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {ercIssues.length === 0 ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">All electrical rules passed</p>
                  <p className="text-emerald-200/80 mt-0.5">No shorted rails, floating LED pins, or missing current-limiting resistors detected.</p>
                </div>
              </div>
            ) : (
              ercIssues.map((issue) => (
                <div
                  key={issue.id}
                  className={`rounded-lg border p-2.5 text-xs ${
                    issue.severity === 'error'
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                      : issue.severity === 'warning'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                        : 'border-sky-500/30 bg-sky-500/10 text-sky-200'
                  }`}
                >
                  <div className="font-mono text-[10px] font-bold mb-0.5">{issue.code}</div>
                  <div>{issue.message}</div>
                </div>
              ))
            )}

            <div className="pt-3 border-t border-[#1E293B]">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-2">Active Nets ({nets.length})</h4>
              <div className="space-y-1.5">
                {nets.map((n) => (
                  <div key={n.name} className="px-2 py-1.5 rounded bg-[#1E293B]/60 border border-[#334155]/60 flex items-center justify-between text-[11px]">
                    <span className="font-mono font-semibold text-cyan-300 flex items-center gap-1">
                      <Zap className="w-3 h-3" /> {n.name}
                    </span>
                    <span className="text-[#94A3B8]">{n.members.length} pins</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
