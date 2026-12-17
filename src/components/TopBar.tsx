import { FolderPlus, Play, Plus, RotateCcw } from 'lucide-react';
import { BoardMode, DemoRunState } from '../types/storyboard';

interface TopBarProps {
  activeBoard: BoardMode;
  projectName: string | null;
  demoState: DemoRunState;
  onSwitchBoard: (mode: BoardMode) => void;
  onOpenNewProject: () => void;
  onOpenAddCard: () => void;
  onRunDemo: () => void;
  onResetDemo: () => void;
}

export function TopBar({
  activeBoard,
  projectName,
  demoState,
  onSwitchBoard,
  onOpenNewProject,
  onOpenAddCard,
  onRunDemo,
  onResetDemo,
}: TopBarProps) {
  return (
    <div className="pointer-events-none absolute top-3 inset-x-4 z-20 flex items-center justify-between gap-4">
      {/* Left: Floating board switcher */}
      <div className="pointer-events-auto flex items-center gap-2 min-w-0">
        {projectName && (
          <div
            role="tablist"
            aria-label="Board switcher"
            className="flex items-center gap-1 p-1 rounded-lg border border-slate-700/80 bg-[#131822]/90 backdrop-blur-md shadow-lg shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeBoard === 'demo'}
              onClick={() => onSwitchBoard('demo')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeBoard === 'demo'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Demo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeBoard === 'project'}
              onClick={() => onSwitchBoard('project')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 max-w-[200px] truncate cursor-pointer ${
                activeBoard === 'project'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title={projectName}
            >
              {projectName}
            </button>
          </div>
        )}
      </div>

      {/* Right: Floating project & board action buttons */}
      <div className="pointer-events-auto flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenNewProject}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white bg-[#131822]/90 hover:bg-slate-800 backdrop-blur-md rounded-lg border border-slate-700/80 shadow-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
        >
          <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>New project</span>
        </button>

        {activeBoard === 'demo' ? (
          <>
            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 bg-[#131822]/90 hover:bg-slate-800 backdrop-blur-md rounded-lg border border-slate-700/80 shadow-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={onRunDemo}
              disabled={demoState === 'running'}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 disabled:cursor-not-allowed shadow-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>
                {demoState === 'running'
                  ? 'Running demo...'
                  : demoState === 'completed'
                    ? 'Run demo again'
                    : 'Run demo'}
              </span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onOpenAddCard}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 shadow-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add card</span>
          </button>
        )}
      </div>
    </div>
  );
}
