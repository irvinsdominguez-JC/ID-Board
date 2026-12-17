import { useEffect, useRef, useState } from 'react';
import { Node, NodeProps } from '@xyflow/react';
import { Check, FileEdit, MapPin, Pencil, X } from 'lucide-react';
import {
  CustomCard,
  CustomCardRevisionState,
  CustomPinNote,
} from '../types/storyboard';
import { PinMarker } from './PinMarker';

export interface CustomNodeData extends Record<string, unknown> {
  card: CustomCard;
  pins: CustomPinNote[];
  openPinId: string | null;
  newlyCreatedPinId: string | null;
  revisionState: CustomCardRevisionState;
  onAddPin: (cardId: string, xPercent: number, yPercent: number) => void;
  onTogglePin: (pinId: string) => void;
  onUpdatePinText: (pinId: string, text: string) => void;
  onDeletePin: (pinId: string) => void;
  onClosePin: () => void;
  onSaveCard: (cardId: string, title: string, body: string) => void;
  onOpenRevision: (cardId: string) => void;
}

export type CustomFlowNode = Node<CustomNodeData, 'customCard'>;

export function CustomCardNode({ data, selected }: NodeProps<CustomFlowNode>) {
  const {
    card,
    pins,
    openPinId,
    newlyCreatedPinId,
    revisionState,
    onAddPin,
    onTogglePin,
    onUpdatePinText,
    onDeletePin,
    onClosePin,
    onSaveCard,
    onOpenRevision,
  } = data;

  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(card.title);
  const [draftBody, setDraftBody] = useState(card.body);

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

  const borderClass = selected ? 'border-slate-500' : 'border-slate-800';
  const orderLabel = String(card.order).padStart(2, '0');

  return (
    <div
      ref={cardSurfaceRef}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={`relative w-[356px] rounded-xl border ${borderClass} bg-[#131822] text-slate-100 shadow-xl transition-colors duration-150 select-none`}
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
            <h2 className="font-display text-base font-semibold text-slate-100 leading-snug break-words">
              {card.title}
            </h2>
          )}
        </div>

        {!isEditing && (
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
        <div className="px-4 py-3.5 cursor-crosshair min-h-[84px]">
          {card.body.trim().length > 0 ? (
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

      {/* Card Footer */}
      <div className="no-pin-drop px-4 py-3 border-t border-slate-800/90 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          <span className="font-mono">
            {pins.length === 0
              ? 'Click card to pin'
              : `${pins.length} ${pins.length === 1 ? 'pin' : 'pins'}`}
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenRevision(card.id);
          }}
          className="no-pin-drop inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-[#1A2130] text-slate-100 hover:border-sky-400/70 hover:text-sky-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <FileEdit className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {revisionState.status === 'previewing'
              ? 'Review proposed revision'
              : 'Propose revision'}
          </span>
        </button>
      </div>

      {/* Relative-positioned pins anchored inside card */}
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
  );
}
