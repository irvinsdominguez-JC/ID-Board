import { Play, RotateCcw } from 'lucide-react';
import { DemoRunState } from '../types/storyboard';

interface TopBarProps {
  demoState: DemoRunState;
  activeStepLabel: string | null;
  totalPins: number;
  onRunDemo: () => void;
  onResetBoard: () => void;
}

export function TopBar({
  demoState,
  activeStepLabel,
  totalPins,
  onRunDemo,
  onResetBoard,
}: TopBarProps) {
  const statusSummary =
    demoState === 'running'
      ? `Demo · Running${activeStepLabel ? `: ${activeStepLabel}` : ''}`
      : demoState === 'completed'
        ? 'Demo · Sample workflow complete'
        : 'Demo · Ready to simulate';

  return (
    <header className="h-14 shrink-0 border-b border-slate-800/90 bg-[#0F131C] px-6 flex items-center justify-between gap-8 z-20">
      {/* Zone 1: Brand wordmark */}
      <span className="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
        Storyboard
      </span>

      {/* Zone 2: Clean unboxed metadata */}
      <div className="hidden md:flex items-center gap-3 text-xs text-slate-400 whitespace-nowrap shrink-0">
        <span className="font-medium text-slate-200">{statusSummary}</span>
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

      {/* Zone 3: Primary & reset actions */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onResetBoard}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 hover:bg-slate-800/80 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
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
      </div>
    </header>
  );
}
