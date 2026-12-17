import { useEffect, useState } from 'react';
import { Download, Maximize2, Minimize2, X } from 'lucide-react';

export interface ImagePreviewPayload {
  imageUrl: string;
  mimeType: string;
  cardTitle: string;
  createdAt: number;
  downloadFilename: string;
  runLabel?: string;
}

interface ImageLightboxModalProps {
  preview: ImagePreviewPayload;
  onClose: () => void;
}

function formatTimestamp(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function ImageLightboxModal({ preview, onClose }: ImageLightboxModalProps) {
  const [viewMode, setViewMode] = useState<'fit' | 'actual'>('fit');
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    setViewMode('fit');
    setDimensions(null);
  }, [preview.imageUrl]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const timestampLabel = formatTimestamp(preview.createdAt);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-xs text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lightbox-image-title"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <header
        className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800/90 bg-[#0E131D]/95 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <h2
            id="lightbox-image-title"
            className="font-display text-sm font-semibold text-slate-100 truncate"
          >
            {preview.cardTitle}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
            {preview.runLabel && (
              <>
                <span className="text-slate-300">{preview.runLabel}</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
              </>
            )}
            {timestampLabel && (
              <>
                <span className="font-mono tabular-nums">{timestampLabel}</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
              </>
            )}
            <span className="font-mono">{preview.mimeType}</span>
            {dimensions && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-300">
                  {dimensions.width} × {dimensions.height} px
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="inline-flex items-center rounded-lg border border-slate-800 bg-[#0B0E14] p-0.5"
            role="group"
            aria-label="Image zoom mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('fit')}
              aria-pressed={viewMode === 'fit'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'fit'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fit screen</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('actual')}
              aria-pressed={viewMode === 'actual'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'actual'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Full resolution (1:1)</span>
            </button>
          </div>

          <a
            href={preview.imageUrl}
            download={preview.downloadFilename}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close fullscreen preview"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700/80 bg-[#131822] hover:bg-slate-800 text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>
      </header>

      {/* Fullscreen Image Viewport */}
      <div
        className={`flex-1 min-h-0 flex p-4 sm:p-6 ${
          viewMode === 'actual' ? 'overflow-auto' : 'items-center justify-center overflow-hidden'
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <img
          src={preview.imageUrl}
          alt={`${preview.cardTitle} fullscreen concept image`}
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            setViewMode((prev) => (prev === 'fit' ? 'actual' : 'fit'));
          }}
          title={
            viewMode === 'fit'
              ? 'Click image to inspect at 1:1 full resolution'
              : 'Click image to fit screen'
          }
          className={
            viewMode === 'fit'
              ? 'max-w-full max-h-full w-auto h-auto object-contain rounded-lg border border-slate-800/80 bg-[#0B0E14] shadow-2xl cursor-zoom-in'
              : 'm-auto max-w-none max-h-none w-auto h-auto rounded-lg border border-slate-800/80 bg-[#0B0E14] shadow-2xl cursor-zoom-out'
          }
        />
      </div>
    </div>
  );
}
