import { useEffect, useRef, useState } from 'react';
import { Handle, Node, NodeProps, Position } from '@xyflow/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileEdit,
  History,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Maximize2,
  Pencil,
  X,
} from 'lucide-react';
import {
  CardImageRunView,
  CardImageStatus,
  CustomCard,
  CustomCardRevisionState,
  CustomPinNote,
} from '../types/storyboard';
import { ImagePreviewPayload } from './ImageLightboxModal';
import { PinMarker } from './PinMarker';

export interface CustomNodeData extends Record<string, unknown> {
  card: CustomCard;
  pins: CustomPinNote[];
  openPinId: string | null;
  newlyCreatedPinId: string | null;
  revisionState: CustomCardRevisionState;
  imageRuns: CardImageRunView[];
  imageStatus: CardImageStatus;
  allowRunImage?: boolean;
  onSelectCard: (cardId: string) => void;
  onAddPin: (cardId: string, xPercent: number, yPercent: number) => void;
  onTogglePin: (pinId: string) => void;
  onUpdatePinText: (pinId: string, text: string) => void;
  onDeletePin: (pinId: string) => void;
  onClosePin: () => void;
  onSaveCard: (cardId: string, title: string, body: string) => void;
  onOpenRevision: (cardId: string) => void;
  onRunImage: (cardId: string) => void;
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
    allowRunImage = true,
    onSelectCard,
    onAddPin,
    onTogglePin,
    onUpdatePinText,
    onDeletePin,
    onClosePin,
    onSaveCard,
    onOpenRevision,
    onRunImage,
    onOpenImagePreview,
  } = data;

  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(card.title);
  const [draftBody, setDraftBody] = useState(card.body);
  const [showHistory, setShowHistory] = useState(false);

  const cardSurfaceRef = useRef<HTMLDivElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraftTitle(card.title);
      setDraftBody(card.body);
    }
  }, [card.title, card.body, isEditing]);

  useEffect(() => {
    if (isEditing) {
      window.setTimeout(() => titleInputRef.current?.focus(), 20);
    }
  }, [isEditing]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEditing) return;
    const target = e.target as HTMLElement;
    if (target.closest('.no-pin-drop')) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEditing || !pointerStartRef.current) return;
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
    setDraftTitle(card.title);
    setDraftBody(card.body);
    setIsEditing(true);
  };

  const handleCancelEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDraftTitle(card.title);
    setDraftBody(card.body);
    setIsEditing(false);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const cleanedTitle = draftTitle.trim() || 'Untitled card';
    onSaveCard(card.id, cleanedTitle, draftBody);
    setIsEditing(false);
  };

  const borderClass =
    card.isBranching || imageStatus.isRunning
      ? 'border-sky-500/80 ring-1 ring-sky-400/30'
      : selected
        ? 'border-sky-400/90 ring-1 ring-sky-400/40'
        : 'border-slate-800';
  const orderLabel = String(card.order).padStart(2, '0');
  const latestRun = imageRuns.length > 0 ? imageRuns[0] : null;

  return (
    <div
      onPointerDownCapture={() => onSelectCard(card.id)}
      className={`relative w-[368px] rounded-xl border ${borderClass} bg-[#131822] text-slate-100 shadow-xl transition-colors duration-150 select-none`}
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={false}
        className="!w-2.5 !h-2.5 !bg-slate-600 !border-2 !border-[#0B0E14]"
      />
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="!w-2.5 !h-2.5 !bg-slate-600 !border-2 !border-[#0B0E14]"
      />

      {/* Pin Coordinate Surface: Header + Body ONLY so image results & history never shift pin coordinates */}
      <div
        ref={cardSurfaceRef}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        className="relative"
      >
        {/* Card Header */}
        <div className="px-4 pt-4 pb-3 border-b border-slate-800/90 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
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
                <h2 className="font-display text-base font-semibold text-slate-100 leading-snug break-words">
                  {card.title}
                </h2>
                {card.steerPrompt && (
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug break-words">
                    Direction: {card.steerPrompt}
                  </p>
                )}
              </>
            )}
          </div>

          {!isEditing && !card.isBranching && (
            <button
              type="button"
              onClick={handleStartEdit}
              aria-label={`Edit ${card.title}`}
              className="no-pin-drop nodrag nopan inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-slate-100 hover:bg-slate-800 rounded-md border border-slate-700/80 transition-colors shrink-0 cursor-pointer"
            >
              <Pencil className="w-3 h-3" aria-hidden="true" />
              <span>Edit</span>
            </button>
          )}
        </div>

        {/* Card Body */}
        {isEditing ? (
          <form
            onSubmit={handleSaveEdit}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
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
                className="w-full rounded-md border border-slate-700 bg-[#0B0E14] px-2.5 py-1.5 text-xs font-medium text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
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
                rows={5}
                placeholder="Write details, steps, or notes for this card..."
                className="w-full resize-y rounded-md border border-slate-700 bg-[#0B0E14] px-2.5 py-2 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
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
          <div className="px-4 py-3.5 cursor-crosshair min-h-[84px] space-y-2.5">
            {card.branchError && (
              <div
                role="alert"
                className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
              >
                {card.branchError}
              </div>
            )}
            {card.isBranching ? (
              <div className="py-3 flex items-center gap-2 text-xs text-sky-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                <span>Generating branched revision...</span>
              </div>
            ) : card.body.trim().length > 0 ? (
              <div className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                {card.body}
              </div>
            ) : (
              <div className="text-xs text-slate-500 italic">
                Empty card body. Click Edit to add text, or click anywhere to pin a note.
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

      {/* Outside Pin Coordinate Surface: Actions, Image Generation Status, Latest Result & History */}
      <div
        className="no-pin-drop nodrag nopan nowheel border-t border-slate-800/90 px-4 py-3 space-y-2.5"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
            <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="font-mono whitespace-nowrap">
              {pins.length === 0
                ? 'Click card to pin'
                : `${pins.length} ${pins.length === 1 ? 'pin' : 'pins'}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto shrink-0">
            {allowRunImage && (
              <button
                type="button"
                disabled={imageStatus.isRunning || card.isBranching}
                onClick={() => onRunImage(card.id)}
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

            <button
              type="button"
              disabled={card.isBranching}
              onClick={() => onOpenRevision(card.id)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-[#1A2130] text-slate-100 hover:border-sky-400/70 hover:text-sky-200 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <FileEdit className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {revisionState.status === 'previewing'
                  ? 'Review revision'
                  : 'Propose revision'}
              </span>
            </button>
          </div>
        </div>

        {allowRunImage && (
          <p className="text-[11px] text-slate-500 leading-snug">
            Uses this card&apos;s title, body &amp; pins to generate a 2D concept image
          </p>
        )}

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
                    <div className="px-2.5 py-1.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-slate-400">{img.mimeType}</span>
                      <a
                        href={img.objectUrl}
                        download={downloadFilename}
                        className="inline-flex items-center gap-1 font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>Download</span>
                      </a>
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
                              <div className="min-w-0 flex-1 text-[11px] text-slate-400 truncate font-mono">
                                {img.extension.toUpperCase()}
                              </div>
                              <a
                                href={img.objectUrl}
                                download={downloadFilename}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 hover:bg-slate-800 rounded transition-colors shrink-0 cursor-pointer"
                              >
                                <Download className="w-3 h-3" aria-hidden="true" />
                                <span>Download</span>
                              </a>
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
    </div>
  );
}
