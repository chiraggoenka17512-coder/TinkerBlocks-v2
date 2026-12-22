import { AlertTriangle, Bluetooth, CheckCircle2, Cpu, Download, Loader2, X } from 'lucide-react';
import type { UploadProgress } from '../arduino/flasher';

interface UploadProgressModalProps {
  isOpen: boolean;
  boardLabel: string;
  progress: UploadProgress | null;
  error: string | null;
  hexContent: string;
  byteSize: number;
  onClose: () => void;
  onRetry: () => void;
}

export function UploadProgressModal({
  isOpen,
  boardLabel,
  progress,
  error,
  hexContent,
  byteSize,
  onClose,
  onRetry,
}: UploadProgressModalProps) {
  if (!isOpen) return null;

  const isDone = progress?.step === 'done' && !error;
  const isError = Boolean(error);

  const handleDownloadHex = () => {
    const blob = new Blob([hexContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tinkerblocks_firmware.hex';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E2DDD3] rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2DDD3] bg-[#FAF8F4]">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-[#F97316]" />
            <h2 id="upload-modal-title" className="font-display text-lg font-bold text-[#1E293B]">
              Upload to Arduino
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="p-2 rounded-lg text-[#64748B] hover:bg-[#EAE4D7] hover:text-[#1E293B] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Target: {boardLabel}</span>
            <span className="font-mono tabular-nums">{byteSize} bytes (.hex)</span>
          </div>

          {/* Progress Indicator */}
          {!isError && (
            <div className="space-y-3">
              <div className="w-full h-3 bg-[#F3EFE6] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    isDone ? 'bg-[#059669]' : 'bg-[#F97316]'
                  }`}
                  style={{ width: `${progress?.progressPct ?? 10}%` }}
                />
              </div>

              <div className="flex items-start gap-3 p-4 rounded-xl bg-[#FAF8F4] border border-[#E2DDD3]">
                {isDone ? (
                  <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
                ) : (
                  <Loader2 className="w-5 h-5 text-[#F97316] animate-spin shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#1E293B]">
                    {progress?.message ?? 'Preparing STK500 bootloader upload...'}
                  </p>
                  {!isDone && (
                    <p className="text-xs text-[#64748B]">
                      Tip: Press Reset on your Arduino now if uploading via HC-05 Bluetooth.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Error Box */}
          {isError && (
            <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#DC2626]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>Upload Interrupted</span>
              </div>
              <p className="text-sm text-[#7F1D1D] leading-relaxed">{error}</p>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadHex}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#CBD5E1] hover:bg-[#FAF8F4] text-[#1E293B] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#F97316]" />
              <span>Download .hex</span>
            </button>

            {isError && (
              <button
                type="button"
                onClick={onRetry}
                className="px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                Try Again
              </button>
            )}

            {(isDone || isError) && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#334155] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface BluetoothErrorModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  hexContent: string;
  onClose: () => void;
  onReconnect: () => void;
}

export function BluetoothErrorModal({
  isOpen,
  title,
  message,
  hexContent,
  onClose,
  onReconnect,
}: BluetoothErrorModalProps) {
  if (!isOpen) return null;

  const handleDownloadHex = () => {
    const blob = new Blob([hexContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tinkerblocks_firmware.hex';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bt-error-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E2DDD3] rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#FECACA] bg-[#FEF2F2]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#DC2626]" />
            <h2 id="bt-error-title" className="font-display text-lg font-bold text-[#991B1B]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alert"
            className="p-2 rounded-lg text-[#991B1B] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-[#1E293B] leading-relaxed">{message}</p>

          <div className="p-3.5 rounded-xl bg-[#FAF8F4] border border-[#E2DDD3] space-y-1.5 text-xs text-[#475569]">
            <p className="font-semibold text-[#1E293B]">Quick Classroom Checklist:</p>
            <p>1. Make sure your Arduino or HC-05 module is powered on.</p>
            <p>2. Use Google Chrome or Microsoft Edge for Web Serial / Bluetooth.</p>
            <p>3. Pair HC-05 in your computer Bluetooth settings first (PIN: 1234 or 0000).</p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadHex}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#CBD5E1] hover:bg-[#FAF8F4] text-[#1E293B] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#F97316]" />
              <span>Download .hex</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onReconnect();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Bluetooth className="w-4 h-4" />
              <span>Connect Bluetooth</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
