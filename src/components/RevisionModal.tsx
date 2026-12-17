import { useEffect, useState } from 'react';
import { Check, Copy, Eye, RefreshCw, X } from 'lucide-react';
import { ensureBriefScopeLine } from '../data/demoWorkflow';
import {
  CardContent,
  CustomCardContent,
  RevisionStatus,
} from '../types/storyboard';

interface RevisionModalProps {
  cardId: string;
  cardOrder: number;
  cardTitle: string;
  isCustomCard: boolean;
  originalDemoContent: CardContent | null;
  previewDemoContent: CardContent | null;
  originalCustomContent: CustomCardContent | null;
  previewCustomContent: CustomCardContent | null;
  pinCount: number;
  brief: string;
  revisionStatus: RevisionStatus;
  onUpdateBrief: (cardId: string, brief: string) => void;
  onRebuildBrief: (cardId: string) => void;
  onGeneratePreview: (cardId: string) => void;
  onAcceptRevision: (cardId: string) => void;
  onRejectRevision: (cardId: string) => void;
  onClose: () => void;
}

function DemoContentSnapshot({ content }: { content: CardContent }) {
  return (
    <div className="space-y-3 text-xs">
      <p className="text-slate-200 leading-relaxed">{content.summary}</p>

      {content.workflowSteps && content.workflowSteps.length > 0 && (
        <div className="space-y-2 pt-1">
          {content.workflowSteps.map((step) => (
            <div
              key={step.id}
              className="rounded-md border border-slate-800 bg-[#0B0E14] px-3 py-2"
            >
              <div className="font-semibold text-slate-100">
                <span className="font-mono text-sky-400 mr-1.5">{step.index}.</span>
                {step.label}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{step.detail}</div>
            </div>
          ))}
        </div>
      )}

      {content.bullets.length > 0 && (
        <ul className="space-y-1.5 pt-2 border-t border-slate-800/80">
          {content.bullets.map((bullet, idx) => (
            <li key={idx} className="text-slate-300 leading-relaxed flex gap-2">
              <span className="text-slate-500 shrink-0" aria-hidden="true">
                —
              </span>
              <span>{bullet}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CustomContentSnapshot({ content }: { content: CustomCardContent }) {
  return (
    <div className="space-y-2.5 text-xs">
      <div className="font-display text-sm font-semibold text-slate-100">{content.title}</div>
      {content.body.trim().length > 0 ? (
        <div className="text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
          {content.body}
        </div>
      ) : (
        <div className="text-slate-500 italic">(Empty card body)</div>
      )}
    </div>
  );
}

export function RevisionModal({
  cardId,
  cardOrder,
  cardTitle,
  isCustomCard,
  originalDemoContent,
  previewDemoContent,
  originalCustomContent,
  previewCustomContent,
  pinCount,
  brief,
  revisionStatus,
  onUpdateBrief,
  onRebuildBrief,
  onGeneratePreview,
  onAcceptRevision,
  onRejectRevision,
  onClose,
}: RevisionModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleCopyBrief = async () => {
    const textToCopy = ensureBriefScopeLine(brief);
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const el = document.createElement('textarea');
      el.value = textToCopy;
      el.setAttribute('readonly', '');
      el.style.position = 'absolute';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const hasPreview = isCustomCard
    ? Boolean(previewCustomContent && originalCustomContent)
    : Boolean(previewDemoContent && originalDemoContent);

  const orderPrefix = String(cardOrder).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="revision-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-700/90 bg-[#131822] text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-start justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <span className="font-mono">
                {orderPrefix}. {cardTitle}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>Simulated revision</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>
                {pinCount} {pinCount === 1 ? 'pin' : 'pins'} on this card only
              </span>
            </div>
            <h2 id="revision-modal-title" className="font-display text-lg font-semibold text-slate-100">
              Propose revision for {cardTitle}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              This brief and simulated preview only use this card&apos;s content and pins. Other
              cards are never included or changed.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close revision dialog"
            className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Editable, Copyable Brief */}
          <section aria-labelledby="brief-section-heading" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3
                  id="brief-section-heading"
                  className="font-display text-sm font-semibold text-slate-100"
                >
                  Revision brief
                </h3>
                <p className="text-xs text-slate-400">
                  Edit the brief below or copy it directly. Built strictly from {cardTitle}.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRebuildBrief(cardId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-slate-100 hover:bg-slate-800 rounded-md border border-slate-700/80 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Refresh from pins</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyBrief}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded-md border border-slate-700 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      <span className="text-emerald-300">Copied brief</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy brief</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onGeneratePreview(cardId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 rounded-md transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {hasPreview ? 'Update sample revision' : 'Preview sample revision'}
                  </span>
                </button>
              </div>
            </div>

            <textarea
              aria-label={`Editable revision brief for ${cardTitle}`}
              value={brief}
              onChange={(e) => onUpdateBrief(cardId, e.target.value)}
              rows={8}
              className="w-full rounded-lg border border-slate-700/90 bg-[#0B0E14] px-3.5 py-3 font-mono text-xs leading-relaxed text-slate-200 focus:border-sky-400 focus:outline-none"
            />
          </section>

          {/* Side-by-side Original vs Simulated Sample Revision Preview */}
          {hasPreview ? (
            <section aria-labelledby="comparison-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3
                  id="comparison-heading"
                  className="font-display text-sm font-semibold text-slate-100"
                >
                  Side-by-side comparison
                </h3>
                <span className="text-xs text-slate-400">
                  Original stays unchanged unless you click Accept
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                {/* Original Version */}
                <div className="rounded-lg border border-slate-800 bg-[#0E131D] p-4 flex flex-col">
                  <div className="pb-2.5 mb-3 border-b border-slate-800 flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-slate-200">
                      Original
                    </span>
                    <span className="text-[11px] text-slate-400">Current saved card</span>
                  </div>
                  {isCustomCard && originalCustomContent ? (
                    <CustomContentSnapshot content={originalCustomContent} />
                  ) : (
                    originalDemoContent && <DemoContentSnapshot content={originalDemoContent} />
                  )}
                </div>

                {/* Simulated Sample Revision Preview */}
                <div className="rounded-lg border border-sky-500/50 bg-[#0E1522] p-4 flex flex-col">
                  <div className="pb-2.5 mb-3 border-b border-slate-800 flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-sky-300">
                      Sample revision
                    </span>
                    <span className="text-[11px] text-sky-400 font-medium">
                      Simulated preview · Not applied
                    </span>
                  </div>
                  {isCustomCard && previewCustomContent ? (
                    <CustomContentSnapshot content={previewCustomContent} />
                  ) : (
                    previewDemoContent && <DemoContentSnapshot content={previewDemoContent} />
                  )}
                </div>
              </div>
            </section>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-800 bg-[#0E131D]/60 px-4 py-6 text-center text-xs text-slate-400">
              Review or edit the brief above, then click{' '}
              <strong className="text-slate-200">Preview sample revision</strong> to compare a
              simulated update beside the original.
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-800 bg-[#0F131C] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-400">
            {revisionStatus === 'rejected'
              ? 'Previous preview rejected — original card kept unchanged.'
              : hasPreview
                ? 'Nothing is applied until you click Accept.'
                : 'Changes are saved automatically in your browser.'}
          </span>

          <div className="flex items-center gap-2.5">
            {hasPreview ? (
              <>
                <button
                  type="button"
                  onClick={() => onRejectRevision(cardId)}
                  className="px-4 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 transition-colors cursor-pointer"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => onAcceptRevision(cardId)}
                  className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors cursor-pointer"
                >
                  Accept revision
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 transition-colors cursor-pointer"
              >
                Close
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
