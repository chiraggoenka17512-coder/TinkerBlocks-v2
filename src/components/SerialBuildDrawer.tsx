import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Cpu, Send, Terminal, Trash2 } from 'lucide-react';
import type { CompiledAvrResult } from '../arduino/avrHexCompiler';
import type { SerialLogEntry } from './VirtualCircuit';

interface SerialBuildDrawerProps {
  compiledHex: CompiledAvrResult;
  serialLogs: SerialLogEntry[];
  onClearLogs: () => void;
  onSendSerial: (text: string) => void;
}

export function SerialBuildDrawer({
  compiledHex,
  serialLogs,
  onClearLogs,
  onSendSerial,
}: SerialBuildDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'serial' | 'build'>('serial');
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen && activeSubTab === 'serial') {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [serialLogs, isOpen, activeSubTab]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendSerial(trimmed);
    setInput('');
  };

  return (
    <div className="shrink-0 border-t border-[#CBD5E1] bg-[#0F172A] text-[#E2E8F0]">
      {/* Drawer Toggle Header */}
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold hover:bg-[#1E293B] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
          <span className="text-[#F8FAFC] truncate">Serial Monitor &amp; Build Info</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-[11px] font-medium text-[#FB923C] tabular-nums">
            {compiledHex.byteSize} B
          </span>
          {isOpen ? (
            <ChevronDown className="w-4 h-4 text-[#94A3B8]" />
          ) : (
            <ChevronUp className="w-4 h-4 text-[#94A3B8]" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-[#334155]">
          {/* Sub-Tabs */}
          <div className="flex items-center justify-between px-3 py-1.5 bg-[#1E293B] border-b border-[#334155]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveSubTab('serial')}
                className={`px-2 py-1 rounded-[4px] text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeSubTab === 'serial'
                    ? 'bg-[#0F172A] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Serial ({serialLogs.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('build')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-[4px] text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeSubTab === 'build'
                    ? 'bg-[#0F172A] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <Cpu className="w-3 h-3 text-[#FB923C]" />
                <span>ATmega328P ({compiledHex.wordCount}w)</span>
              </button>
            </div>

            {activeSubTab === 'serial' && serialLogs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {activeSubTab === 'serial' ? (
            <>
              <div className="h-32 overflow-y-auto px-3 py-2 font-mono text-[11.5px] space-y-1">
                {serialLogs.length === 0 ? (
                  <div className="text-[#64748B] italic py-4 text-center">
                    115200 baud ready. Serial Print or Pushbutton events appear here.
                  </div>
                ) : (
                  serialLogs.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2">
                      <span className="text-[#64748B] tabular-nums shrink-0">{entry.time}</span>
                      <span
                        className={`font-semibold shrink-0 ${
                          entry.direction === 'TX'
                            ? 'text-[#34D399]'
                            : entry.direction === 'RX'
                              ? 'text-[#38BDF8]'
                              : 'text-[#FBBF24]'
                        }`}
                      >
                        {entry.direction}
                      </span>
                      <span className="text-[#E2E8F0] break-all">{entry.text}</span>
                    </div>
                  ))
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={handleSubmit}
                className="flex items-center gap-1.5 px-2.5 py-2 border-t border-[#334155] bg-[#1E293B]"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Send serial text..."
                  className="flex-1 min-w-0 px-2.5 py-1 rounded-[6px] bg-[#0F172A] border border-[#334155] font-mono text-[11.5px] text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
                />
                <button
                  type="submit"
                  aria-label="Send serial message"
                  className="px-2.5 py-1 rounded-[6px] bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </>
          ) : (
            <div className="h-44 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-5 text-[#94A3B8] space-y-0.5">
              <div className="text-[#CBD5E1] font-semibold pb-1 border-b border-[#1E293B] mb-1 tabular-nums">
                ATmega328P Flash: {compiledHex.byteSize} bytes ({compiledHex.wordCount} AVR words)
              </div>
              {compiledHex.disassemblyPreview.map((entry, idx) => (
                <div key={idx} className="tabular-nums">
                  {entry}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
