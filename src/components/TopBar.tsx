import React, { useState } from 'react';
import { Download, Undo2, Redo2, FilePlus2, Check, Pencil, Home, Sparkles } from 'lucide-react';

interface TopBarProps {
  projectName: string;
  onRename: (name: string) => void;
  onGoHome: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onNewProject: () => void;
  onOpenAiDirector: () => void;
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectName,
  onRename,
  onGoHome,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNewProject,
  onOpenAiDirector,
  onOpenExport,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(projectName);

  const commitName = () => {
    const trimmed = draft.trim();
    if (trimmed) onRename(trimmed);
    else setDraft(projectName);
    setEditing(false);
  };

  return (
    <header className="h-[52px] shrink-0 px-2 sm:px-4 pt-1.5 flex items-center gap-2 select-none z-30">
      <div className="w-full h-full rounded-[18px] ios-glass-chrome border px-2 sm:px-3.5 flex items-center justify-between gap-1.5 sm:gap-2">
        {/* Minimal navigation + editable project name (no logo or app title) */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={onGoHome}
            aria-label="العودة إلى الرئيسية"
            title="الرئيسية"
            className="h-8 w-8 ios-icon-tile hover:bg-white/20 text-white/90 flex items-center justify-center transition-all shrink-0"
          >
            <Home className="w-4 h-4" />
          </button>

          <div className="hidden sm:flex items-center gap-1.5 min-w-0">
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitName();
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commitName}
                  autoFocus
                  aria-label="اسم المشروع"
                  className="bg-white/10 border border-teal-300/60 rounded-xl px-2.5 py-1 text-xs text-white outline-none w-44"
                />
                <button
                  type="submit"
                  aria-label="حفظ اسم المشروع"
                  className="p-1 text-teal-200 hover:bg-white/10 rounded-lg"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraft(projectName);
                  setEditing(true);
                }}
                className="group flex items-center gap-1.5 text-xs font-medium text-white/85 hover:text-white transition-colors truncate max-w-[200px]"
                title="انقر لتغيير اسم المشروع"
              >
                <span className="truncate">{projectName}</span>
                <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-75 shrink-0" />
              </button>
            )}
          </div>
        </div>

        {/* Center Undo/Redo + New Empty Project */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="تراجع"
            title="تراجع (Ctrl+Z)"
            className="h-8 w-8 rounded-xl flex items-center justify-center text-white/85 hover:text-white hover:bg-white/12 disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="إعادة"
            title="إعادة (Ctrl+Shift+Z)"
            className="h-8 w-8 rounded-xl flex items-center justify-center text-white/85 hover:text-white hover:bg-white/12 disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onNewProject}
            aria-label="بدء مشروع فارغ جديد"
            title="تفريغ والبدء من جديد"
            className="hidden sm:flex h-8 px-2.5 rounded-xl items-center gap-1.5 text-xs text-white/75 hover:text-white hover:bg-white/12 transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>بدء جديد</span>
          </button>
        </div>

        {/* Right Actions: AI Director + Export */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenAiDirector}
            className="h-8 px-2.5 sm:px-3.5 rounded-xl bg-white/12 hover:bg-white/20 border border-teal-200/40 text-teal-100 hover:text-white text-[11px] sm:text-xs font-bold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 shadow-[0_0_18px_rgba(94,234,212,0.18)] transition-all"
          >
            <Sparkles className="w-3.5 h-3.5 text-teal-200 shrink-0" />
            <span>ذكاء تعديلات</span>
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="h-8 px-2.5 sm:px-4 rounded-xl ios-accent-btn text-[11px] sm:text-xs font-bold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>تصدير</span>
          </button>
        </div>
      </div>
    </header>
  );
};
