import { useEffect, useRef, useState } from 'react';
import { Handle, Node, NodeProps, Position, useReactFlow } from '@xyflow/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  History,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Maximize2,
  Pencil,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  CardImageRunView,
  CardImageStatus,
  CardShape,
  CustomCard,
  CustomCardRevisionState,
  CustomPinNote,
  ImageMarkupState,
} from '../types/storyboard';
import { ImagePreviewPayload } from './ImageLightboxModal';
import { PinMarker } from './PinMarker';

export interface CardLayoutUpdate {
  width?: number;
  height?: number | null;
  shape?: CardShape;
}

const DEFAULT_CARD_WIDTH = 368;
const MIN_CARD_WIDTH = 260;
const MAX_CARD_WIDTH = 720;
const MIN_CARD_HEIGHT = 220;
const MAX_CARD_HEIGHT = 960;

const CARD_SHAPE_STYLES: Record<
  CardShape,
  {
    label: string;
    outerClass: string;
    surfaceTopClass: string;
    previewClass: string;
  }
> = {
  rounded: {
    label: 'Rounded',
    outerClass: 'rounded-xl',
    surfaceTopClass: 'rounded-t-xl',
    previewClass: 'rounded-[4px]',
  },
  sharp: {
    label: 'Sharp',
    outerClass: 'rounded-none',
    surfaceTopClass: 'rounded-t-none',
    previewClass: 'rounded-none',
  },
  soft: {
    label: 'Soft',
    outerClass: 'rounded-[28px]',
    surfaceTopClass: 'rounded-t-[28px]',
    previewClass: 'rounded-full',
  },
  leaf: {
    label: 'Leaf',
    outerClass: 'rounded-tl-[28px] rounded-br-[28px] rounded-tr-md rounded-bl-md',
    surfaceTopClass: 'rounded-tl-[28px] rounded-tr-md',
    previewClass: 'rounded-tl-[6px] rounded-br-[6px] rounded-tr-[1px] rounded-bl-[1px]',
  },
};

const CARD_SHAPE_ORDER: CardShape[] = ['rounded', 'sharp', 'soft', 'leaf'];

const CARD_SIZE_PRESETS: Array<{
  id: string;
  label: string;
  width: number;
  height: number | null;
}> = [
  { id: 'compact', label: 'Compact', width: 280, height: null },
  { id: 'standard', label: 'Standard', width: 368, height: null },
  { id: 'wide', label: 'Wide', width: 480, height: null },
  { id: 'square', label: 'Square', width: 380, height: 380 },
  { id: 'tall', label: 'Tall', width: 340, height: 480 },
];

function clampNumber(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(val)));
}

export interface CustomNodeData extends Record<string, unknown> {
  card: CustomCard;
  pins: CustomPinNote[];
  openPinId: string | null;
  newlyCreatedPinId: string | null;
  revisionState: CustomCardRevisionState;
  imageRuns: CardImageRunView[];
  imageStatus: CardImageStatus;
  markupByRunId?: Record<string, ImageMarkupState>;
  allowRunImage?: boolean;
  isHistoryLoading?: boolean;
  historyError?: string | null;
  isPinning?: boolean;
  onSelectCard: (cardId: string) => void;
  onTogglePinMode?: (cardId: string) => void;
  onAddPin: (cardId: string, xPercent: number, yPercent: number) => void;
  onTogglePin: (pinId: string) => void;
  onUpdatePinText: (pinId: string, text: string) => void;
  onDeletePin: (pinId: string) => void;
  onClosePin: () => void;
  onSaveCard: (cardId: string, title: string, body: string, layout?: CardLayoutUpdate) => void;
  onOpenRevision: (cardId: string) => void;
  onRunImage: (cardId: string, mode: 'edit' | 'fresh') => void;
  onOpenImagePreview: (payload: ImagePreviewPayload) => void;
}

export type CustomFlowNode = Node<CustomNodeData, 'customCard'>;

