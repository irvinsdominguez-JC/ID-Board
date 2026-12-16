import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Edge,
  MarkerType,
  MiniMap,
  NodeTypes,
  OnNodesChange,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  Viewport,
} from '@xyflow/react';
import { RevisionModal } from './components/RevisionModal';
import { TopBar } from './components/TopBar';
import { WorkflowCardNode, WorkflowFlowNode } from './components/WorkflowCardNode';
import {
  buildCardRevisionBrief,
  CARD_ORDER,
  createInitialBoardState,
  generateSampleRevision,
  SAMPLE_OUTPUTS,
} from './data/demoWorkflow';
import { BoardState, CardId, PinNote } from './types/storyboard';
import { clearBoardState, loadBoardState, saveBoardState } from './utils/storage';

const nodeTypes: NodeTypes = {
  workflowCard: WorkflowCardNode,
};

function StoryboardCanvas() {
  const { fitView } = useReactFlow();
  const [boardState, setBoardState] = useState<BoardState>(() => loadBoardState());
  const [openPinId, setOpenPinId] = useState<string | null>(null);
  const [newlyCreatedPinId, setNewlyCreatedPinId] = useState<string | null>(null);
  const [activeRevisionCardId, setActiveRevisionCardId] = useState<CardId | null>(null);

  const initialHasViewportRef = useRef<boolean>(boardState.viewport !== null);
  const demoTimersRef = useRef<number[]>([]);
  const saveTimerRef = useRef<number | null>(null);

  const clearDemoTimers = useCallback(() => {
    demoTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    demoTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearDemoTimers();
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [clearDemoTimers]);

  // Persist board, pins, and revisions cleanly to localStorage
  useEffect(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveBoardState(boardState);
    }, 120);
  }, [boardState]);

  const handleRunDemo = useCallback(() => {
    clearDemoTimers();
    setOpenPinId(null);
    setActiveRevisionCardId(null);

    setBoardState((prev) => ({
      ...prev,
      demoState: 'running',
      cards: {
        'gather-inputs': {
          ...prev.cards['gather-inputs'],
          revealed: true,
          status: 'Working',
          content: null,
        },
        'draft-workflow': {
          ...prev.cards['draft-workflow'],
          revealed: false,
          status: 'Queued',
          content: null,
        },
        'review-draft': {
          ...prev.cards['review-draft'],
          revealed: false,
          status: 'Queued',
          content: null,
        },
      },
    }));

    const schedule = (delayMs: number, fn: () => void) => {
      const id = window.setTimeout(fn, delayMs);
      demoTimersRef.current.push(id);
    };

    // Step 1 finishes, reveals Step 2 (Queued)
    schedule(950, () => {
      setBoardState((prev) => ({
        ...prev,
        cards: {
          ...prev.cards,
          'gather-inputs': {
            ...prev.cards['gather-inputs'],
            status: 'Done',
            content: SAMPLE_OUTPUTS['gather-inputs'],
          },
          'draft-workflow': {
            ...prev.cards['draft-workflow'],
            revealed: true,
            status: 'Queued',
            content: null,
          },
        },
      }));
      window.requestAnimationFrame(() => {
        fitView({ padding: 0.22, maxZoom: 1, duration: 350 });
      });
    });

    // Step 2 starts working
    schedule(1450, () => {
      setBoardState((prev) => ({
        ...prev,
        cards: {
          ...prev.cards,
          'draft-workflow': {
            ...prev.cards['draft-workflow'],
            status: 'Working',
          },
        },
      }));
    });

    // Step 2 finishes, reveals Step 3 (Queued)
    schedule(2650, () => {
      setBoardState((prev) => ({
        ...prev,
        cards: {
          ...prev.cards,
          'draft-workflow': {
            ...prev.cards['draft-workflow'],
            status: 'Done',
            content: SAMPLE_OUTPUTS['draft-workflow'],
          },
          'review-draft': {
            ...prev.cards['review-draft'],
            revealed: true,
            status: 'Queued',
            content: null,
          },
        },
      }));
      window.requestAnimationFrame(() => {
        fitView({ padding: 0.2, maxZoom: 1, duration: 350 });
      });
    });

    // Step 3 starts working
    schedule(3150, () => {
      setBoardState((prev) => ({
        ...prev,
        cards: {
          ...prev.cards,
          'review-draft': {
            ...prev.cards['review-draft'],
            status: 'Working',
          },
        },
      }));
    });

    // Step 3 finishes, demo run completes
    schedule(4200, () => {
      setBoardState((prev) => ({
        ...prev,
        demoState: 'completed',
        cards: {
          ...prev.cards,
          'review-draft': {
            ...prev.cards['review-draft'],
            status: 'Done',
            content: SAMPLE_OUTPUTS['review-draft'],
          },
        },
      }));
    });
  }, [clearDemoTimers, fitView]);

  const handleResetBoard = useCallback(() => {
    clearDemoTimers();
    clearBoardState();
    setOpenPinId(null);
    setNewlyCreatedPinId(null);
    setActiveRevisionCardId(null);
    setBoardState(createInitialBoardState());
    window.requestAnimationFrame(() => {
      fitView({ padding: 0.28, maxZoom: 1, duration: 250 });
    });
  }, [clearDemoTimers, fitView]);

  const handleAddPin = useCallback(
    (
      cardId: CardId,
      xPercent: number,
      yPercent: number,
      stepId?: string,
      stepLabel?: string
    ) => {
      const id = `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const newPin: PinNote = {
        id,
        cardId,
        xPercent,
        yPercent,
        text: '',
        stepId,
        stepLabel,
        createdAt: Date.now(),
      };

      setBoardState((prev) => ({
        ...prev,
        pins: [...prev.pins, newPin],
      }));
      setNewlyCreatedPinId(id);
      setOpenPinId(id);
    },
    []
  );

  const handleTogglePin = useCallback((pinId: string) => {
    setNewlyCreatedPinId(null);
    setOpenPinId((curr) => (curr === pinId ? null : pinId));
  }, []);

  const handleUpdatePinText = useCallback((pinId: string, text: string) => {
    setBoardState((prev) => ({
      ...prev,
      pins: prev.pins.map((pin) => (pin.id === pinId ? { ...pin, text } : pin)),
    }));
  }, []);

  const handleDeletePin = useCallback((pinId: string) => {
    setBoardState((prev) => ({
      ...prev,
      pins: prev.pins.filter((pin) => pin.id !== pinId),
    }));
    setOpenPinId((curr) => (curr === pinId ? null : curr));
    setNewlyCreatedPinId((curr) => (curr === pinId ? null : curr));
  }, []);

  const handleClosePin = useCallback(() => {
    setOpenPinId(null);
    setNewlyCreatedPinId(null);
  }, []);

  const handleOpenRevision = useCallback((cardId: CardId) => {
    setOpenPinId(null);
    setBoardState((prev) => {
      const card = prev.cards[cardId];
      const existingRev = prev.revisions[cardId];
      const isolatedPins = prev.pins.filter((p) => p.cardId === cardId);

      // Always construct a fresh brief from ONLY this card's content & pins unless user already has an active previewing/briefing draft
      const nextBrief =
        existingRev.status === 'previewing' && existingRev.brief.trim().length > 0
          ? existingRev.brief
          : buildCardRevisionBrief(card, isolatedPins);

      return {
        ...prev,
        revisions: {
          ...prev.revisions,
          [cardId]: {
            ...existingRev,
            brief: nextBrief,
            status: existingRev.preview ? 'previewing' : 'briefing',
          },
        },
      };
    });
    setActiveRevisionCardId(cardId);
  }, []);

  const handleUpdateBrief = useCallback((cardId: CardId, brief: string) => {
    setBoardState((prev) => ({
      ...prev,
      revisions: {
        ...prev.revisions,
        [cardId]: {
          ...prev.revisions[cardId],
          brief,
        },
      },
    }));
  }, []);

  const handleRebuildBrief = useCallback((cardId: CardId) => {
    setBoardState((prev) => {
      const card = prev.cards[cardId];
      const isolatedPins = prev.pins.filter((p) => p.cardId === cardId);
      const rebuilt = buildCardRevisionBrief(card, isolatedPins);
      return {
        ...prev,
        revisions: {
          ...prev.revisions,
          [cardId]: {
            ...prev.revisions[cardId],
            brief: rebuilt,
          },
        },
      };
    });
  }, []);

  const handleGeneratePreview = useCallback((cardId: CardId) => {
    setBoardState((prev) => {
      const card = prev.cards[cardId];
      const isolatedPins = prev.pins.filter((p) => p.cardId === cardId);
      const rev = prev.revisions[cardId];
      const preview = generateSampleRevision(card, isolatedPins, rev.brief);

      return {
        ...prev,
        revisions: {
          ...prev.revisions,
          [cardId]: {
            ...rev,
            preview,
            status: 'previewing',
            lastUpdatedAt: Date.now(),
          },
        },
      };
    });
  }, []);

  const handleAcceptRevision = useCallback((cardId: CardId) => {
    setBoardState((prev) => {
      const rev = prev.revisions[cardId];
      if (!rev.preview) return prev;

      const targetCard = prev.cards[cardId];
      return {
        ...prev,
        cards: {
          ...prev.cards,
          [cardId]: {
            ...targetCard,
            content: rev.preview,
          },
        },
        revisions: {
          ...prev.revisions,
          [cardId]: {
            ...rev,
            preview: null,
            status: 'accepted',
            acceptedCount: rev.acceptedCount + 1,
            lastUpdatedAt: Date.now(),
          },
        },
      };
    });
    setActiveRevisionCardId(null);
  }, []);

  const handleRejectRevision = useCallback((cardId: CardId) => {
    setBoardState((prev) => ({
      ...prev,
      revisions: {
        ...prev.revisions,
        [cardId]: {
          ...prev.revisions[cardId],
          preview: null,
          status: 'rejected',
          lastUpdatedAt: Date.now(),
        },
      },
    }));
  }, []);

  const nodes: WorkflowFlowNode[] = useMemo(() => {
    return CARD_ORDER.filter((id) => boardState.cards[id].revealed).map((id) => {
      const card = boardState.cards[id];
      const cardPins = boardState.pins.filter((pin) => pin.cardId === id);
      return {
        id,
        type: 'workflowCard',
        position: card.position,
        draggable: true,
        data: {
          card,
          pins: cardPins,
          openPinId,
          newlyCreatedPinId,
          revisionState: boardState.revisions[id],
          onAddPin: handleAddPin,
          onTogglePin: handleTogglePin,
          onUpdatePinText: handleUpdatePinText,
          onDeletePin: handleDeletePin,
          onClosePin: handleClosePin,
          onOpenRevision: handleOpenRevision,
        },
      };
    });
  }, [
    boardState.cards,
    boardState.pins,
    boardState.revisions,
    openPinId,
    newlyCreatedPinId,
    handleAddPin,
    handleTogglePin,
    handleUpdatePinText,
    handleDeletePin,
    handleClosePin,
    handleOpenRevision,
  ]);

  const edges: Edge[] = useMemo(() => {
    const result: Edge[] = [];
    if (boardState.cards['draft-workflow'].revealed) {
      const working = boardState.cards['draft-workflow'].status === 'Working';
      result.push({
        id: 'edge-gather-draft',
        source: 'gather-inputs',
        target: 'draft-workflow',
        animated: working,
        style: { stroke: working ? '#38BDF8' : '#334155', strokeWidth: 1.75 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: working ? '#38BDF8' : '#475569',
          width: 16,
          height: 16,
        },
      });
    }
    if (boardState.cards['review-draft'].revealed) {
      const working = boardState.cards['review-draft'].status === 'Working';
      result.push({
        id: 'edge-draft-review',
        source: 'draft-workflow',
        target: 'review-draft',
        animated: working,
        style: { stroke: working ? '#38BDF8' : '#334155', strokeWidth: 1.75 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: working ? '#38BDF8' : '#475569',
          width: 16,
          height: 16,
        },
      });
    }
    return result;
  }, [boardState.cards]);

  const onNodesChange: OnNodesChange<WorkflowFlowNode> = useCallback((changes) => {
    setBoardState((prev) => {
      const currentNodes: WorkflowFlowNode[] = CARD_ORDER.filter(
        (id) => prev.cards[id].revealed
      ).map((id) => ({
        id,
        type: 'workflowCard',
        position: prev.cards[id].position,
        data: {} as WorkflowFlowNode['data'],
      }));

      const updatedNodes = changes.applyTo(currentNodes);
      let changed = false;
      const nextCards = { ...prev.cards };

      for (const node of updatedNodes) {
        const cardId = node.id as CardId;
        const oldPos = prev.cards[cardId].position;
        if (oldPos.x !== node.position.x || oldPos.y !== node.position.y) {
          nextCards[cardId] = {
            ...nextCards[cardId],
            position: { x: node.position.x, y: node.position.y },
          };
          changed = true;
        }
      }

      return changed ? { ...prev, cards: nextCards } : prev;
    });
  }, []);

  const handleMoveEnd = useCallback((_event: unknown, viewport: Viewport) => {
    setBoardState((prev) => ({
      ...prev,
      viewport: {
        x: Math.round(viewport.x * 100) / 100,
        y: Math.round(viewport.y * 100) / 100,
        zoom: Math.round(viewport.zoom * 1000) / 1000,
      },
    }));
  }, []);

  const activeStepLabel = useMemo(() => {
    const workingCard = CARD_ORDER.map((id) => boardState.cards[id]).find(
      (c) => c.revealed && c.status === 'Working'
    );
    return workingCard ? workingCard.title : null;
  }, [boardState.cards]);

  const activeRevisionCard = activeRevisionCardId ? boardState.cards[activeRevisionCardId] : null;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0E14] text-slate-100 overflow-hidden">
      <TopBar
        demoState={boardState.demoState}
        activeStepLabel={activeStepLabel}
        totalPins={boardState.pins.length}
        onRunDemo={handleRunDemo}
        onResetBoard={handleResetBoard}
      />

      <main className="relative flex-1 min-h-0 w-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onPaneClick={handleClosePin}
          onMoveEnd={handleMoveEnd}
          defaultViewport={boardState.viewport ?? { x: 48, y: 48, zoom: 0.95 }}
          fitView={!initialHasViewportRef.current}
          fitViewOptions={{ padding: 0.28, maxZoom: 1 }}
          minZoom={0.35}
          maxZoom={1.75}
          nodesConnectable={false}
          elementsSelectable={true}
          panOnScroll={true}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1.25} color="#1E293B" />
          <Controls showInteractive={false} position="bottom-left" />
          <MiniMap
            position="bottom-right"
            nodeColor={(node) => {
              const id = node.id as CardId;
              const status = boardState.cards[id]?.status;
              if (status === 'Working') return '#38BDF8';
              if (status === 'Done') return '#10B981';
              return '#334155';
            }}
            maskColor="rgba(11, 14, 20, 0.72)"
          />
        </ReactFlow>

        {/* Quiet canvas helper label when idle before first run */}
        {boardState.demoState === 'idle' && (
          <div className="pointer-events-none absolute top-4 left-4 rounded-lg border border-slate-800/90 bg-[#131822]/95 px-3.5 py-2.5 text-xs text-slate-300 shadow-lg max-w-xs">
            <span className="font-semibold text-slate-100">Demo workspace</span>
            <span className="text-slate-500 mx-1.5">·</span>
            <span>
              Click <strong className="text-sky-400 font-semibold">Run demo</strong> to simulate
              the 3-step plan, drag cards anywhere, or click a card spot to pin a note.
            </span>
          </div>
        )}
      </main>

      {activeRevisionCard && (
        <RevisionModal
          card={activeRevisionCard}
          pinsForThisCard={boardState.pins.filter((p) => p.cardId === activeRevisionCard.id)}
          revisionState={boardState.revisions[activeRevisionCard.id]}
          onUpdateBrief={handleUpdateBrief}
          onRebuildBrief={handleRebuildBrief}
          onGeneratePreview={handleGeneratePreview}
          onAcceptRevision={handleAcceptRevision}
          onRejectRevision={handleRejectRevision}
          onClose={() => setActiveRevisionCardId(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <StoryboardCanvas />
    </ReactFlowProvider>
  );
}
