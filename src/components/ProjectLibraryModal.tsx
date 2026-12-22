import { useState, type FormEvent } from 'react';
import { Cloud, HardDrive, FolderOpen, Save, Trash2, X, LogIn } from 'lucide-react';
import type { User } from 'firebase/auth';
import { BOARD_PROFILES, type BoardId, type SavedProject } from '../arduino/types';

interface ProjectLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSignIn: () => Promise<void>;
  currentBoardId: BoardId;
  cloudProjects: SavedProject[];
  localProjects: SavedProject[];
  onSaveProject: (name: string) => Promise<void>;
  onLoadProject: (project: SavedProject) => void;
  onDeleteProject: (project: SavedProject) => Promise<void>;
}

export function ProjectLibraryModal({
  isOpen,
  onClose,
  user,
  onSignIn,
  currentBoardId,
  cloudProjects,
  localProjects,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
}: ProjectLibraryModalProps) {
  const [projectName, setProjectName] = useState('My Arduino Robot');
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSaving(true);
    try {
      await onSaveProject(projectName);
      setStatusMsg(
        user
          ? `Saved "${projectName.trim() || 'Untitled Sketch'}" to your Google Cloud account & browser.`
          : `Saved "${projectName.trim() || 'Untitled Sketch'}" to this browser's local storage.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save project.');
    } finally {
      setIsSaving(false);
    }
  };

  const allProjects = user ? [...cloudProjects, ...localProjects] : localProjects;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
    >
      <div className="w-full max-w-xl bg-white border border-[#E2DDD3] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2DDD3] bg-[#FAF8F4]">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="w-5 h-5 text-[#0284C7]" />
            <h2 id="project-modal-title" className="font-display text-lg font-bold text-[#1E293B]">
              Save &amp; Load Projects
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project library"
            className="p-2 rounded-lg text-[#64748B] hover:bg-[#EAE4D7] hover:text-[#1E293B] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Save Current Form */}
        <form onSubmit={handleSave} className="p-6 border-b border-[#E2DDD3] space-y-3">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>
              Storage target:{' '}
              <strong className="text-[#1E293B]">
                {user ? 'Cloud Firestore + Local Browser' : 'Local Browser Storage'}
              </strong>
            </span>
            <span>Board: {BOARD_PROFILES[currentBoardId].shortLabel}</span>
          </div>

          <div className="flex gap-2.5">
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              maxLength={80}
              placeholder="Name your Arduino project..."
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[#CBD5E1] bg-white text-sm font-medium text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'Saving...' : 'Save Project'}</span>
            </button>
          </div>

          {!user && (
            <div className="flex items-center justify-between gap-3 pt-1 text-xs text-[#475569]">
              <span>Sign in with Google to sync your projects across school computers.</span>
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="inline-flex items-center gap-1.5 text-[#0284C7] hover:underline font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}

          {statusMsg && (
            <div className="text-xs font-medium text-[#059669] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-3 py-2">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="text-xs font-medium text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
              {errorMsg}
            </div>
          )}
        </form>

        {/* Saved Projects List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
          <h3 className="text-xs font-semibold text-[#64748B] mb-2">
            Saved Workspaces ({allProjects.length})
          </h3>

          {allProjects.length === 0 ? (
            <div className="text-center py-10 px-4 border border-dashed border-[#CBD5E1] rounded-xl bg-[#FAF8F4]">
              <p className="text-sm font-medium text-[#475569]">No saved projects yet</p>
              <p className="text-xs text-[#64748B] mt-1">
                Give your current blocks a name above and click Save Project.
              </p>
            </div>
          ) : (
            allProjects.map((proj) => (
              <div
                key={`${proj.source}_${proj.id}`}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[#E2DDD3] hover:border-[#CBD5E1] bg-white transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {proj.source === 'cloud' ? (
                      <Cloud className="w-4 h-4 text-[#0284C7] shrink-0" />
                    ) : (
                      <HardDrive className="w-4 h-4 text-[#64748B] shrink-0" />
                    )}
                    <span className="text-sm font-semibold text-[#1E293B] truncate">
                      {proj.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#64748B] mt-1">
                    <span>{proj.source === 'cloud' ? 'Cloud Firestore' : 'Local Browser'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{BOARD_PROFILES[proj.boardId]?.shortLabel ?? proj.boardId}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {new Date(proj.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onLoadProject(proj);
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#EEF6FF] hover:bg-[#DBEAFE] text-[#0284C7] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteProject(proj)}
                    aria-label={`Delete ${proj.name}`}
                    className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