function formatRunTimestamp(ts: number): string {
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

function buildDownloadFilename(cardTitle: string, runId: string, idx: number, ext: string): string {
  const slug = cardTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const suffix = idx > 0 ? `-${idx + 1}` : '';
  return `${slug || 'concept'}-${runId.slice(-6)}${suffix}.${ext}`;
}

export function CustomCardNode({ data, selected }: NodeProps<CustomFlowNode>) {
  const {
    card,
    pins,
    openPinId,
    newlyCreatedPinId,
    revisionState,
    imageRuns,
    imageStatus,
    markupByRunId,
    allowRunImage = true,
    isHistoryLoading = false,
    historyError = null,
    isPinning = false,
    onSelectCard,
    onTogglePinMode,
    onAddPin,
    onTogglePin,
    onUpdatePinText,
    onDeletePin,
    onClosePin,
    onSaveCard,
    onRunImage,
    onOpenImagePreview,
  } = data;

  const { getZoom } = useReactFlow();
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(card.title);
  const [draftBody, setDraftBody] = useState(card.body);
  const [draftWidth, setDraftWidth] = useState<number>(card.width ?? DEFAULT_CARD_WIDTH);
  const [draftHeight, setDraftHeight] = useState<number | null>(card.height ?? null);
  const [widthInput, setWidthInput] = useState<string>(String(card.width ?? DEFAULT_CARD_WIDTH));
  const [heightInput, setHeightInput] = useState<string>(
    card.height ? String(card.height) : ''
  );
  const [draftShape, setDraftShape] = useState<CardShape>(card.shape ?? 'rounded');
  const [isResizing, setIsResizing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const cardContainerRef = useRef<HTMLDivElement | null>(null);
  const cardSurfaceRef = useRef<HTMLDivElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isEditing) {
      const nextWidth = card.width ?? DEFAULT_CARD_WIDTH;
      const nextHeight = card.height ?? null;
      setDraftTitle(card.title);
      setDraftBody(card.body);
      setDraftWidth(nextWidth);
      setDraftHeight(nextHeight);
      setWidthInput(String(nextWidth));
      setHeightInput(nextHeight ? String(nextHeight) : '');
      setDraftShape(card.shape ?? 'rounded');
    }
  }, [card.title, card.body, card.width, card.height, card.shape, isEditing]);

  useEffect(() => {
    if (isEditing) {
      window.setTimeout(() => titleInputRef.current?.focus(), 20);
    } else {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
      setIsResizing(false);
    }
  }, [isEditing]);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    };
  }, []);

  const handleStartDragResize = (
    axis: 'x' | 'y' | 'xy',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    resizeCleanupRef.current?.();

    const zoom = Math.max(0.1, getZoom() || 1);
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startWidth = draftWidth;
    const containerRect = cardContainerRef.current?.getBoundingClientRect();
    const measuredCardHeight = containerRect ? containerRect.height / zoom : 320;
    const startHeight =
      draftHeight ?? clampNumber(measuredCardHeight, MIN_CARD_HEIGHT, MAX_CARD_HEIGHT);

    setIsResizing(true);

    const handleMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startClientX) / zoom;
      const dy = (moveEvent.clientY - startClientY) / zoom;
      if (axis === 'x' || axis === 'xy') {
        const nextW = clampNumber(startWidth + dx, MIN_CARD_WIDTH, MAX_CARD_WIDTH);
        setDraftWidth(nextW);
        setWidthInput(String(nextW));
      }
      if (axis === 'y' || axis === 'xy') {
        const nextH = clampNumber(startHeight + dy, MIN_CARD_HEIGHT, MAX_CARD_HEIGHT);
        setDraftHeight(nextH);
        setHeightInput(String(nextH));
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      resizeCleanupRef.current = null;
      setIsResizing(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    resizeCleanupRef.current = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEditing || !isPinning) return;
    const target = e.target as HTMLElement;
    if (target.closest('.no-pin-drop')) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEditing || !isPinning || !pointerStartRef.current) return;
    const start = pointerStartRef.current;
    pointerStartRef.current = null;

    const distance = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (distance >= 5) return;

    const target = e.target as HTMLElement;
    if (target.closest('.no-pin-drop')) return;

    const surface = cardSurfaceRef.current;
    if (!surface) return;

    const rect = surface.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;

    const xPercent = Math.min(96, Math.max(4, Number(rawX.toFixed(2))));
    const yPercent = Math.min(96, Math.max(4, Number(rawY.toFixed(2))));

    onAddPin(card.id, xPercent, yPercent);
  };

  const handleStartEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClosePin();
    if (isPinning) {
      onTogglePinMode?.(card.id);
    }
    const nextWidth = card.width ?? DEFAULT_CARD_WIDTH;
    const nextHeight = card.height ?? null;
    setDraftTitle(card.title);
    setDraftBody(card.body);
    setDraftWidth(nextWidth);
    setDraftHeight(nextHeight);
    setWidthInput(String(nextWidth));
    setHeightInput(nextHeight ? String(nextHeight) : '');
    setDraftShape(card.shape ?? 'rounded');
    setIsEditing(true);
  };

  const handleCancelEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextWidth = card.width ?? DEFAULT_CARD_WIDTH;
    const nextHeight = card.height ?? null;
    setDraftTitle(card.title);
    setDraftBody(card.body);
    setDraftWidth(nextWidth);
    setDraftHeight(nextHeight);
    setWidthInput(String(nextWidth));
    setHeightInput(nextHeight ? String(nextHeight) : '');
    setDraftShape(card.shape ?? 'rounded');
    setIsEditing(false);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const cleanedTitle = draftTitle.trim() || 'Untitled card';
    const parsedWidth = Number(widthInput.trim());
    const finalWidth = Number.isFinite(parsedWidth) && parsedWidth > 0
      ? clampNumber(parsedWidth, MIN_CARD_WIDTH, MAX_CARD_WIDTH)
      : clampNumber(draftWidth, MIN_CARD_WIDTH, MAX_CARD_WIDTH);
    const trimmedHeight = heightInput.trim();
    const parsedHeight = trimmedHeight ? Number(trimmedHeight) : NaN;
    const finalHeight =
      trimmedHeight && Number.isFinite(parsedHeight) && parsedHeight > 0
        ? clampNumber(parsedHeight, MIN_CARD_HEIGHT, MAX_CARD_HEIGHT)
        : draftHeight !== null && !trimmedHeight
          ? null
          : draftHeight !== null
            ? clampNumber(draftHeight, MIN_CARD_HEIGHT, MAX_CARD_HEIGHT)
            : null;
    onSaveCard(card.id, cleanedTitle, draftBody, {
      width: finalWidth,
      height: finalHeight,
      shape: draftShape,
    });
    setIsEditing(false);
  };

  const activeWidth = isEditing ? draftWidth : card.width ?? DEFAULT_CARD_WIDTH;
  const activeHeight = isEditing ? draftHeight : card.height ?? null;
  const activeShape: CardShape = isEditing ? draftShape : card.shape ?? 'rounded';
  const shapeMeta = CARD_SHAPE_STYLES[activeShape] ?? CARD_SHAPE_STYLES.rounded;
  const widthGrowth = Math.max(0, (activeWidth - DEFAULT_CARD_WIDTH) / DEFAULT_CARD_WIDTH);
  const heightGrowth = activeHeight !== null ? Math.max(0, (activeHeight - 320) / 360) : 0;
  const textScale = Math.min(1.85, Math.max(1, 1 + Math.max(widthGrowth, heightGrowth) * 0.75));
  const scaledTitlePx = `${(16 * textScale).toFixed(2)}px`;
  const scaledBodyPx = `${(12 * textScale).toFixed(2)}px`;
  const scaledSubtlePx = `${(11 * textScale).toFixed(2)}px`;
  const scaledKickerPx = `${(12 * Math.min(textScale, 1.35)).toFixed(2)}px`;
  const scaledInputPx = `${(12 * Math.min(textScale, 1.55)).toFixed(2)}px`;

  const borderClass =
    card.isBranching || imageStatus.isRunning
      ? 'border-sky-500/80 ring-1 ring-sky-400/30'
      : selected
        ? 'border-sky-400/90 ring-1 ring-sky-400/40'
        : 'border-slate-800';
  const orderLabel = String(card.order).padStart(2, '0');
  const latestRun = imageRuns.length > 0 ? imageRuns[0] : null;
  const latestSavedRun = imageRuns.find((run) => run.savedToDb && run.images.length > 0) ?? null;
  const latestSavedImage = latestSavedRun?.images[0] ?? null;
  const hasSavedReference = Boolean(latestSavedRun && latestSavedImage);
  const latestSavedMarkup = latestSavedRun ? markupByRunId?.[latestSavedRun.id] : undefined;
  const latestSavedMarkCount = latestSavedMarkup?.annotations.length ?? 0;
  const hasLatestSavedMarkup =
    latestSavedMarkCount > 0 || Boolean(latestSavedMarkup?.instruction.trim());

  return (
    <div
      ref={cardContainerRef}
      data-card-shape={activeShape}
      data-text-scale={textScale.toFixed(3)}
      onClickCapture={() => onSelectCard(card.id)}
      style={{
        width: `${activeWidth}px`,
        minHeight: activeHeight ? `${activeHeight}px` : undefined,
      }}
      className={`relative flex flex-col ${shapeMeta.outerClass} border ${borderClass} bg-[#131822] text-slate-100 shadow-xl transition-colors duration-150 select-none`}
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={false}
        className="!w-2.5 !h-2.5 !opacity-0 !pointer-events-none"
      />
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="!w-2.5 !h-2.5 !opacity-0 !pointer-events-none"
      />

      {isEditing && (
        <>
          <button
            type="button"
            aria-label="Resize card width"
            title="Drag to resize card width"
            onPointerDown={(e) => handleStartDragResize('x', e)}
            className="no-pin-drop nodrag nopan nowheel absolute top-6 -right-1.5 bottom-6 w-3 flex items-center justify-center cursor-ew-resize group z-20"
          >
            <span className="w-1 h-10 rounded-full bg-slate-600/80 group-hover:bg-sky-400 transition-colors" />
          </button>
          <button
            type="button"
            aria-label="Resize card height"
            title="Drag to resize card height"
            onPointerDown={(e) => handleStartDragResize('y', e)}
            className="no-pin-drop nodrag nopan nowheel absolute left-6 -bottom-1.5 right-6 h-3 flex items-center justify-center cursor-ns-resize group z-20"
          >
            <span className="h-1 w-10 rounded-full bg-slate-600/80 group-hover:bg-sky-400 transition-colors" />
          </button>
          <button
            type="button"
            aria-label="Resize card width and height"
            title="Drag corner to resize card"
            onPointerDown={(e) => handleStartDragResize('xy', e)}
            className="no-pin-drop nodrag nopan nowheel absolute -right-1.5 -bottom-1.5 w-4 h-4 rounded-sm bg-sky-500 border border-slate-950 hover:bg-sky-400 shadow cursor-nwse-resize z-30"
          />
          {isResizing && (
            <div className="pointer-events-none absolute -top-7 right-0 rounded bg-[#0B0E14] border border-sky-500/60 px-2 py-0.5 text-[11px] font-mono tabular-nums text-sky-300 shadow-lg z-30">
              {activeWidth} × {activeHeight ? `${activeHeight}px` : 'Auto'}
            </div>
          )}
        </>
      )}

      {/* Pin Coordinate Surface: Header + Body ONLY so image results & history never shift pin coordinates */}
      <div
        ref={cardSurfaceRef}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        className={`relative flex-1 flex flex-col ${shapeMeta.surfaceTopClass} transition-colors ${
          isPinning && !isEditing
            ? 'cursor-crosshair ring-1 ring-inset ring-amber-400/50 bg-amber-500/[0.03]'
            : ''
        }`}
      >
        {/* Card Header */}
        <div
          className={`${
            activeShape === 'soft' || activeShape === 'leaf' ? 'px-5' : 'px-4'
          } pt-4 pb-3 border-b border-slate-800/90 flex items-start justify-between gap-3`}
        >
          <div className="min-w-0 flex-1">
            <div
              style={{ fontSize: scaledKickerPx }}
              className="flex items-center gap-2 text-slate-400 mb-1"
            >
              <span className="font-mono text-slate-400">{orderLabel}.</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-300 font-medium">Card</span>
              {card.parentCardId && (
                <>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-sky-400 font-medium">Branched</span>
                </>
              )}
              {revisionState.acceptedCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-sky-400 font-medium">
                    Revised ({revisionState.acceptedCount})
                  </span>
                </>
              )}
            </div>
            {!isEditing && (
              <>
                <h2
                  style={{ fontSize: scaledTitlePx }}
                  className="font-display font-semibold text-slate-100 leading-snug break-words"
                >
                  {card.title}
                </h2>
                {card.steerPrompt && (
                  <p
                    style={{ fontSize: scaledSubtlePx }}
                    className="text-slate-400 mt-1 leading-snug break-words"
                  >
                    Direction: {card.steerPrompt}
                  </p>
                )}
              </>
            )}
          </div>

          {!isEditing && !card.isBranching && (
            <div
              className="no-pin-drop nodrag nopan flex items-center gap-1.5 shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-pressed={isPinning}
                title={
                  isPinning
                    ? 'Click an area on this card to place a pin, or click again to cancel'
                    : 'Click to place a pin note on this card'
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePinMode?.(card.id);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  isPinning
                    ? 'border-amber-400/70 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-slate-700/80 bg-[#1A2130] text-slate-300 hover:border-amber-400/70 hover:text-amber-200'
                }`}
              >
                <MapPin className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                <span>
                  {isPinning
                    ? 'Placing pin'
                    : pins.length === 0
                      ? 'Pin'
                      : `Pin (${pins.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={handleStartEdit}
                aria-label={`Edit ${card.title}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-slate-100 hover:bg-slate-800 rounded-md border border-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-3 h-3" aria-hidden="true" />
                <span>Edit</span>
              </button>
            </div>
          )}
        </div>

        {/* Card Body */}
        {isEditing ? (
          <form
            noValidate
            onSubmit={handleSaveEdit}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            className="no-pin-drop nodrag nopan nowheel px-4 py-3.5 space-y-3"
          >
            <div>
              <label
                htmlFor={`edit-title-${card.id}`}
                className="block text-[11px] font-medium text-slate-400 mb-1"
              >
                Title
              </label>
              <input
                id={`edit-title-${card.id}`}
                ref={titleInputRef}
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Card title"
                style={{ fontSize: scaledInputPx }}
                className="w-full rounded-md border border-slate-700 bg-[#0B0E14] px-2.5 py-1.5 font-medium text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`edit-body-${card.id}`}
                className="block text-[11px] font-medium text-slate-400 mb-1"
              >
                Body
              </label>
              <textarea
                id={`edit-body-${card.id}`}
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                rows={3}
                placeholder="Write details, steps, or notes for this card..."
                style={{ fontSize: scaledInputPx }}
                className="w-full resize-y rounded-md border border-slate-700 bg-[#0B0E14] px-2.5 py-2 leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            {/* Card Shape Selector */}
            <div className="pt-1 border-t border-slate-800/80 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">Shape</span>
                <span className="text-[11px] text-slate-400">{shapeMeta.label}</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {CARD_SHAPE_ORDER.map((shapeKey) => {
                  const option = CARD_SHAPE_STYLES[shapeKey];
                  const isActive = draftShape === shapeKey;
                  return (
                    <button
                      key={shapeKey}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setDraftShape(shapeKey)}
                      className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-sky-500/15 border-sky-400/80 text-sky-200'
                          : 'bg-[#0B0E14] border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3 h-3 border-[1.5px] shrink-0 ${option.previewClass} ${
                          isActive ? 'border-sky-300 bg-sky-400/20' : 'border-slate-400'
                        }`}
                      />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Card Size Presets & Dimensions */}
            <div className="pt-1 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">Size</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {draftWidth} × {draftHeight ? `${draftHeight}px` : 'Auto'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CARD_SIZE_PRESETS.map((preset) => {
                  const isActive =
                    draftWidth === preset.width && draftHeight === preset.height;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setDraftWidth(preset.width);
                        setDraftHeight(preset.height);
                        setWidthInput(String(preset.width));
                        setHeightInput(preset.height ? String(preset.height) : '');
                      }}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-sky-500/15 border-sky-400/80 text-sky-200'
                          : 'bg-[#0B0E14] border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor={`edit-width-${card.id}`}
                    className="block text-[10px] font-medium text-slate-400 mb-1"
                  >
                    Width (px)
                  </label>
                  <input
                    id={`edit-width-${card.id}`}
                    type="number"
                    min={MIN_CARD_WIDTH}
                    max={MAX_CARD_WIDTH}
                    step={1}
                    value={widthInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setWidthInput(raw);
                      const val = Number(raw);
                      if (Number.isFinite(val) && val >= MIN_CARD_WIDTH && val <= MAX_CARD_WIDTH) {
                        setDraftWidth(Math.round(val));
                      }
                    }}
                    onBlur={() => {
                      const val = Number(widthInput.trim());
                      const nextW =
                        Number.isFinite(val) && val > 0
                          ? clampNumber(val, MIN_CARD_WIDTH, MAX_CARD_WIDTH)
                          : draftWidth;
                      setDraftWidth(nextW);
                      setWidthInput(String(nextW));
                    }}
                    className="w-full rounded-md border border-slate-700 bg-[#0B0E14] px-2 py-1 text-xs font-mono tabular-nums text-slate-100 focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label
                      htmlFor={`edit-height-${card.id}`}
                      className="text-[10px] font-medium text-slate-400"
                    >
                      Height (px)
                    </label>
                    {(draftHeight !== null || heightInput !== '') && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftHeight(null);
                          setHeightInput('');
                        }}
                        title="Reset height to Auto"
                        className="inline-flex items-center gap-0.5 text-[10px] text-sky-400 hover:text-sky-300 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Auto</span>
                      </button>
                    )}
                  </div>
                  <input
                    id={`edit-height-${card.id}`}
                    type="number"
                    min={MIN_CARD_HEIGHT}
                    max={MAX_CARD_HEIGHT}
                    step={1}
                    placeholder="Auto"
                    value={heightInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setHeightInput(raw);
                      if (!raw.trim()) {
                        setDraftHeight(null);
                        return;
                      }
                      const val = Number(raw);
                      if (Number.isFinite(val) && val >= MIN_CARD_HEIGHT && val <= MAX_CARD_HEIGHT) {
                        setDraftHeight(Math.round(val));
                      }
                    }}
                    onBlur={() => {
                      const raw = heightInput.trim();
                      if (!raw) {
                        setDraftHeight(null);
                        setHeightInput('');
                        return;
                      }
                      const val = Number(raw);
                      if (Number.isFinite(val) && val > 0) {
                        const nextH = clampNumber(val, MIN_CARD_HEIGHT, MAX_CARD_HEIGHT);
                        setDraftHeight(nextH);
                        setHeightInput(String(nextH));
                      } else {
                        setHeightInput(draftHeight ? String(draftHeight) : '');
                      }
                    }}
                    className="w-full rounded-md border border-slate-700 bg-[#0B0E14] px-2 py-1 text-xs font-mono tabular-nums text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              <p className="text-[10px] text-slate-500">
                Or drag the card&apos;s right edge, bottom edge, or corner handle to resize live.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCancelEdit}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 rounded-md transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save</span>
              </button>
            </div>
          </form>
        ) : (
          <div
            className={`${
              activeShape === 'soft' || activeShape === 'leaf' ? 'px-5' : 'px-4'
            } py-3.5 flex-1 min-h-[84px] space-y-2.5 ${
              isPinning ? 'cursor-crosshair' : 'cursor-pointer'
            }`}
          >
            {isPinning && (
              <div className="text-[11px] font-medium text-amber-300">
                Click anywhere on this card area to leave a pin note.
              </div>
            )}
            {card.branchError && (
              <div
                role="alert"
                className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
              >
                {card.branchError}
              </div>
            )}
            {card.isBranching ? (
              <div
                style={{ fontSize: scaledBodyPx }}
                className="py-3 flex items-center gap-2 text-sky-300"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                <span>Generating branched revision...</span>
              </div>
            ) : card.body.trim().length > 0 ? (
              <div
                style={{ fontSize: scaledBodyPx }}
                className="text-slate-200 leading-relaxed whitespace-pre-wrap break-words"
              >
                {card.body}
              </div>
            ) : (
              <div style={{ fontSize: scaledBodyPx }} className="text-slate-500 italic">
                Empty card body. Click Edit to add text, or click Pin above to add a note.
              </div>
            )}
          </div>
        )}

        {/* Relative-positioned pins anchored inside the pin coordinate surface */}
        {pins.map((pin, idx) => (
          <PinMarker
            key={pin.id}
            pin={pin}
            pinNumber={idx + 1}
            isOpen={openPinId === pin.id}
            autoFocus={newlyCreatedPinId === pin.id}
            onToggle={onTogglePin}
            onUpdateText={onUpdatePinText}
            onDelete={onDeletePin}
            onClose={onClosePin}
          />
        ))}
      </div>

      {/* Outside Pin Coordinate Surface: Image Generation Status, Latest Result & History */}
      {allowRunImage && (
        <div
          className="no-pin-drop nodrag nopan nowheel border-t border-slate-800/90 px-4 py-3 space-y-2.5"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="space-y-2">
            {isHistoryLoading ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-700/80 bg-slate-800/60 text-slate-300 opacity-75 cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Loading history...</span>
                </button>
              </div>
            ) : historyError ? (
              <div className="space-y-2">
                <div
                  role="alert"
                  className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
                >
                  {historyError}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={imageStatus.isRunning || card.isBranching}
                    onClick={() => onRunImage(card.id, 'fresh')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-[#1A2130] text-slate-100 hover:border-sky-400/70 hover:text-sky-200 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  >
                    {imageStatus.isRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Running...</span>
                      </>
                    ) : (
                      <>
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Start fresh</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {hasSavedReference ? (
                    <>
                      <button
                        type="button"
                        disabled={imageStatus.isRunning || card.isBranching}
                        onClick={() => onRunImage(card.id, 'edit')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 hover:border-sky-400 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                      >
                        {imageStatus.isRunning ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            <span>Running...</span>
                          </>
                        ) : (
                          <>
                            <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Edit latest image</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={imageStatus.isRunning || card.isBranching}
                        onClick={() => onRunImage(card.id, 'fresh')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-[#131822] text-slate-300 hover:text-slate-100 hover:border-slate-500 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                      >
                        <span>Start fresh</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={imageStatus.isRunning || card.isBranching}
                      onClick={() => onRunImage(card.id, 'fresh')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 hover:border-sky-400 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    >
                      {imageStatus.isRunning ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          <span>Running...</span>
                        </>
                      ) : (
                        <>
                          <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Run image</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {hasSavedReference && latestSavedRun && latestSavedImage && (
                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    {latestSavedImage.objectUrl ? (
                      <img
                        src={latestSavedImage.objectUrl}
                        alt={`Reference image for ${card.title}`}
                        className="w-7 h-7 rounded border border-slate-800 object-cover bg-[#0B0E14] shrink-0"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="w-7 h-7 rounded border border-slate-800 bg-[#0B0E14] shrink-0 flex items-center justify-center text-slate-600"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                      </div>
                    )}
                    <div className="min-w-0 truncate">
                      <span className="text-slate-300 font-medium">Reference: Latest saved</span>
                      <span aria-hidden="true" className="text-slate-600 mx-1.5">
                        ·
                      </span>
                      <span className="font-mono text-slate-400">
                        {formatRunTimestamp(latestSavedRun.createdAt)}
                      </span>
                      {hasLatestSavedMarkup && (
                        <>
                          <span aria-hidden="true" className="text-slate-600 mx-1.5">
                            ·
                          </span>
                          <span className="text-sky-300 font-medium tabular-nums">
                            {latestSavedMarkCount > 0
                              ? `${latestSavedMarkCount} markup${latestSavedMarkCount === 1 ? '' : 's'}`
                              : 'Markup note'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            <p className="text-[11px] text-slate-500 leading-snug">
              Sends this card&apos;s text and pins—plus the reference image for edits—to Gemini.
              Runs may incur API charges.
            </p>
          </div>

        {/* Running state */}
        {imageStatus.isRunning && (
          <div className="rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-200 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>Generating 1K concept image...</span>
          </div>
        )}

        {/* Error state */}
        {imageStatus.error && (
          <div
            role="alert"
            className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            {imageStatus.error}
          </div>
        )}

        {/* Storage failure warning */}
        {imageStatus.storageWarning && (
          <div
            role="status"
            className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          >
            {imageStatus.storageWarning}
          </div>
        )}

        {/* Latest generated image result */}
        {latestRun && (
          <div className="pt-1 border-t border-slate-800/80 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="font-medium text-slate-200">
                Latest concept image
                {!latestRun.savedToDb && (
                  <span className="text-amber-300 font-normal"> · Not saved locally</span>
                )}
              </span>
              <span className="font-mono text-slate-400">
                {formatRunTimestamp(latestRun.createdAt)}
              </span>
            </div>

            <div className="space-y-2">
              {latestRun.images.map((img, idx) => {
                const cardLabel = latestRun.cardTitleSnapshot || card.title;
                const downloadFilename = buildDownloadFilename(
                  cardLabel,
                  latestRun.id,
                  idx,
                  img.extension
                );
                return (
                  <div
                    key={`${latestRun.id}-${idx}`}
                    className="rounded-lg border border-slate-800 bg-[#0B0E14] overflow-hidden"
                  >
                    {img.objectUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenImagePreview({
                            imageUrl: img.objectUrl,
                            mimeType: img.mimeType,
                            cardTitle: cardLabel,
                            createdAt: latestRun.createdAt,
                            downloadFilename,
                            runLabel: 'Latest run',
                            cardId: card.id,
                            runId: latestRun.id,
                            canAnnotate: allowRunImage && Boolean(img.objectUrl),
                          })
                        }
                        aria-label={`View ${cardLabel} concept ${idx + 1} fullscreen`}
                        className="group relative block w-full bg-[#0B0E14] cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400"
                      >
                        <img
                          src={img.objectUrl}
                          alt={`${card.title} concept ${idx + 1}`}
                          className="block w-full max-h-52 object-contain bg-[#0B0E14]"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-700/80 bg-[#0B0E14]/85 text-slate-200 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    ) : (
                      <div className="h-24 w-full flex flex-col items-center justify-center gap-1 bg-[#0B0E14] text-xs text-slate-500">
                        <ImageIcon className="w-4 h-4 text-slate-600" aria-hidden="true" />
                        <span>Unreadable image data</span>
                      </div>
                    )}
                    <div className="px-2.5 py-1.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-slate-400">{img.mimeType}</span>
                      {img.objectUrl && (
                        <a
                          href={img.objectUrl}
                          download={downloadFilename}
                          className="inline-flex items-center gap-1 font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" />
                          <span>Download</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Expandable Run History (newest first) */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowHistory((prev) => !prev)}
                aria-expanded={showHistory}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-slate-100 bg-[#0E131D] hover:bg-slate-800/70 rounded-md border border-slate-800 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Previous runs ({imageRuns.length})</span>
                </span>
                {showHistory ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                )}
              </button>

              {showHistory && (
                <div className="mt-2 max-h-56 overflow-y-auto space-y-2 pr-0.5">
                  {imageRuns.map((run, runIdx) => (
                    <div
                      key={run.id}
                      className="rounded-md border border-slate-800 bg-[#0B0E14] p-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-slate-300">
                          {runIdx === 0 ? 'Latest' : `Run #${imageRuns.length - runIdx}`}
                          {!run.savedToDb && (
                            <span className="text-amber-300"> · Unsaved</span>
                          )}
                        </span>
                        <span className="font-mono text-slate-400">
                          {formatRunTimestamp(run.createdAt)}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {run.images.map((img, imgIdx) => {
                          const cardLabel = run.cardTitleSnapshot || card.title;
                          const runLabel =
                            runIdx === 0 ? 'Latest run' : `Run #${imageRuns.length - runIdx}`;
                          const downloadFilename = buildDownloadFilename(
                            cardLabel,
                            run.id,
                            imgIdx,
                            img.extension
                          );
                          return (
                            <div
                              key={`${run.id}-hist-${imgIdx}`}
                              className="flex items-center justify-between gap-2.5"
                            >
                              {img.objectUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenImagePreview({
                                      imageUrl: img.objectUrl,
                                      mimeType: img.mimeType,
                                      cardTitle: cardLabel,
                                      createdAt: run.createdAt,
                                      downloadFilename,
                                      runLabel,
                                      cardId: card.id,
                                      runId: run.id,
                                      canAnnotate: allowRunImage && Boolean(img.objectUrl),
                                    })
                                  }
                                  aria-label={`View ${cardLabel} ${runLabel} thumbnail ${imgIdx + 1} fullscreen`}
                                  className="group relative w-12 h-12 rounded border border-slate-800 hover:border-sky-400/70 bg-[#131822] shrink-0 overflow-hidden cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                                >
                                  <img
                                    src={img.objectUrl}
                                    alt={`Run thumbnail ${runIdx + 1}-${imgIdx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ) : (
                                <div
                                  aria-hidden="true"
                                  className="w-12 h-12 rounded border border-slate-800 bg-[#131822] shrink-0 flex items-center justify-center text-slate-600"
                                >
                                  <ImageIcon className="w-4 h-4" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1 text-[11px] text-slate-400 truncate font-mono">
                                {img.extension.toUpperCase()}
                              </div>
                              {img.objectUrl && (
                                <a
                                  href={img.objectUrl}
                                  download={downloadFilename}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 hover:bg-slate-800 rounded transition-colors shrink-0 cursor-pointer"
                                >
                                  <Download className="w-3 h-3" aria-hidden="true" />
                                  <span>Download</span>
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
