import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Download,
  Highlighter,
  Loader2,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pencil,
  Square,
  Trash2,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import {
  ImageAnnotationItem,
  ImageAnnotationTool,
  ImageMarkupState,
  NormalizedBox,
  NormalizedPoint,
} from '../types/storyboard';

export interface ImagePreviewPayload {
  imageUrl: string;
  mimeType: string;
  cardTitle: string;
  createdAt: number;
  downloadFilename: string;
  runLabel?: string;
  cardId?: string;
  runId?: string;
  canAnnotate?: boolean;
}

type LightboxTool = 'inspect' | ImageAnnotationTool;

interface DraftStrokeState {
  tool: 'draw' | 'highlight';
  color: string;
  points: NormalizedPoint[];
}

interface DraftBoxState {
  tool: 'box';
  color: string;
  start: NormalizedPoint;
  current: NormalizedPoint;
}

type DraftAnnotation = DraftStrokeState | DraftBoxState;

interface ImageLightboxModalProps {
  preview: ImagePreviewPayload;
  markup?: ImageMarkupState;
  isApplying?: boolean;
  applyError?: string | null;
  onChangeMarkup?: (cardId: string, runId: string, next: ImageMarkupState) => void;
  onApplyMarkupEdit?: (
    cardId: string,
    runId: string,
    markup: ImageMarkupState
  ) => Promise<void> | void;
  onClose: () => void;
}

const MARKUP_COLORS: Array<{ id: string; label: string; hex: string }> = [
  { id: 'rose', label: 'Rose', hex: '#F43F5E' },
  { id: 'amber', label: 'Amber', hex: '#F59E0B' },
  { id: 'sky', label: 'Sky', hex: '#38BDF8' },
  { id: 'emerald', label: 'Emerald', hex: '#10B981' },
];

const EMPTY_MARKUP: ImageMarkupState = {
  annotations: [],
  instruction: '',
};

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(1, Math.max(0, val));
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

function pointsToSvgPolyline(points: NormalizedPoint[]): string {
  return points.map((p) => `${(p.x * 1000).toFixed(2)},${(p.y * 1000).toFixed(2)}`).join(' ');
}

function normalizeBoxFromDrag(start: NormalizedPoint, current: NormalizedPoint): NormalizedBox {
  const x = Math.min(start.x, current.x);
  const y = Math.min(start.y, current.y);
  const width = Math.abs(current.x - start.x);
  const height = Math.abs(current.y - start.y);
  return { x, y, width, height };
}

function getBadgeAnchor(ann: ImageAnnotationItem): NormalizedPoint {
  if (ann.tool === 'box' && ann.box) {
    return { x: ann.box.x, y: ann.box.y };
  }
  const pts = ann.points ?? [];
  if (pts.length > 0) {
    return pts[0];
  }
  return { x: 0.5, y: 0.5 };
}

