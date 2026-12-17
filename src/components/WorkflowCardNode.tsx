import { useRef } from 'react';
import { Handle, Node, NodeProps, Position } from '@xyflow/react';
import {
  ArrowDown,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
} from 'lucide-react';
import {
  CardId,
  CardRevisionState,
  CardStatus,
  PinNote,
  StoryboardCard,
} from '../types/storyboard';
import { PinMarker } from './PinMarker';

export interface WorkflowNodeData extends Record<string, unknown> {
  card: StoryboardCard;
  pins: PinNote[];
  openPinId: string | null;
  newlyCreatedPinId: string | null;
  revisionState: CardRevisionState;
  isPinning?: boolean;
  onAddPin: (
    cardId: CardId,
    xPercent: number,
    yPercent: number,
    stepId?: string,
    stepLabel?: string
  ) => void;
  onTogglePinMode?: (cardId: string) => void;
  onTogglePin: (pinId: string) => void;
  onUpdatePinText: (pinId: string, text: string) => void;
  onDeletePin: (pinId: string) => void;
  onClosePin: () => void;
  onOpenRevision: (cardId: CardId) => void;
  onSelectCard: (cardId: string) => void;
}

export type WorkflowFlowNode = Node<WorkflowNodeData, 'workflowCard'>;

function StatusIndicator({ status }: { status: CardStatus }) {
  if (status === 'Working') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        <span>Working</span>
      </span>
    );
  }
  if (status === 'Done') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Done</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
      <span>Queued</span>
    </span>
  );
}

export function WorkflowCardNode({ data, selected }: NodeProps<WorkflowFlowNode>) {
  const {
    card,
    pins,
    openPinId,
    newlyCreatedPinId,
    revisionState,
    isPinning = false,
    onAddPin,
    onTogglePinMode,
    onTogglePin,
    onUpdatePinText,
    onDeletePin,
    onClosePin,
    onSelectCard,
  } = data;

  const cardSurfaceRef = useRef<HTMLDivElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !isPinning) return;
    const target = e.target as HTMLElement;
    if (target.closest('.no-pin-drop')) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !isPinning || !pointerStartRef.current) return;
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

    const stepEl = target.closest('[data-step-id]') as HTMLElement | null;
    const stepId = stepEl?.dataset.stepId;
    const stepLabel = stepEl?.dataset.stepLabel;

    onAddPin(card.id, xPercent, yPercent, stepId, stepLabel);
  };

  const isDraftCard = card.id === 'draft-workflow';
  const cardWidthClass = isDraftCard ? 'w-[376px]' : 'w-[336px]';

  const borderClass =
    card.status === 'Working'
      ? 'border-sky-500/70'
      : selected
        ? 'border-sky-400/90 ring-1 ring-sky-400/40'
        : 'border-slate-800';

  return (
    <div
      ref={cardSurfaceRef}
      onClickCapture={() => onSelectCard(card.id)}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={`relative ${cardWidthClass} rounded-xl border ${
        isPinning ? 'border-amber-400/80 ring-1 ring-amber-400/40' : borderClass
      } bg-[#131822] text-slate-100 shadow-xl transition-colors duration-150 select-none`}
    >
      {/* React Flow connection handles */}
      {card.order > 1 && (
        <Handle
          type="target"
          position={Position.Left}
          isConnectable={false}
          className="!w-2.5 !h-2.5 !opacity-0 !pointer-events-none"
        />
      )}
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="!w-2.5 !h-2.5 !opacity-0 !pointer-events-none"
      />

      {/* Card Header */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-800/90 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <span className="font-mono text-slate-400">0{card.order}.</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <StatusIndicator status={card.status} />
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
          <h2 className="font-display text-base font-semibold text-slate-100 leading-snug">
            {card.title}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{card.subtitle}</p>
        </div>

        <button
          type="button"
          aria-pressed={isPinning}
          title={
            isPinning
              ? 'Click an area on this card to place a pin, or click again to cancel'
              : 'Click to place a pin note on this card'
          }
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onTogglePinMode?.(card.id);
          }}
          className={`no-pin-drop nodrag nopan inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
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
      </div>

      {/* Card Body */}
      <div className={`px-4 py-3.5 ${isPinning ? 'cursor-crosshair' : 'cursor-pointer'}`}>
        {isPinning && (
          <div className="mb-2.5 text-[11px] font-medium text-amber-300">
            Click anywhere on this card area to leave a pin note.
          </div>
        )}
        {card.status === 'Queued' && (
          <div className="py-5 text-xs text-slate-400 leading-relaxed">
            Waiting for the demo run to reach this step. You can still click Pin above, then click
            this card to leave a note.
          </div>
        )}

        {card.status === 'Working' && (
          <div className="py-5 space-y-2.5">
            <p className="text-xs text-sky-300">
              Demo simulation in progress for {card.title.toLowerCase()}...
            </p>
            <div className="h-2 w-4/5 rounded bg-slate-800" />
            <div className="h-2 w-3/5 rounded bg-slate-800/80" />
          </div>
        )}

        {card.status === 'Done' && card.content && (
          <div className="space-y-3">
            <p className="text-xs text-slate-200 leading-relaxed">{card.content.summary}</p>

            {/* Connected boxes inside Draft workflow */}
            {card.content.workflowSteps && card.content.workflowSteps.length > 0 && (
              <div className="pt-1">
                <div className="text-[11px] font-medium text-slate-400 mb-2">
                  {isPinning
                    ? 'Workflow steps — click any box to drop your pin'
                    : 'Workflow steps — click Pin above, then pick any box'}
                </div>
                <div className="flex flex-col items-stretch">
                  {card.content.workflowSteps.map((step, idx) => (
                    <div key={step.id} className="flex flex-col items-center">
                      <div
                        data-step-id={step.id}
                        data-step-label={`${step.index}. ${step.label}`}
                        className={`w-full rounded-lg border border-slate-700/80 bg-[#0E131D] px-3 py-2 transition-colors ${
                          isPinning ? 'hover:border-amber-400/60' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100">
                            <span className="font-mono text-sky-400 mr-1.5">{step.index}.</span>
                            {step.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {step.detail}
                        </p>
                      </div>
                      {idx < card.content!.workflowSteps!.length - 1 && (
                        <div
                          className="flex items-center justify-center py-0.5 text-slate-600"
                          aria-hidden="true"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Concise bullet points */}
            {card.content.bullets.length > 0 && (
              <ul className="space-y-1.5 pt-1 border-t border-slate-800/80">
                {card.content.bullets.map((bullet, idx) => (
                  <li key={idx} className="text-xs text-slate-300 leading-relaxed flex gap-2">
                    <span className="text-slate-500 shrink-0" aria-hidden="true">
                      —
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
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
