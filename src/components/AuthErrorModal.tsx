import { RefreshCw, ShieldAlert, X } from 'lucide-react';

interface AuthErrorModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onClose: () => void;
  onRetry?: () => void;
  retryLabel?: string;
}

export function AuthErrorModal({
  isOpen,
  title,
  message,
  onClose,
  onRetry,
  retryLabel = 'Try Again',
}: AuthErrorModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-error-title"
    >
      <div className="w-full max-w-md bg-white border border-[#CBD5E1] rounded-[6px] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#FECACA] bg-[#FEF2F2]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0" />
            <h2 id="auth-error-title" className="font-display text-base font-bold text-[#991B1B]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close error dialog"
            className="p-1.5 rounded-[6px] text-[#991B1B] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#1E293B] leading-relaxed break-words">{message}</p>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[6px] border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] text-xs font-semibold transition-colors cursor-pointer"
            >
              Dismiss
            </button>

            {onRetry && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRetry();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] bg-[#005F6B] hover:bg-[#004A54] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{retryLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
