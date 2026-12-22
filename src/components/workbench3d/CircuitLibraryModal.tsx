import { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  Download,
  FolderOpen,
  HardDrive,
  History,
  Pencil,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BOARD_PROFILES, type BoardId } from '../../arduino/types';
import {
  exportCircuitToJsonFile,
  parseImportedCircuitJson,
  type ActiveCircuitDraft,
} from '../../utils/circuitStorage';
import type {
  SavedCircuit,
  StudentPart,
  StudentWire,
} from './studentCircuitTypes';

export interface CircuitLibraryModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  currentCircuitId: string | null;
  currentCircuitName: string;
  currentBoardId: BoardId;
  currentBbCols: number;
  currentParts: StudentPart[];
  currentWires: StudentWire[];
  cloudCircuits: SavedCircuit[];
  localCircuits: SavedCircuit[];
  onSaveCircuitAs: (name: string, saveAsNew: boolean) => Promise<void>;
  onLoadCircuit: (circuit: SavedCircuit) => void;
  onRenameCircuit: (circuit: SavedCircuit, newName: string) => Promise<void>;
  onDeleteCircuit: (circuit: SavedCircuit) => Promise<void>;
  onImportCircuit: (circuit: {
    name: string;
    boardId: BoardId;
    bbCols: number;
    parts: StudentPart[];
    wires: StudentWire[];
  }) => void;
  autosaveDraft?: ActiveCircuitDraft | null;
  onLoadAutosave?: () => void;
  onClearAutosave?: () => void;
}

