import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface NewProjectModalProps {
  hasExistingProject: boolean;
  existingProjectName?: string;
  onCreateProject: (name: string, description: string) => void;
  onClose: () => void;
}

export function NewProjectModal({
  hasExistingProject,
  existingProjectName,
  onCreateProject,
  onClose,
}: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    window.setTimeout(() => inputRef.current?.focus(), 20);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreateProject(trimmed, description.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-700/90 bg-[#131822] text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <h2 id="new-project-title" className="font-display text-base font-semibold text-slate-100">
            New project
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new project dialog"
            className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {hasExistingProject && (
            <p className="text-xs text-slate-400 leading-relaxed">
              This replaces your saved project ({existingProjectName}). Your demo board stays
              untouched.
            </p>
          )}

          <div>
            <label htmlFor="project-name-input" className="block text-xs font-medium text-slate-200 mb-1.5">
              Project name
            </label>
            <input
              id="project-name-input"
              ref={inputRef}
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Client onboarding refresh"
              className="w-full rounded-lg border border-slate-700 bg-[#0B0E14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="project-description-input"
              className="block text-xs font-medium text-slate-200 mb-1.5"
            >
              Description <span className="text-slate-500 font-normal">(optional)</span>
            </label>
            <textarea
              id="project-description-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Short note about what this board covers..."
              className="w-full resize-none rounded-lg border border-slate-700 bg-[#0B0E14] px-3 py-2 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-500 hover:bg-sky-400 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
            >
              Create project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface AddCardModalProps {
  onAddCard: (title: string, body: string) => void;
  onClose: () => void;
}

export function AddCardModal({ onAddCard, onClose }: AddCardModalProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    window.setTimeout(() => inputRef.current?.focus(), 20);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    onAddCard(trimmed, body);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-card-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-700/90 bg-[#131822] text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <h2 id="add-card-title" className="font-display text-base font-semibold text-slate-100">
            Add card
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add card dialog"
            className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="new-card-title" className="block text-xs font-medium text-slate-200 mb-1.5">
              Card title
            </label>
            <input
              id="new-card-title"
              ref={inputRef}
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Map current handoffs"
              className="w-full rounded-lg border border-slate-700 bg-[#0B0E14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="new-card-body" className="block text-xs font-medium text-slate-200 mb-1.5">
              Body
            </label>
            <textarea
              id="new-card-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              placeholder="Write multiline details, steps, or notes..."
              className="w-full resize-y rounded-lg border border-slate-700 bg-[#0B0E14] px-3 py-2 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim()}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-500 hover:bg-sky-400 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
            >
              Add card
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
