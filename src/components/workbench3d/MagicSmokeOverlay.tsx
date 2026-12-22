import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Flame, Sparkles, Wrench, X } from 'lucide-react';
import type { CircuitFault } from './studentCircuitTypes';

export interface ProjectedFaultBadge {
  fault: CircuitFault;
  screenX: number;
  screenY: number;
  visible: boolean;
}

interface MagicSmokeOverlayProps {
  badges: ProjectedFaultBadge[];
  onApplyAutoFix: (fault: CircuitFault) => void;
}

/**
 * Kid-friendly floating Magic Smoke badges positioned directly above overloaded/shorted 3D parts.
 * Clicking "Why did this happen? / Auto-Fix" opens a Step-by-Step Fix Preview before mutating the circuit.
 */
export const MagicSmokeOverlay: React.FC<MagicSmokeOverlayProps> = ({
  badges,
  onApplyAutoFix,
}) => {
  const [previewFaultId, setPreviewFaultId] = useState<string | null>(null);

  const activePreviewFault =
    badges.find((b) => b.fault.id === previewFaultId)?.fault ?? null;

  if (badges.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {/* Non-intrusive floating badges anchored above each faulted 3D part */}
      {badges.map(({ fault, screenX, screenY, visible }) => {
        if (!visible) return null;
        const isError = fault.severity === 'error';
        return (
          <div
            key={fault.id}
            style={{
              transform: `translate3d(${Math.round(screenX)}px, ${Math.round(screenY)}px, 0) translate(-50%, -115%)`,
            }}
            className="pointer-events-auto absolute left-0 top-0"
          >
            <div
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 shadow-lg ${
                isError
                  ? 'border-red-500/80 bg-slate-950/95 text-red-100'
                  : 'border-amber-500/80 bg-slate-950/95 text-amber-100'
              }`}
            >
              {isError ? (
                <Flame className="h-4 w-4 shrink-0 text-orange-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              )}
              <div className="flex flex-col leading-tight">
                <span className="text-[11px] font-bold tracking-tight whitespace-nowrap">
                  {fault.title}
                </span>
                {typeof fault.measuredMa === 'number' && (
                  <span className="font-mono text-[10px] tabular-nums text-orange-300">
                    Measured: {fault.measuredMa} mA (Branch Paused)
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewFaultId(fault.id)}
                className="ml-1 inline-flex items-center gap-1 rounded-md bg-orange-500 px-2 py-1 text-[10px] font-bold text-slate-950 transition hover:bg-orange-400 active:scale-95 whitespace-nowrap"
              >
                <Wrench className="h-3 w-3" />
                Why? / Auto-Fix
              </button>
            </div>
          </div>
        );
      })}

      {/* Step-by-Step Fix Preview Modal Card (User-Confirmed UX: Always preview before applying!) */}
      {activePreviewFault && (
        <div className="pointer-events-auto absolute bottom-4 left-1/2 z-30 w-[92%] max-w-md -translate-x-1/2 rounded-xl border border-orange-500/70 bg-slate-950/95 p-4 text-slate-100 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/20 text-orange-400">
                <Flame className="h-4 w-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white">
                  {activePreviewFault.title}
                </h4>
                <p className="text-[11px] text-orange-300">
                  Safe branch protection paused this part — your sim is still running!
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreviewFaultId(null)}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close fix preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-xs leading-relaxed text-slate-200">
            {activePreviewFault.plainExplanation}
          </p>

          <div className="mt-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              Step-by-Step Auto-Fix Preview
            </div>
            <p className="mb-2 text-xs font-medium text-slate-200">
              {activePreviewFault.fixPreview.summary}
            </p>
            <ol className="space-y-1.5 text-xs text-slate-300">
              {activePreviewFault.fixPreview.steps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPreviewFaultId(null)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyAutoFix(activePreviewFault);
                setPreviewFaultId(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Apply Fix
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