export function CircuitLibraryModal({
  open,
  onClose,
  user,
  currentCircuitId,
  currentCircuitName,
  currentBoardId,
  currentBbCols,
  currentParts,
  currentWires,
  cloudCircuits,
  localCircuits,
  onSaveCircuitAs,
  onLoadCircuit,
  onRenameCircuit,
  onDeleteCircuit,
  onImportCircuit,
  autosaveDraft = null,
  onLoadAutosave,
  onClearAutosave,
}: CircuitLibraryModalProps) {
  const [nameDraft, setNameDraft] = useState(currentCircuitName || 'My 3D Circuit');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const allCircuits: SavedCircuit[] = user
    ? [
        ...cloudCircuits,
        ...localCircuits.filter((lc) => !cloudCircuits.some((cc) => cc.id === lc.id)),
      ]
    : localCircuits;

  const handleSaveSubmit = async (saveAsNew: boolean) => {
    const clean = nameDraft.trim() || 'Untitled Circuit';
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onSaveCircuitAs(clean, saveAsNew);
      setStatusMsg(
        user
          ? `Saved "${clean}" to your free cloud library.`
          : `Saved "${clean}" to this browser.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save circuit.');
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = parseImportedCircuitJson(text);
      if (!parsed.ok) {
        setErrorMsg(parsed.error);
        return;
      }
      onImportCircuit(parsed.circuit);
      setNameDraft(parsed.circuit.name);
      setStatusMsg(`Imported "${parsed.circuit.name}" (${parsed.circuit.parts.length} parts).`);
    } catch {
      setErrorMsg('Could not read the selected file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="circuit-library-title"
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-xl bg-[#0F172A] border border-[#2C3E50] text-[#E2E8F0] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#131C28] border-b border-[#243447] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0284C7]/20 border border-[#38BDF8]/40 text-[#38BDF8] flex items-center justify-center">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 id="circuit-library-title" className="text-sm font-bold text-white leading-tight">
                3D Circuit Library &amp; Save
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                {user
                  ? 'Free cloud sync enabled + browser backup & JSON export'
                  : 'Saved free in this browser · Sign in anytime to sync across devices'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close circuit library"
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Save Current Circuit Section */}
        <div className="p-4 bg-[#111A27] border-b border-[#243447] space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={80}
              placeholder="Circuit name (e.g. Nano Night Lamp)"
              aria-label="Circuit name"
              className="flex-1 px-3 py-2 rounded-lg bg-[#0B121D] border border-[#2C3E50] focus:border-[#38BDF8] text-xs font-semibold text-white placeholder:text-[#64748B] focus:outline-none"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveSubmit(false)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : currentCircuitId ? 'Save' : 'Save Circuit'}</span>
            </button>
            {currentCircuitId && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveSubmit(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1E293B] hover:bg-[#273549] border border-[#334155] text-[#CBD5E1] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <span>Save Copy</span>
              </button>
            )}
          </div>

          {/* Current bench stats + JSON Export / Import */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
            <div className="font-mono tabular-nums">
              Current: <span className="text-white">{BOARD_PROFILES[currentBoardId]?.shortLabel}</span> ·{' '}
              {currentParts.length} parts · {currentWires.length} wires · {currentBbCols} cols
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportCircuitToJsonFile({
                    name: nameDraft || currentCircuitName,
                    boardId: currentBoardId,
                    bbCols: currentBbCols,
                    parts: currentParts,
                    wires: currentWires,
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#16202E] hover:bg-[#1E2C3E] border border-[#2C3E50] text-[#CBD5E1] text-[11px] font-semibold cursor-pointer"
              >
                <Download className="w-3 h-3 text-[#38BDF8]" />
                <span>Export .json</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#16202E] hover:bg-[#1E2C3E] border border-[#2C3E50] text-[#CBD5E1] text-[11px] font-semibold cursor-pointer"
              >
                <Upload className="w-3 h-3 text-[#34D399]" />
                <span>Import .json</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.circuit.json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  void handleImportFile(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {statusMsg && (
            <div className="px-3 py-1.5 rounded-md bg-[#0D231B] border border-[#22C55E]/50 text-[#86EFAC] text-[11px] font-medium">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="px-3 py-1.5 rounded-md bg-[#2A1015] border border-[#EF4444]/60 text-[#FCA5A5] text-[11px] font-medium">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Saved Circuits List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {autosaveDraft &&
            (autosaveDraft.parts.length > 0 || autosaveDraft.wires.length > 0) &&
            onLoadAutosave && (
              <div className="p-3 rounded-lg border border-[#005F6B] bg-[#0B2229] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#005F6B] text-[10px] font-bold text-white uppercase tracking-wide shrink-0">
                      <History className="w-2.5 h-2.5" />
                      Last Autosave
                    </span>
                    <span className="text-xs font-bold text-white truncate">
                      {autosaveDraft.name || 'Untitled Circuit'}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono text-[#94A3B8] mt-1 tabular-nums">
                    {autosaveDraft.parts.length} parts · {autosaveDraft.wires.length} wires
                    {autosaveDraft.updatedAt
                      ? ` · ${new Date(autosaveDraft.updatedAt).toLocaleString()}`
                      : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onLoadAutosave();
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-md bg-[#005F6B] hover:bg-[#007786] text-white text-[11px] font-bold cursor-pointer"
                  >
                    Open Autosave
                  </button>
                  {onClearAutosave && (
                    <button
                      type="button"
                      onClick={onClearAutosave}
                      title="Discard autosave"
                      className="px-2.5 py-1.5 rounded-md bg-[#16202E] hover:bg-[#3B151C] text-[#94A3B8] hover:text-[#F87171] text-[11px] font-semibold cursor-pointer"
                    >
                      Discard
                    </button>
                  )}
                </div>
              </div>
            )}

          <div className="flex items-center justify-between text-[11px] font-semibold text-[#94A3B8] pb-1">
            <span>Saved Circuits ({allCircuits.length})</span>
            <span>Click Open to load onto the 3D workbench</span>
          </div>

          {allCircuits.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-lg border border-dashed border-[#2C3E50] bg-[#0B121D]">
              <p className="text-xs font-semibold text-[#CBD5E1]">No saved circuits yet</p>
              <p className="text-[11px] text-[#64748B] mt-1">
                Name your breadboard above and click Save Circuit, or import a .circuit.json file.
              </p>
            </div>
          ) : (
            allCircuits.map((ckt) => {
              const isCurrent = ckt.id === currentCircuitId;
              const isRenaming = renamingId === ckt.id;
              const isConfirmingDel = confirmDeleteId === ckt.id;
              return (
                <div
                  key={`${ckt.source}-${ckt.id}`}
                  className={`p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isCurrent
                      ? 'bg-[#12253A] border-[#38BDF8]/70'
                      : 'bg-[#131C28] border-[#243447] hover:border-[#334155]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const clean = renameText.trim();
                          if (clean) {
                            void onRenameCircuit(ckt, clean);
                          }
                          setRenamingId(null);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          maxLength={80}
                          autoFocus
                          className="flex-1 px-2 py-1 rounded bg-[#0B121D] border border-[#38BDF8] text-xs font-semibold text-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Confirm rename"
                          className="p-1.5 rounded bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          aria-label="Cancel rename"
                          className="p-1.5 rounded bg-[#1E293B] text-[#94A3B8] hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-bold text-white truncate">{ckt.name}</span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0B121D] border border-[#243447] text-[10px] font-mono text-[#94A3B8] shrink-0">
                          {ckt.source === 'cloud' ? (
                            <>
                              <Cloud className="w-2.5 h-2.5 text-[#38BDF8]" />
                              Cloud
                            </>
                          ) : (
                            <>
                              <HardDrive className="w-2.5 h-2.5 text-[#FBBF24]" />
                              Local
                            </>
                          )}
                        </span>
                      </div>
                    )}

                    <div className="text-[10.5px] font-mono text-[#94A3B8] mt-1 tabular-nums">
                      {BOARD_PROFILES[ckt.boardId]?.shortLabel ?? ckt.boardId} · {ckt.parts.length}{' '}
                      parts · {ckt.wires.length} wires · {new Date(ckt.updatedAt).toLocaleDateString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isConfirmingDel ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            void onDeleteCircuit(ckt);
                          }}
                          className="px-2.5 py-1 rounded bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded bg-[#1E293B] text-[#CBD5E1] text-[11px] font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onLoadCircuit(ckt);
                            onClose();
                          }}
                          className="px-3 py-1.5 rounded-md bg-[#0284C7] hover:bg-[#0369A1] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          title="Export JSON"
                          aria-label={`Export ${ckt.name}`}
                          onClick={() => exportCircuitToJsonFile(ckt)}
                          className="p-1.5 rounded-md bg-[#16202E] hover:bg-[#1E2C3E] text-[#94A3B8] hover:text-white cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Rename"
                          aria-label={`Rename ${ckt.name}`}
                          onClick={() => {
                            setRenamingId(ckt.id);
                            setRenameText(ckt.name);
                          }}
                          className="p-1.5 rounded-md bg-[#16202E] hover:bg-[#1E2C3E] text-[#94A3B8] hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          aria-label={`Delete ${ckt.name}`}
                          onClick={() => setConfirmDeleteId(ckt.id)}
                          className="p-1.5 rounded-md bg-[#16202E] hover:bg-[#3B151C] text-[#94A3B8] hover:text-[#F87171] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