export function ImageLightboxModal({
  preview,
  markup = EMPTY_MARKUP,
  isApplying = false,
  applyError = null,
  onChangeMarkup,
  onApplyMarkupEdit,
  onClose,
}: ImageLightboxModalProps) {
  const canAnnotate = Boolean(preview.canAnnotate && preview.cardId && preview.runId);

  const [viewMode, setViewMode] = useState<'fit' | 'actual'>('fit');
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | null>(null);

  const [activeTool, setActiveTool] = useState<LightboxTool>('inspect');
  const [selectedColor, setSelectedColor] = useState<string>('#F43F5E');
  const [hasChosenCustomColor, setHasChosenCustomColor] = useState(false);
  const [draft, setDraft] = useState<DraftAnnotation | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    setViewMode('fit');
    setDimensions(null);
    setDraft(null);
  }, [preview.imageUrl]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const measure = () => {
      rafId = window.requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        // Subtract viewport padding (p-4 / p-6 -> ~32px to 48px)
        const pad = window.innerWidth >= 640 ? 48 : 32;
        setViewportSize({
          width: Math.max(120, Math.floor(rect.width - pad)),
          height: Math.max(120, Math.floor(rect.height - pad)),
        });
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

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

  const displayedStageSize = useMemo(() => {
    if (!dimensions) return null;
    if (viewMode === 'actual') {
      return { width: dimensions.width, height: dimensions.height };
    }
    if (!viewportSize) return null;
    const scale = Math.min(
      viewportSize.width / dimensions.width,
      viewportSize.height / dimensions.height
    );
    const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
    return {
      width: Math.max(1, Math.round(dimensions.width * safeScale)),
      height: Math.max(1, Math.round(dimensions.height * safeScale)),
    };
  }, [dimensions, viewMode, viewportSize]);

  const commitMarkup = (next: ImageMarkupState) => {
    if (!canAnnotate || !preview.cardId || !preview.runId || !onChangeMarkup) return;
    onChangeMarkup(preview.cardId, preview.runId, next);
  };

  const handleSelectTool = (tool: LightboxTool) => {
    setActiveTool(tool);
    setDraft(null);
    activePointerIdRef.current = null;
    if (!hasChosenCustomColor) {
      if (tool === 'highlight') setSelectedColor('#F59E0B');
      else if (tool === 'box') setSelectedColor('#38BDF8');
      else if (tool === 'draw') setSelectedColor('#F43F5E');
    }
  };

  const getNormalizedPoint = (clientX: number, clientY: number): NormalizedPoint | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp01((clientX - rect.left) / rect.width),
      y: clamp01((clientY - rect.top) / rect.height),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button !== 0 || !canAnnotate || isApplying) return;

    if (activeTool === 'inspect') {
      return;
    }

    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures
    }

    if (activeTool === 'box') {
      setDraft({
        tool: 'box',
        color: selectedColor,
        start: pt,
        current: pt,
      });
    } else {
      setDraft({
        tool: activeTool,
        color: selectedColor,
        points: [pt],
      });
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draft || activePointerIdRef.current !== e.pointerId) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;

    if (draft.tool === 'box') {
      setDraft((prev) => (prev && prev.tool === 'box' ? { ...prev, current: pt } : prev));
      return;
    }

    setDraft((prev) => {
      if (!prev || prev.tool === 'box') return prev;
      const last = prev.points[prev.points.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.004) {
        return prev;
      }
      return {
        ...prev,
        points: [...prev.points, pt],
      };
    });
  };

  const finalizeDraft = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draft || activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    const currentDraft = draft;
    setDraft(null);

    const id = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (currentDraft.tool === 'box') {
      const box = normalizeBoxFromDrag(currentDraft.start, currentDraft.current);
      if (box.width < 0.015 || box.height < 0.015) {
        return;
      }
      const nextItem: ImageAnnotationItem = {
        id,
        tool: 'box',
        color: currentDraft.color,
        box,
        note: '',
      };
      commitMarkup({
        ...markup,
        annotations: [...markup.annotations, nextItem],
      });
      return;
    }

    const pts =
      currentDraft.points.length === 1
        ? [
            currentDraft.points[0],
            {
              x: clamp01(currentDraft.points[0].x + 0.004),
              y: clamp01(currentDraft.points[0].y + 0.004),
            },
          ]
        : currentDraft.points;

    const nextItem: ImageAnnotationItem = {
      id,
      tool: currentDraft.tool,
      color: currentDraft.color,
      points: pts,
      note: '',
    };
    commitMarkup({
      ...markup,
      annotations: [...markup.annotations, nextItem],
    });
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!canAnnotate || activeTool === 'inspect') {
      setViewMode((prev) => (prev === 'fit' ? 'actual' : 'fit'));
    }
  };

  const handleUndo = () => {
    if (markup.annotations.length === 0 || isApplying) return;
    commitMarkup({
      ...markup,
      annotations: markup.annotations.slice(0, -1),
    });
  };

  const handleClearAll = () => {
    if (isApplying) return;
    setDraft(null);
    commitMarkup({ annotations: [], instruction: '' });
  };

  const handleInstructionChange = (instruction: string) => {
    commitMarkup({
      ...markup,
      instruction,
    });
  };

  const handleApplyClick = () => {
    if (!canAnnotate || !preview.cardId || !preview.runId || !onApplyMarkupEdit || isApplying) {
      return;
    }
    onApplyMarkupEdit(preview.cardId, preview.runId, markup);
  };

  const timestampLabel = formatTimestamp(preview.createdAt);
  const hasAnythingToApply =
    markup.annotations.length > 0 || markup.instruction.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/92 backdrop-blur-xs text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lightbox-image-title"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <header
        className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 border-b border-slate-800/90 bg-[#0E131D]/95 shrink-0"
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

      {/* Markup Toolkit Bar */}
      {canAnnotate && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 border-b border-slate-800/80 bg-[#111723] shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded-lg border border-slate-800 bg-[#0B0E14] p-0.5"
              role="group"
              aria-label="Image markup tools"
            >
              <button
                type="button"
                onClick={() => handleSelectTool('inspect')}
                aria-pressed={activeTool === 'inspect'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTool === 'inspect'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MousePointer2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Inspect</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTool('draw')}
                aria-pressed={activeTool === 'draw'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTool === 'draw'
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Draw</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTool('highlight')}
                aria-pressed={activeTool === 'highlight'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTool === 'highlight'
                    ? 'bg-amber-500/20 text-amber-200 ring-1 ring-inset ring-amber-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Highlight</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTool('box')}
                aria-pressed={activeTool === 'box'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTool === 'box'
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add box</span>
              </button>
            </div>

            <div className="h-5 w-px bg-slate-800 mx-0.5 hidden sm:block" aria-hidden="true" />

            {/* Color Picker */}
            <div className="inline-flex items-center gap-1.5" role="group" aria-label="Ink color">
              {MARKUP_COLORS.map((swatch) => {
                const isSelected = selectedColor === swatch.hex;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-label={`Select ${swatch.label} markup color`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedColor(swatch.hex);
                      setHasChosenCustomColor(true);
                    }}
                    className={`w-6 h-6 rounded-md border flex items-center justify-center transition-all cursor-pointer ${
                      isSelected
                        ? 'border-white ring-2 ring-sky-400/60 scale-105'
                        : 'border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-xs"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  </button>
                );
              })}
            </div>

            <div className="h-5 w-px bg-slate-800 mx-0.5 hidden sm:block" aria-hidden="true" />

            <button
              type="button"
              onClick={handleUndo}
              disabled={markup.annotations.length === 0 || isApplying}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-800 bg-[#0B0E14] text-slate-300 hover:text-white hover:border-slate-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={handleClearAll}
              disabled={!hasAnythingToApply || isApplying}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-800 bg-[#0B0E14] text-slate-300 hover:text-rose-200 hover:border-rose-500/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>

          <div className="text-xs text-slate-400">
            {activeTool === 'inspect' ? (
              <span>Click image to toggle zoom, or choose Draw / Highlight / Add box.</span>
            ) : activeTool === 'box' ? (
              <span className="text-sky-300">Click and drag on the image to place a target box.</span>
            ) : activeTool === 'highlight' ? (
              <span className="text-amber-300">Drag across an area to highlight it for AI.</span>
            ) : (
              <span className="text-sky-300">Draw directly on the image to sketch or point out edits.</span>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Image Viewport */}
      <div
        ref={viewportRef}
        className={`flex-1 min-h-0 flex p-4 sm:p-6 ${
          viewMode === 'actual' ? 'overflow-auto' : 'items-center justify-center overflow-hidden'
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={finalizeDraft}
          onPointerCancel={finalizeDraft}
          onClick={handleStageClick}
          style={
            displayedStageSize
              ? {
                  width: `${displayedStageSize.width}px`,
                  height: `${displayedStageSize.height}px`,
                }
              : undefined
          }
          title={
            !canAnnotate || activeTool === 'inspect'
              ? viewMode === 'fit'
                ? 'Click image to inspect at 1:1 full resolution'
                : 'Click image to fit screen'
              : 'Drag on image to create markup'
          }
          className={`relative shrink-0 select-none rounded-lg border border-slate-800/80 bg-[#0B0E14] shadow-2xl overflow-hidden ${
            viewMode === 'actual' ? 'm-auto' : ''
          } ${
            canAnnotate && activeTool !== 'inspect'
              ? 'cursor-crosshair touch-none'
              : viewMode === 'fit'
                ? 'cursor-zoom-in'
                : 'cursor-zoom-out'
          }`}
        >
          <img
            src={preview.imageUrl}
            alt={`${preview.cardTitle} fullscreen concept image`}
            referrerPolicy="no-referrer"
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
              }
            }}
            className={
              displayedStageSize
                ? 'block w-full h-full object-contain pointer-events-none select-none'
                : 'block max-w-full max-h-full w-auto h-auto object-contain pointer-events-none select-none'
            }
          />

          {/* Normalized Vector Markup Layer */}
          {canAnnotate && (markup.annotations.length > 0 || draft !== null) && (
            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              {markup.annotations.map((ann) => {
                if (ann.tool === 'box' && ann.box) {
                  const bx = ann.box.x * 1000;
                  const by = ann.box.y * 1000;
                  const bw = ann.box.width * 1000;
                  const bh = ann.box.height * 1000;
                  return (
                    <g key={ann.id}>
                      <rect
                        x={bx}
                        y={by}
                        width={bw}
                        height={bh}
                        fill={ann.color}
                        fillOpacity={0.12}
                        stroke="#0B0E14"
                        strokeWidth={4.5}
                        vectorEffect="non-scaling-stroke"
                      />
                      <rect
                        x={bx}
                        y={by}
                        width={bw}
                        height={bh}
                        fill="none"
                        stroke={ann.color}
                        strokeWidth={2.5}
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  );
                }

                const pts = ann.points ?? [];
                if (pts.length === 0) return null;
                const polyPoints = pointsToSvgPolyline(pts);

                if (ann.tool === 'highlight') {
                  return (
                    <polyline
                      key={ann.id}
                      points={polyPoints}
                      fill="none"
                      stroke={ann.color}
                      strokeOpacity={0.4}
                      strokeWidth={22}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                }

                return (
                  <g key={ann.id}>
                    <polyline
                      points={polyPoints}
                      fill="none"
                      stroke="#0B0E14"
                      strokeOpacity={0.8}
                      strokeWidth={5.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    <polyline
                      points={polyPoints}
                      fill="none"
                      stroke={ann.color}
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                );
              })}

              {/* Active Drag Preview */}
              {draft?.tool === 'box' && (() => {
                const b = normalizeBoxFromDrag(draft.start, draft.current);
                return (
                  <rect
                    x={b.x * 1000}
                    y={b.y * 1000}
                    width={b.width * 1000}
                    height={b.height * 1000}
                    fill={draft.color}
                    fillOpacity={0.14}
                    stroke={draft.color}
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })()}

              {draft && draft.tool !== 'box' && draft.points.length > 0 && (
                <polyline
                  points={pointsToSvgPolyline(draft.points)}
                  fill="none"
                  stroke={draft.color}
                  strokeOpacity={draft.tool === 'highlight' ? 0.45 : 1}
                  strokeWidth={draft.tool === 'highlight' ? 22 : 3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
          )}

          {/* Unstretched Crisp Numbered Badges */}
          {canAnnotate && markup.annotations.length > 0 && (
            <div className="pointer-events-none absolute inset-0">
              {markup.annotations.map((ann, idx) => {
                const anchor = getBadgeAnchor(ann);
                return (
                  <div
                    key={`badge-${ann.id}`}
                    style={{
                      left: `${(anchor.x * 100).toFixed(2)}%`,
                      top: `${(anchor.y * 100).toFixed(2)}%`,
                      backgroundColor: ann.color,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-[#0B0E14] text-[#0B0E14] font-mono text-[10px] font-bold flex items-center justify-center shadow"
                  >
                    {idx + 1}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Prompt Bar */}
      {canAnnotate && (
        <footer
          className="shrink-0 border-t border-slate-800/90 bg-[#0E131D]/95 px-4 sm:px-6 py-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="max-w-4xl mx-auto space-y-1.5">
            {applyError && (
              <div
                role="alert"
                className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200"
              >
                {applyError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (hasAnythingToApply && !isApplying) {
                  handleApplyClick();
                }
              }}
              className="flex items-center gap-2 rounded-lg border border-slate-700/90 bg-[#0B0E14] px-3 py-1.5 focus-within:border-sky-400 transition-colors"
            >
              <ChevronRight className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <input
                id="lightbox-overall-markup-instruction"
                type="text"
                disabled={isApplying}
                value={markup.instruction}
                onChange={(e) => handleInstructionChange(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                aria-label="Describe changes for marked image"
                placeholder={
                  markup.annotations.length > 0
                    ? `Describe what to change for your ${markup.annotations.length} ${
                        markup.annotations.length === 1 ? 'mark' : 'marks'
                      } (e.g., remove callouts in #1, brighten highlighted area)...`
                    : 'Draw, highlight, or box on the image above, then describe what AI should change...'
                }
                className="min-w-0 flex-1 bg-transparent text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none py-1 disabled:opacity-60"
              />
              {markup.annotations.length > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-sky-300 shrink-0">
                  {markup.annotations.length} {markup.annotations.length === 1 ? 'mark' : 'marks'}
                </span>
              )}
              <button
                type="submit"
                disabled={!hasAnythingToApply || isApplying}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Applying...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Apply edits</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </footer>
      )}
    </div>
  );
}
