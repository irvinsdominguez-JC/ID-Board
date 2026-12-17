import { FolderPlus, KeyRound, Play, Plus, RotateCcw } from 'lucide-react';
import { BoardMode, DemoRunState } from '../types/storyboard';

interface TopBarProps {
  activeBoard: BoardMode;
  projectName: string | null;
  projectCardCount: number;
  demoState: DemoRunState;
  activeStepLabel: string | null;
  totalPins: number;
  hasApiKey: boolean;
  onSwitchBoard: (mode: BoardMode) => void;
  onOpenNewProject: () => void;
  onOpenAddCard: () => void;
  onOpenSettings: () => void;
  onRunDemo: () => void;
  onResetDemo: () => void;
}

export function TopBar({
  activeBoard,
  projectName,
  projectCardCount,
  demoState,
  activeStepLabel,
  totalPins,
  hasApiKey,
  onSwitchBoard,
  onOpenNewProject,
  onOpenAddCard,
  onOpenSettings,
  onRunDemo,
  onResetDemo,
}: TopBarProps) {
  const demoSummary =
    demoState === 'running'
      ? `Demo · Running${activeStepLabel ? `: ${activeStepLabel}` : ''}`
      : demoState === 'completed'
        ? 'Demo · Sample workflow complete'
        : 'Demo · Ready to simulate';

  const projectSummary = `${projectCardCount} ${projectCardCount === 1 ? 'card' : 'cards'}`;

  return (
    <header className="h-14 shrink-0 border-b border-slate-800/90 bg-[#0F131C] px-6 flex items-center justify-between gap-6 z-20">
      {/* Zone 1: Brand wordmark + Board switcher */}
      <div className="flex items-center gap-4 min-w-0 shrink-0">
        <span className="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          Storyboard
        </span>

        {projectName && (
          <div
            role="tablist"
            aria-label="Board switcher"
            className="flex items-center gap-1 p-1 rounded-lg border border-slate-800 bg-[#0B0E14] shrink-0"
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
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 max-w-[180px] truncate cursor-pointer ${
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

      {/* Zone 2: Clean unboxed metadata */}
      <div className="hidden lg:flex items-center gap-3 text-xs text-slate-400 whitespace-nowrap min-w-0">
        <span className="font-medium text-slate-200 truncate max-w-[260px]">
          {activeBoard === 'demo' ? demoSummary : projectSummary}
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span>Click any card spot to pin a note</span>
        {totalPins > 0 && (
          <>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-mono text-slate-300">
              {totalPins} {totalPins === 1 ? 'pin' : 'pins'}
            </span>
          </>
        )}
      </div>

      {/* Zone 3: Settings, Project & Board Actions */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800/80 hover:bg-slate-800 rounded-lg border border-slate-700/80 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
        >
          <KeyRound
            className={`w-3.5 h-3.5 ${hasApiKey ? 'text-emerald-400' : 'text-slate-400'}`}
            aria-hidden="true"
          />
          <span>Settings</span>
        </button>

        <button
          type="button"
          onClick={onOpenNewProject}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800/80 hover:bg-slate-800 rounded-lg border border-slate-700/80 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
        >
          <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>New project</span>
        </button>

        {activeBoard === 'demo' ? (
          <>
            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 hover:bg-slate-800/80 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={onRunDemo}
              disabled={demoState === 'running'}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer"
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
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add card</span>
          </button>
        )}
      </div>
    </header>
  );
}
