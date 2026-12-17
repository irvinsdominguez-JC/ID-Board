import { useEffect, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import { CustomPinNote, PinNote } from '../types/storyboard';

interface PinMarkerProps {
  pin: (PinNote | CustomPinNote) & { stepLabel?: string };
  pinNumber: number;
  isOpen: boolean;
  autoFocus: boolean;
  onToggle: (pinId: string) => void;
  onUpdateText: (pinId: string, text: string) => void;
  onDelete: (pinId: string) => void;
  onClose: () => void;
}

export function PinMarker({
  pin,
  pinNumber,
  isOpen,
  autoFocus,
  onToggle,
  onUpdateText,
  onDelete,
  onClose,
}: PinMarkerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen && autoFocus) {
      const id = window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(id);
    }
  }, [isOpen, autoFocus]);

  // Keep popover inside readable card area by flipping horizontally/vertically near edges
  const placeLeft = pin.xPercent > 58;
  const placeAbove = pin.yPercent > 62;

  return (
    <div
      className="nodrag nopan nowheel no-pin-drop absolute z-30"
      style={{
        left: `${pin.xPercent}%`,
        top: `${pin.yPercent}%`,
        transform: 'translate(-50%, -50%)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle(pin.id);
        }}
        title={pin.text ? `Pin #${pinNumber}: ${pin.text}` : `Pin #${pinNumber}: Click to open note`}
        aria-label={`Pin ${pinNumber}${pin.stepLabel ? ` on ${pin.stepLabel}` : ''}`}
        aria-expanded={isOpen}
        className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold transition-transform duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shadow-md ${
          isOpen
            ? 'bg-amber-400 text-slate-950 scale-110 ring-2 ring-amber-300/60'
            : 'bg-amber-500 text-slate-950 hover:bg-amber-400 hover:scale-105 ring-2 ring-[#131822]'
        }`}
      >
        {pinNumber}
      </button>

      {isOpen && (
        <div
          className={`nodrag nopan nowheel absolute w-64 rounded-lg border border-slate-700 bg-[#18202F] p-3 shadow-2xl z-40 ${
            placeLeft ? 'right-0' : 'left-0'
          } ${placeAbove ? 'bottom-8' : 'top-8'}`}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-700/70">
            <div className="min-w-0 flex items-center gap-1.5 text-xs">
              <span className="font-mono font-semibold text-amber-400 shrink-0">
                Pin #{pinNumber}
              </span>
              {pin.stepLabel && (
                <>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-300 truncate" title={pin.stepLabel}>
                    {pin.stepLabel}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close note"
              className="p-1 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-700/60 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <label className="sr-only" htmlFor={`pin-note-${pin.id}`}>
            Change note for Pin #{pinNumber}
          </label>
          <textarea
            id={`pin-note-${pin.id}`}
            ref={textareaRef}
            value={pin.text}
            onChange={(e) => onUpdateText(pin.id, e.target.value)}
            placeholder="Describe what you want changed here..."
            rows={3}
            className="w-full resize-none rounded-md border border-slate-700 bg-[#0E131D] px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onDelete(pin.id)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              <span>Delete</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 text-[11px] font-semibold bg-slate-200 text-slate-950 hover:bg-white rounded transition-colors cursor-pointer"
            >
              Save note
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
