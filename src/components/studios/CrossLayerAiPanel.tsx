import React, { useState } from 'react';
import { Bot, CheckCircle2, Cpu, Send, Usb, Zap } from 'lucide-react';
import { useProjectStore } from '../../state/projectStateStore';
import {
  buildProjectSnapshotFromCircuit,
  convertComponentsToPcb,
  createAiPartMutation,
  runCadCollisionTsFallback,
  runDrcTsFallback,
} from '../../state/projectStateBridge';
import { isWebSerialSupported } from '../../arduino/flasher';
import type { StudentPart, StudentWire } from '../workbench3d/studentCircuitTypes';

interface CrossLayerAiPanelProps {
  onMutateCircuit?: (parts: StudentPart[], wires: StudentWire[]) => void;
}

export default function CrossLayerAiPanel({ onMutateCircuit }: CrossLayerAiPanelProps) {
  const store = useProjectStore();
  const [prompt, setPrompt] = useState('Add a tactile button on pin D2');
  const [flashStatus, setFlashStatus] = useState<string | null>(null);

  const handleApplyAiPrompt = () => {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    const mutation = createAiPartMutation(trimmed, store.parts, store.wires);
    const snap = buildProjectSnapshotFromCircuit(
      mutation.nextParts,
      mutation.nextWires,
      store.boardId,
      store.cppCode,
    );

    store.syncFromWorkspace({
      boardId: store.boardId,
      parts: mutation.nextParts,
      wires: mutation.nextWires,
      components: snap.components,
      nets: snap.nets,
      ercIssues: snap.ercIssues,
      cppCode: store.cppCode,
      microPythonCode: snap.microPythonCode,
      totalCostUsd: snap.totalCostUsd,
      totalCurrentMa: snap.totalCurrentMa,
    });

    const pcbRes = convertComponentsToPcb(snap.components, store.pcb.boardWidthMm, store.pcb.boardHeightMm);
    const drc = runDrcTsFallback(
      store.pcb.boardWidthMm,
      store.pcb.boardHeightMm,
      store.pcb.clearanceMm,
      pcbRes.footprints,
      store.pcb.traces,
      pcbRes.ratsnest,
    );
    const coll = runCadCollisionTsFallback(
      pcbRes.footprints,
      store.casing.baseHeightMm,
      store.casing.lidHeightMm,
      store.casing.standoffHeightMm,
      store.casing.wallThicknessMm,
      store.pcb.boardWidthMm,
      store.pcb.boardHeightMm,
    );

    store.setPcbState({
      converted: true,
      footprints: pcbRes.footprints,
      ratsnest: pcbRes.ratsnest,
      drcIssues: drc.issues,
      lastDrcMs: drc.durationMs,
    });
    store.setCasingState({
      cutouts: pcbRes.cutouts,
      collisions: coll.collisions,
      lastCheckMs: coll.durationMs,
    });
    store.pushAiLog({
      prompt: trimmed,
      summary: mutation.summary,
      layersAffected: mutation.layersAffected,
    });
    onMutateCircuit?.(mutation.nextParts, mutation.nextWires);
    setPrompt('');
  };

  const handleFlashHardware = async () => {
    const isEsp = store.boardId.startsWith('esp32');
    const protocol = isEsp ? 'esptool-js (ESP32 ROM)' : 'STK500 / Web Serial';
    if (!isWebSerialSupported()) {
      setFlashStatus(
        `Web Serial API not detected in this browser environment. Graceful fallback ready: download generated ${isEsp ? 'MicroPython / ESP bin' : 'Arduino C++ .ino'} or open in Chrome/Edge to flash via ${protocol}.`,
      );
      return;
    }
    try {
      const nav = navigator as unknown as {
        serial: { requestPort(): Promise<unknown> };
      };
      await nav.serial.requestPort();
      setFlashStatus(`Serial port selected. Ready to flash via ${protocol}.`);
    } catch {
      setFlashStatus(`No USB board selected (cancelled or unplugged). Ready to retry with ${protocol}.`);
    }
  };

  return (
    <div className="rounded-lg border border-[#334155] bg-[#0F172A] p-3 space-y-3 text-[#F1F5F9]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
          <Bot className="w-4 h-4" />
          <span>Cross-Layer AI Co-Pilot &amp; Hardware Flash</span>
        </div>
        <button
          type="button"
          onClick={() => void handleFlashHardware()}
          className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1 cursor-pointer"
        >
          <Usb className="w-3.5 h-3.5" /> Flash to Hardware
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleApplyAiPrompt();
          }}
          placeholder="e.g. Add a tactile button on pin D2"
          className="flex-1 px-2.5 py-1.5 rounded bg-[#1E293B] border border-[#334155] text-xs text-white focus:outline-none focus:border-cyan-400"
        />
        <button
          type="button"
          onClick={handleApplyAiPrompt}
          className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" /> Apply
        </button>
      </div>

      {flashStatus && (
        <div className="rounded bg-amber-500/10 border border-amber-500/30 px-2.5 py-2 text-[11px] text-amber-200 flex items-start gap-2">
          <Cpu className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{flashStatus}</span>
        </div>
      )}

      {store.aiLog.length > 0 && (
        <div className="space-y-1.5 max-h-36 overflow-y-auto">
          {store.aiLog.slice(0, 4).map((entry) => (
            <div key={entry.id} className="rounded bg-[#1E293B]/70 border border-[#334155]/60 px-2.5 py-1.5 text-[11px]">
              <div className="flex items-center gap-1 text-emerald-300 font-semibold">
                <CheckCircle2 className="w-3 h-3" /> {entry.summary}
              </div>
              <div className="text-[#94A3B8] flex items-center gap-1 mt-0.5">
                <Zap className="w-3 h-3 text-cyan-400" />
                <span>Synced: {entry.layersAffected.join(' → ')}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
