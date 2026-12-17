import { useEffect, useRef, useState } from 'react';
import { ChevronRight, GitBranch, Loader2, X } from 'lucide-react';
import { BoardMode } from '../types/storyboard';

export interface SelectedSteerTarget {
  id: string;
  title: string;
  hasImage: boolean;
  isDemo: boolean;
}

interface BottomPromptBarProps {
  activeBoard: BoardMode;
  hasCardsOnBoard: boolean;
  selectedTarget: SelectedSteerTarget | null;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onClearSelection: () => void;
  onSubmitSteer: (promptText: string) => void;
}

export function BottomPromptBar({
  activeBoard,
  hasCardsOnBoard,
  selectedTarget,
  isSubmitting,
  errorMessage,
  onClearError,
  onClearSelection,
  onSubmitSteer,
}: BottomPromptBarProps) {
  const [prompt, setPrompt] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (errorMessage) {
      onClearError();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTarget?.id]);

  const trimmed = prompt.trim();
  const canSubmit = Boolean(selectedTarget && trimmed.length > 0 && !isSubmitting);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onSubmitSteer(trimmed);
    setPrompt('');
  };

  const placeholder = selectedTarget
    ? `Steer "${selectedTarget.title}" (e.g., remove call outs from images)...`
    : hasCardsOnBoard
      ? 'Click any card above to select it, then type a direction to branch...'
      : activeBoard === 'project'
        ? 'Add a card first, then select it to branch revisions...'
        : 'Select a card above to branch a revision...';

  return (
    <footer className="shrink-0 border-t border-slate-800/90 bg-[#0F131C] px-4 sm:px-6 py-2.5 z-20">
      <div className="max-w-4xl mx-auto space-y-1.5">
        {/* Selected card context line */}
        <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
          {selectedTarget ? (
            <div className="flex items-center gap-2 min-w-0 truncate">
              <span className="text-slate-400 shrink-0">Steering:</span>
              <span className="font-medium text-sky-300 truncate max-w-[260px]">
                {selectedTarget.title}
              </span>
              <span aria-hidden="true" className="text-slate-600 shrink-0">
                ·
              </span>
              <span className="text-slate-400 truncate">
                {selectedTarget.isDemo
                  ? 'Branches a simulated card with your direction'
                  : selectedTarget.hasImage
                    ? 'Branches a new card & edits concept image'
                    : 'Branches a new card with revised direction'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0 truncate">
              <span className="text-slate-300 font-medium shrink-0">No card selected</span>
              <span aria-hidden="true" className="text-slate-600 shrink-0">
                ·
              </span>
              <span className="text-slate-400 truncate">
                Click any card on the canvas to steer it in a new direction
              </span>
            </div>
          )}

          {selectedTarget && (
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-200 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* Optional validation/API error line */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={onClearError}
              aria-label="Dismiss error"
              className="p-0.5 text-rose-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Always-present prompt input row */}
        <form
          onSubmit={handleSubmit}
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${
            selectedTarget
              ? 'border-slate-700/90 bg-[#0B0E14] focus-within:border-sky-400'
              : 'border-slate-800 bg-[#0B0E14]/70 focus-within:border-slate-600'
          }`}
        >
          <ChevronRight
            className={`w-4 h-4 shrink-0 ${
              selectedTarget ? 'text-sky-400' : 'text-slate-600'
            }`}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              if (errorMessage) onClearError();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                inputRef.current?.blur();
              }
            }}
            aria-label="Steer selected card direction"
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none py-1"
          />
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Branching...</span>
              </>
            ) : (
              <>
                <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Branch card</span>
              </>
            )}
          </button>
        </form>
      </div>
    </footer>
  );
}
