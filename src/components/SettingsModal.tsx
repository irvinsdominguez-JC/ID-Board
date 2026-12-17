import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Trash2, X } from 'lucide-react';

interface SettingsModalProps {
  currentKey: string;
  isRemembered: boolean;
  onSaveKey: (key: string, remember: boolean) => { persisted: boolean; storageError: string | null };
  onClearKey: () => void;
  onClose: () => void;
}

export function SettingsModal({
  currentKey,
  isRemembered,
  onSaveKey,
  onClearKey,
  onClose,
}: SettingsModalProps) {
  const [draftKey, setDraftKey] = useState(currentKey);
  const [remember, setRemember] = useState(isRemembered);
  const [showKey, setShowKey] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'warning'; text: string } | null>(
    null
  );

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    window.setTimeout(() => inputRef.current?.focus(), 20);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftKey.trim();
    if (!trimmed) {
      onClearKey();
      setRemember(false);
      setFeedback({
        type: 'info',
        text: 'Gemini API key cleared from memory and browser storage.',
      });
      return;
    }

    const result = onSaveKey(trimmed, remember);
    if (result.storageError) {
      setRemember(false);
      setFeedback({
        type: 'warning',
        text: result.storageError,
      });
    } else if (result.persisted) {
      setFeedback({
        type: 'info',
        text: 'Key saved and remembered on this browser.',
      });
    } else {
      setFeedback({
        type: 'info',
        text: 'Key saved in memory for this page only. It will clear on reload.',
      });
    }
  };

  const handleClear = () => {
    onClearKey();
    setDraftKey('');
    setRemember(false);
    setFeedback({
      type: 'info',
      text: 'Gemini API key cleared from memory and browser storage.',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-700/90 bg-[#131822] text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <h2 id="settings-modal-title" className="font-display text-base font-semibold text-slate-100">
              Settings
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings dialog"
            className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="gemini-api-key-input"
              className="block text-xs font-medium text-slate-200 mb-1.5"
            >
              Gemini API key
            </label>
            <div className="relative flex items-center">
              <input
                id="gemini-api-key-input"
                ref={inputRef}
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="Paste your Gemini API key"
                className="w-full rounded-lg border border-slate-700 bg-[#0B0E14] pl-3 pr-10 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2 p-1 text-slate-400 hover:text-slate-200 rounded transition-colors cursor-pointer"
              >
                {showKey ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="mt-0.5 rounded border-slate-600 bg-[#0B0E14] text-sky-500 focus:ring-sky-400"
            />
            <span>Remember on this browser</span>
          </label>

          <p className="rounded-lg border border-slate-800 bg-[#0B0E14]/90 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-400">
            Saved only in this browser and sent directly to Google when you run an image. Browser
            storage isn&apos;t a vault: scripts on this site can read it. Only use a dedicated
            personal Gemini key on a trusted copy of this app. Don&apos;t use a work key.
          </p>

          {feedback && (
            <div
              role="status"
              className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                feedback.type === 'warning'
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
                  : 'border-slate-700 bg-slate-800/70 text-slate-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="pt-2 flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 hover:text-rose-200 hover:bg-rose-500/10 rounded-lg border border-slate-800 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-500 hover:bg-sky-400 rounded-lg transition-colors cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
