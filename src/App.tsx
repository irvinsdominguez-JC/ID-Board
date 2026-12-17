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
import { Plus } from 'lucide-react';
import { CustomCardNode, CustomFlowNode } from './components/CustomCardNode';
import { AddCardModal, NewProjectModal } from './components/ProjectModals';
import { RevisionModal } from './components/RevisionModal';
import { SettingsModal } from './components/SettingsModal';
import { TopBar } from './components/TopBar';
import { WorkflowCardNode, WorkflowFlowNode } from './components/WorkflowCardNode';
import {
  buildCardRevisionBrief,
  buildCustomCardRevisionBrief,
  CARD_ORDER,
  createInitialBoardState,
  generateCustomCardSampleRevision,
  generateSampleRevision,
  SAMPLE_OUTPUTS,
} from './data/demoWorkflow';
import {
  BoardMode,
  BoardState,
  CardId,
  CardImageRunView,
  CardImageStatus,
  CustomCard,
  CustomPinNote,
  CustomProjectState,
  ImageRunRecord,
  PinNote,
} from './types/storyboard';
import {
  clearRememberedApiKey,
  loadRememberedApiKey,
  saveApiKeyPreference,
} from './utils/apiKeyStorage';
import {
  buildCardImagePrompt,
  generateGeminiCardImage,
  getExtensionForMimeType,
} from './utils/geminiImage';
import { getProjectImageRuns, saveImageRun } from './utils/imageDb';
import {
  clearBoardState,
  loadActiveBoardMode,
  loadBoardState,
  loadCustomProjectState,
  saveActiveBoardMode,
  saveBoardState,
  saveCustomProjectState,
} from './utils/storage';

type AnyFlowNode = WorkflowFlowNode | CustomFlowNode;

const nodeTypes: NodeTypes = {
  workflowCard: WorkflowCardNode,
  customCard: CustomCardNode,
};

const DEFAULT_IMAGE_STATUS: CardImageStatus = {
  isRunning: false,
  error: null,
  missingKey: false,
  storageWarning: null,
};

function makeRunCompositeKey(projectId: string, cardId: string): string {
  return `${projectId}:${cardId}`;
}

function recordToRunView(
  record: ImageRunRecord,
  savedToDb: boolean,
  trackUrl: (url: string) => void
): CardImageRunView {
  return {
    id: record.id,
    projectId: record.projectId,
    cardId: record.cardId,
    createdAt: record.createdAt,
    cardTitleSnapshot: record.cardTitleSnapshot,
    savedToDb,
    images: record.images.map((img) => {
      const objectUrl = URL.createObjectURL(img.blob);
      trackUrl(objectUrl);
      return {
        mimeType: img.mimeType,
        objectUrl,
        extension: getExtensionForMimeType(img.mimeType),
      };
    }),
  };
}

function StoryboardCanvas() {
  const { fitView, setViewport, screenToFlowPosition } = useReactFlow();

  const [demoBoard, setDemoBoard] = useState<BoardState>(() => loadBoardState());
  const [customProject, setCustomProject] = useState<CustomProjectState | null>(() =>
    loadCustomProjectState()
  );
  const [activeBoard, setActiveBoard] = useState<BoardMode>(() =>
    loadActiveBoardMode(loadCustomProjectState() !== null)
  );

  // In-memory Gemini API key (only persisted to dedicated localStorage key if user opts in)
  const initialKeyStateRef = useRef(loadRememberedApiKey());
  const [apiKey, setApiKey] = useState<string>(initialKeyStateRef.current.key);
  const [isKeyRemembered, setIsKeyRemembered] = useState<boolean>(
    initialKeyStateRef.current.remembered
  );

  // Per-(projectId:cardId) image runs & status
  const [imageRunsByKey, setImageRunsByKey] = useState<Record<string, CardImageRunView[]>>({});
  const [imageStatusByKey, setImageStatusByKey] = useState<Record<string, CardImageStatus>>({});

  const [openPinId, setOpenPinId] = useState<string | null>(null);
  const [newlyCreatedPinId, setNewlyCreatedPinId] = useState<string | null>(null);
  const [activeRevisionCardId, setActiveRevisionCardId] = useState<string | null>(null);
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [showAddCardModal, setShowAddCardModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const initialHasViewportRef = useRef<boolean>(
    activeBoard === 'project'
      ? customProject?.viewport !== null
      : demoBoard.viewport !== null
  );
  const demoTimersRef = useRef<number[]>([]);
  const saveDemoTimerRef = useRef<number | null>(null);
  const saveProjectTimerRef = useRef<number | null>(null);
  const latestDemoRef = useRef<BoardState>(demoBoard);
  const latestProjectRef = useRef<CustomProjectState | null>(customProject);
  const latestActiveBoardRef = useRef<BoardMode>(activeBoard);
  const pendingImageRunsRef = useRef<Set<string>>(new Set());
  const objectUrlsRef = useRef<Set<string>>(new Set());

  latestDemoRef.current = demoBoard;
  latestProjectRef.current = customProject;
  latestActiveBoardRef.current = activeBoard;

  const trackObjectUrl = useCallback((url: string) => {
    objectUrlsRef.current.add(url);
  }, []);

  const clearDemoTimers = useCallback(() => {
    demoTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    demoTimersRef.current = [];
  }, []);

  useEffect(() => {
    const flushState = () => {
      saveBoardState(latestDemoRef.current);
      saveCustomProjectState(latestProjectRef.current);
      saveActiveBoardMode(latestActiveBoardRef.current);
    };
    window.addEventListener('beforeunload', flushState);
    return () => {
      window.removeEventListener('beforeunload', flushState);
      clearDemoTimers();
      if (saveDemoTimerRef.current !== null) window.clearTimeout(saveDemoTimerRef.current);
      if (saveProjectTimerRef.current !== null) window.clearTimeout(saveProjectTimerRef.current);
      flushState();
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current.clear();
    };
  }, [clearDemoTimers]);

  // Load saved IndexedDB image runs for the active custom project on mount / project switch
  useEffect(() => {
    const projectId = customProject?.id;
    if (!projectId) return;

    let cancelled = false;
    getProjectImageRuns(projectId)
      .then((records) => {
        if (cancelled || latestProjectRef.current?.id !== projectId) return;

        const grouped: Record<string, CardImageRunView[]> = {};
        for (const rec of records) {
          const key = makeRunCompositeKey(rec.projectId, rec.cardId);
          const view = recordToRunView(rec, true, trackObjectUrl);
          if (!grouped[key]) grouped[key] = [];
          grouped[key].push(view);
        }

        // Preserve any unsaved in-memory runs for this project if already present
        setImageRunsByKey((prev) => {
          const next = { ...prev };
          for (const [key, loadedRuns] of Object.entries(grouped)) {
            const existingUnsaved = (prev[key] ?? []).filter((r) => !r.savedToDb);
            const merged = [...existingUnsaved, ...loadedRuns];
            merged.sort((a, b) => b.createdAt - a.createdAt);
            next[key] = merged;
          }
          return next;
        });
      })
      .catch(() => {
        // Existing projects without IndexedDB or blocked storage still open normally
      });

    return () => {
      cancelled = true;
    };
  }, [customProject?.id, trackObjectUrl]);

  // Persist demo board separately
  useEffect(() => {
    if (saveDemoTimerRef.current !== null) {
      window.clearTimeout(saveDemoTimerRef.current);
    }
    saveDemoTimerRef.current = window.setTimeout(() => {
      saveBoardState(demoBoard);
    }, 60);
  }, [demoBoard]);

  // Persist custom project separately
  useEffect(() => {
    if (saveProjectTimerRef.current !== null) {
      window.clearTimeout(saveProjectTimerRef.current);
    }
    saveProjectTimerRef.current = window.setTimeout(() => {
      saveCustomProjectState(customProject);
    }, 60);
  }, [customProject]);

  // Persist active board choice
  useEffect(() => {
    saveActiveBoardMode(activeBoard);
  }, [activeBoard]);

  const handleSaveApiKey = useCallback((key: string, remember: boolean) => {
    const trimmed = key.trim();
    const result = saveApiKeyPreference(trimmed, remember);
    setApiKey(trimmed);
    setIsKeyRemembered(result.persisted);
    // Clear any missing-key error on custom cards once a key is supplied
    if (trimmed) {
      setImageStatusByKey((prev) => {
        const next: Record<string, CardImageStatus> = {};
        for (const [k, status] of Object.entries(prev)) {
          next[k] = status.missingKey
            ? { ...status, error: null, missingKey: false }
            : status;
        }
        return next;
      });
    }
    return result;
  }, []);

  const handleClearApiKey = useCallback(() => {
    clearRememberedApiKey();
    setApiKey('');
    setIsKeyRemembered(false);
  }, []);

  const applyViewportForBoard = useCallback(
    (mode: BoardMode, targetProject: CustomProjectState | null, targetDemo: BoardState) => {
      window.requestAnimationFrame(() => {
        const vp = mode === 'project' ? targetProject?.viewport : targetDemo.viewport;
        if (vp) {
          setViewport(vp, { duration: 200 });
        } else {
          fitView({ padding: 0.24, maxZoom: 1, duration: 250 });
        }
      });
    },
    [fitView, setViewport]
  );

  const handleSwitchBoard = useCallback(
    (mode: BoardMode) => {
      if (mode === 'project' && !customProject) return;
      setOpenPinId(null);
      setNewlyCreatedPinId(null);
      setActiveRevisionCardId(null);
      setActiveBoard(mode);
      applyViewportForBoard(mode, customProject, demoBoard);
    },
    [customProject, demoBoard, applyViewportForBoard]
  );

  const handleCreateProject = useCallback(
    (name: string, description: string) => {
      const nextProject: CustomProjectState = {
        version: 1,
        id: `project-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        description,
        cards: [],
        pins: [],
        revisions: {},
        viewport: { x: 0, y: 0, zoom: 1 },
        createdAt: Date.now(),
      };
      setOpenPinId(null);
      setNewlyCreatedPinId(null);
      setActiveRevisionCardId(null);
      setShowNewProjectModal(false);
      setCustomProject(nextProject);
      setActiveBoard('project');
      saveCustomProjectState(nextProject);
      saveActiveBoardMode('project');
      window.requestAnimationFrame(() => {
        setViewport({ x: 0, y: 0, zoom: 1 }, { duration: 150 });
      });
    },
    [setViewport]
  );

  const handleAddCustomCard = useCallback(
    (title: string, body: string) => {
      if (!customProject) return;

      const count = customProject.cards.length;
      const container = canvasContainerRef.current;
      let position = { x: 100 + (count % 3) * 400, y: 110 + Math.floor(count / 3) * 280 };

      if (container) {
        const rect = container.getBoundingClientRect();
        const colOffset = (count % 3) - 1;
        const rowOffset = Math.floor(count / 3) % 2;
        const screenX = rect.left + rect.width * 0.5 - 184 + colOffset * 48;
        const screenY = rect.top + rect.height * 0.34 - 80 + rowOffset * 44;
        const flowPos = screenToFlowPosition({ x: screenX, y: screenY });
        position = {
          x: Math.round(flowPos.x),
          y: Math.round(flowPos.y),
        };
      }

      const id = `card-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const now = Date.now();
      const newCard: CustomCard = {
        id,
        order: count + 1,
        title,
        body,
        position,
        createdAt: now,
        updatedAt: now,
      };

      setCustomProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          cards: [...prev.cards, newCard],
          revisions: {
            ...prev.revisions,
            [id]: {
              cardId: id,
              brief: '',
              preview: null,
              status: 'idle',
              acceptedCount: 0,
              lastUpdatedAt: null,
            },
          },
        };
      });
      setShowAddCardModal(false);
    },
    [customProject, screenToFlowPosition]
  );

  const handleSaveCustomCard = useCallback((cardId: string, title: string, body: string) => {
    setCustomProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        cards: prev.cards.map((c) =>
          c.id === cardId ? { ...c, title, body, updatedAt: Date.now() } : c
        ),
      };
    });
  }, []);

  // Real Gemini 3.1 Flash Lite Image generation per custom card (never runs on load/edit/save/reload)
  const handleRunCardImage = useCallback(
    async (cardId: string) => {
      const project = latestProjectRef.current;
      if (!project) return;

      const card = project.cards.find((c) => c.id === cardId);
      if (!card) return;

      const targetProjectId = project.id;
      const targetCardId = card.id;
      const runKey = makeRunCompositeKey(targetProjectId, targetCardId);

      // Guard against repeat clicks while a run on this card is pending
      if (pendingImageRunsRef.current.has(runKey)) {
        return;
      }

      const keySnapshot = apiKey.trim();
      if (!keySnapshot) {
        setImageStatusByKey((prev) => ({
          ...prev,
          [runKey]: {
            isRunning: false,
            error: 'No Gemini API key set.',
            missingKey: true,
            storageWarning: prev[runKey]?.storageWarning ?? null,
          },
        }));
        return;
      }

      // Snapshot ONLY this card's saved title, body, and non-empty pins
      const isolatedPins = project.pins.filter((p) => p.cardId === targetCardId);
      const promptSnapshot = buildCardImagePrompt(card, isolatedPins);
      const cardTitleSnapshot = card.title;
      const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      pendingImageRunsRef.current.add(runKey);
      setImageStatusByKey((prev) => ({
        ...prev,
        [runKey]: {
          isRunning: true,
          error: null,
          missingKey: false,
          storageWarning: null,
        },
      }));

      try {
        const images = await generateGeminiCardImage(promptSnapshot, keySnapshot);

        const record: ImageRunRecord = {
          id: runId,
          projectId: targetProjectId,
          cardId: targetCardId,
          createdAt: Date.now(),
          promptSnapshot,
          cardTitleSnapshot,
          images,
        };

        let savedToDb = true;
        let storageWarning: string | null = null;
        try {
          await saveImageRun(record);
        } catch {
          savedToDb = false;
          storageWarning =
            'Local image storage failed. Your previous runs were kept, and you can download this new image now, but it was not saved.';
        }

        // Key result strictly to original project & card; never attach if project was replaced
        const currentProj = latestProjectRef.current;
        const cardStillExists =
          currentProj?.id === targetProjectId &&
          currentProj.cards.some((c) => c.id === targetCardId);

        if (cardStillExists) {
          const runView = recordToRunView(record, savedToDb, trackObjectUrl);
          setImageRunsByKey((prev) => ({
            ...prev,
            [runKey]: [runView, ...(prev[runKey] ?? [])],
          }));
          setImageStatusByKey((prev) => ({
            ...prev,
            [runKey]: {
              isRunning: false,
              error: null,
              missingKey: false,
              storageWarning,
            },
          }));
        } else {
          setImageStatusByKey((prev) => ({
            ...prev,
            [runKey]: {
              ...DEFAULT_IMAGE_STATUS,
            },
          }));
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Image generation failed. Check your connection and try again.';
        const rejectedKey = message.toLowerCase().includes('settings');
        setImageStatusByKey((prev) => ({
          ...prev,
          [runKey]: {
            isRunning: false,
            error: message,
            missingKey: rejectedKey,
            storageWarning: prev[runKey]?.storageWarning ?? null,
          },
        }));
      } finally {
        pendingImageRunsRef.current.delete(runKey);
      }
    },
    [apiKey, trackObjectUrl]
  );

  // Demo run controls (isolated from customProject)
  const handleRunDemo = useCallback(() => {
    clearDemoTimers();
    setOpenPinId(null);
    setActiveRevisionCardId(null);

    setDemoBoard((prev) => ({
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

    schedule(950, () => {
      setDemoBoard((prev) => ({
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

    schedule(1450, () => {
      setDemoBoard((prev) => ({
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

    schedule(2650, () => {
      setDemoBoard((prev) => ({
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

    schedule(3150, () => {
      setDemoBoard((prev) => ({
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

    schedule(4200, () => {
      setDemoBoard((prev) => ({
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

  const handleResetDemo = useCallback(() => {
    clearDemoTimers();
    clearBoardState();
    setOpenPinId(null);
    setNewlyCreatedPinId(null);
    setActiveRevisionCardId(null);
    setDemoBoard(createInitialBoardState());
    window.requestAnimationFrame(() => {
      fitView({ padding: 0.28, maxZoom: 1, duration: 250 });
    });
  }, [clearDemoTimers, fitView]);

  // Pin handlers for Demo board
  const handleAddDemoPin = useCallback(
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
      setDemoBoard((prev) => ({
        ...prev,
        pins: [...prev.pins, newPin],
      }));
      setNewlyCreatedPinId(id);
      setOpenPinId(id);
    },
    []
  );

  // Pin handlers for Custom Project board
  const handleAddCustomPin = useCallback(
    (cardId: string, xPercent: number, yPercent: number) => {
      const id = `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const newPin: CustomPinNote = {
        id,
        cardId,
        xPercent,
        yPercent,
        text: '',
        createdAt: Date.now(),
      };
      setCustomProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pins: [...prev.pins, newPin],
        };
      });
      setNewlyCreatedPinId(id);
      setOpenPinId(id);
    },
    []
  );

  const handleTogglePin = useCallback((pinId: string) => {
    setNewlyCreatedPinId(null);
    setOpenPinId((curr) => (curr === pinId ? null : pinId));
  }, []);

  const handleUpdatePinText = useCallback(
    (pinId: string, text: string) => {
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            pins: prev.pins.map((pin) => (pin.id === pinId ? { ...pin, text } : pin)),
          };
        });
      } else {
        setDemoBoard((prev) => ({
          ...prev,
          pins: prev.pins.map((pin) => (pin.id === pinId ? { ...pin, text } : pin)),
        }));
      }
    },
    [activeBoard]
  );

  const handleDeletePin = useCallback(
    (pinId: string) => {
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            pins: prev.pins.filter((pin) => pin.id !== pinId),
          };
        });
      } else {
        setDemoBoard((prev) => ({
          ...prev,
          pins: prev.pins.filter((pin) => pin.id !== pinId),
        }));
      }
      setOpenPinId((curr) => (curr === pinId ? null : curr));
      setNewlyCreatedPinId((curr) => (curr === pinId ? null : curr));
    },
    [activeBoard]
  );

  const handleClosePin = useCallback(() => {
    setOpenPinId(null);
    setNewlyCreatedPinId(null);
  }, []);

  // Revision handlers (strictly isolated per card on whichever board is active)
  const handleOpenRevision = useCallback(
    (cardId: string) => {
      setOpenPinId(null);
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          const card = prev.cards.find((c) => c.id === cardId);
          if (!card) return prev;

          const existingRev = prev.revisions[cardId] ?? {
            cardId,
            brief: '',
            preview: null,
            status: 'idle' as const,
            acceptedCount: 0,
            lastUpdatedAt: null,
          };
          const isolatedPins = prev.pins.filter((p) => p.cardId === cardId);
          const nextBrief =
            existingRev.status === 'previewing' && existingRev.brief.trim().length > 0
              ? existingRev.brief
              : buildCustomCardRevisionBrief(card, isolatedPins);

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
      } else {
        const demoId = cardId as CardId;
        setDemoBoard((prev) => {
          const card = prev.cards[demoId];
          const existingRev = prev.revisions[demoId];
          const isolatedPins = prev.pins.filter((p) => p.cardId === demoId);
          const nextBrief =
            existingRev.status === 'previewing' && existingRev.brief.trim().length > 0
              ? existingRev.brief
              : buildCardRevisionBrief(card, isolatedPins);

          return {
            ...prev,
            revisions: {
              ...prev.revisions,
              [demoId]: {
                ...existingRev,
                brief: nextBrief,
                status: existingRev.preview ? 'previewing' : 'briefing',
              },
            },
          };
        });
      }
      setActiveRevisionCardId(cardId);
    },
    [activeBoard]
  );

  const handleUpdateBrief = useCallback(
    (cardId: string, brief: string) => {
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          const existing = prev.revisions[cardId] ?? {
            cardId,
            brief: '',
            preview: null,
            status: 'briefing' as const,
            acceptedCount: 0,
            lastUpdatedAt: null,
          };
          return {
            ...prev,
            revisions: {
              ...prev.revisions,
              [cardId]: { ...existing, brief },
            },
          };
        });
      } else {
        const demoId = cardId as CardId;
        setDemoBoard((prev) => ({
          ...prev,
          revisions: {
            ...prev.revisions,
            [demoId]: { ...prev.revisions[demoId], brief },
          },
        }));
      }
    },
    [activeBoard]
  );

  const handleRebuildBrief = useCallback(
    (cardId: string) => {
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          const card = prev.cards.find((c) => c.id === cardId);
          if (!card) return prev;
          const isolatedPins = prev.pins.filter((p) => p.cardId === cardId);
          const rebuilt = buildCustomCardRevisionBrief(card, isolatedPins);
          const existing = prev.revisions[cardId] ?? {
            cardId,
            brief: '',
            preview: null,
            status: 'briefing' as const,
            acceptedCount: 0,
            lastUpdatedAt: null,
          };
          return {
            ...prev,
            revisions: {
              ...prev.revisions,
              [cardId]: { ...existing, brief: rebuilt },
            },
          };
        });
      } else {
        const demoId = cardId as CardId;
        setDemoBoard((prev) => {
          const card = prev.cards[demoId];
          const isolatedPins = prev.pins.filter((p) => p.cardId === demoId);
          const rebuilt = buildCardRevisionBrief(card, isolatedPins);
          return {
            ...prev,
            revisions: {
              ...prev.revisions,
              [demoId]: { ...prev.revisions[demoId], brief: rebuilt },
            },
          };
        });
      }
    },
    [activeBoard]
  );

  const handleGeneratePreview = useCallback(
    (cardId: string) => {
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          const card = prev.cards.find((c) => c.id === cardId);
          if (!card) return prev;
          const isolatedPins = prev.pins.filter((p) => p.cardId === cardId);
          const rev = prev.revisions[cardId] ?? {
            cardId,
            brief: buildCustomCardRevisionBrief(card, isolatedPins),
            preview: null,
            status: 'idle' as const,
            acceptedCount: 0,
            lastUpdatedAt: null,
          };
          const preview = generateCustomCardSampleRevision(card, isolatedPins, rev.brief);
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
      } else {
        const demoId = cardId as CardId;
        setDemoBoard((prev) => {
          const card = prev.cards[demoId];
          const isolatedPins = prev.pins.filter((p) => p.cardId === demoId);
          const rev = prev.revisions[demoId];
          const preview = generateSampleRevision(card, isolatedPins, rev.brief);
          return {
            ...prev,
            revisions: {
              ...prev.revisions,
              [demoId]: {
                ...rev,
                preview,
                status: 'previewing',
                lastUpdatedAt: Date.now(),
              },
            },
          };
        });
      }
    },
    [activeBoard]
  );

  const handleAcceptRevision = useCallback(
    (cardId: string) => {
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          const rev = prev.revisions[cardId];
          if (!rev?.preview) return prev;
          return {
            ...prev,
            cards: prev.cards.map((c) =>
              c.id === cardId
                ? {
                    ...c,
                    title: rev.preview!.title,
                    body: rev.preview!.body,
                    updatedAt: Date.now(),
                  }
                : c
            ),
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
      } else {
        const demoId = cardId as CardId;
        setDemoBoard((prev) => {
          const rev = prev.revisions[demoId];
          if (!rev.preview) return prev;
          const targetCard = prev.cards[demoId];
          return {
            ...prev,
            cards: {
              ...prev.cards,
              [demoId]: {
                ...targetCard,
                content: rev.preview,
              },
            },
            revisions: {
              ...prev.revisions,
              [demoId]: {
                ...rev,
                preview: null,
                status: 'accepted',
                acceptedCount: rev.acceptedCount + 1,
                lastUpdatedAt: Date.now(),
              },
            },
          };
        });
      }
      setActiveRevisionCardId(null);
    },
    [activeBoard]
  );

  const handleRejectRevision = useCallback(
    (cardId: string) => {
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          const rev = prev.revisions[cardId];
          if (!rev) return prev;
          return {
            ...prev,
            revisions: {
              ...prev.revisions,
              [cardId]: {
                ...rev,
                preview: null,
                status: 'rejected',
                lastUpdatedAt: Date.now(),
              },
            },
          };
        });
      } else {
        const demoId = cardId as CardId;
        setDemoBoard((prev) => ({
          ...prev,
          revisions: {
            ...prev.revisions,
            [demoId]: {
              ...prev.revisions[demoId],
              preview: null,
              status: 'rejected',
              lastUpdatedAt: Date.now(),
            },
          },
        }));
      }
    },
    [activeBoard]
  );

  const nodes: AnyFlowNode[] = useMemo(() => {
    if (activeBoard === 'project' && customProject) {
      return customProject.cards.map((card) => {
        const cardPins = customProject.pins.filter((p) => p.cardId === card.id);
        const revState = customProject.revisions[card.id] ?? {
          cardId: card.id,
          brief: '',
          preview: null,
          status: 'idle' as const,
          acceptedCount: 0,
          lastUpdatedAt: null,
        };
        const runKey = makeRunCompositeKey(customProject.id, card.id);
        const imageRuns = imageRunsByKey[runKey] ?? [];
        const imageStatus = imageStatusByKey[runKey] ?? DEFAULT_IMAGE_STATUS;

        return {
          id: card.id,
          type: 'customCard',
          position: card.position,
          draggable: true,
          data: {
            card,
            pins: cardPins,
            openPinId,
            newlyCreatedPinId,
            revisionState: revState,
            imageRuns,
            imageStatus,
            onAddPin: handleAddCustomPin,
            onTogglePin: handleTogglePin,
            onUpdatePinText: handleUpdatePinText,
            onDeletePin: handleDeletePin,
            onClosePin: handleClosePin,
            onSaveCard: handleSaveCustomCard,
            onOpenRevision: handleOpenRevision,
            onRunImage: handleRunCardImage,
            onOpenSettings: () => setShowSettingsModal(true),
          },
        };
      });
    }

    return CARD_ORDER.filter((id) => demoBoard.cards[id].revealed).map((id) => {
      const card = demoBoard.cards[id];
      const cardPins = demoBoard.pins.filter((pin) => pin.cardId === id);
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
          revisionState: demoBoard.revisions[id],
          onAddPin: handleAddDemoPin,
          onTogglePin: handleTogglePin,
          onUpdatePinText: handleUpdatePinText,
          onDeletePin: handleDeletePin,
          onClosePin: handleClosePin,
          onOpenRevision: handleOpenRevision,
        },
      };
    });
  }, [
    activeBoard,
    customProject,
    demoBoard.cards,
    demoBoard.pins,
    demoBoard.revisions,
    imageRunsByKey,
    imageStatusByKey,
    openPinId,
    newlyCreatedPinId,
    handleAddCustomPin,
    handleAddDemoPin,
    handleTogglePin,
    handleUpdatePinText,
    handleDeletePin,
    handleClosePin,
    handleSaveCustomCard,
    handleOpenRevision,
    handleRunCardImage,
  ]);

  const edges: Edge[] = useMemo(() => {
    if (activeBoard === 'project') return [];

    const result: Edge[] = [];
    if (demoBoard.cards['draft-workflow'].revealed) {
      const working = demoBoard.cards['draft-workflow'].status === 'Working';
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
    if (demoBoard.cards['review-draft'].revealed) {
      const working = demoBoard.cards['review-draft'].status === 'Working';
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
  }, [activeBoard, demoBoard.cards]);

  const onNodesChange: OnNodesChange<AnyFlowNode> = useCallback(
    (changes) => {
      if (activeBoard === 'project') {
        setCustomProject((prev) => {
          if (!prev) return prev;
          const currentNodes: CustomFlowNode[] = prev.cards.map((card) => ({
            id: card.id,
            type: 'customCard',
            position: card.position,
            data: {} as CustomFlowNode['data'],
          }));
          const updatedNodes = changes.applyTo(currentNodes);
          const posMap = new Map(updatedNodes.map((n) => [n.id, n.position]));
          let changed = false;
          const nextCards = prev.cards.map((card) => {
            const nextPos = posMap.get(card.id);
            if (nextPos && (nextPos.x !== card.position.x || nextPos.y !== card.position.y)) {
              changed = true;
              return { ...card, position: { x: nextPos.x, y: nextPos.y } };
            }
            return card;
          });
          return changed ? { ...prev, cards: nextCards } : prev;
        });
        return;
      }

      setDemoBoard((prev) => {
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
    },
    [activeBoard]
  );

  const handleMoveEnd = useCallback(
    (_event: unknown, viewport: Viewport) => {
      const rounded = {
        x: Math.round(viewport.x * 100) / 100,
        y: Math.round(viewport.y * 100) / 100,
        zoom: Math.round(viewport.zoom * 1000) / 1000,
      };
      if (activeBoard === 'project') {
        setCustomProject((prev) => (prev ? { ...prev, viewport: rounded } : prev));
      } else {
        setDemoBoard((prev) => ({ ...prev, viewport: rounded }));
      }
    },
    [activeBoard]
  );

  const activeStepLabel = useMemo(() => {
    const workingCard = CARD_ORDER.map((id) => demoBoard.cards[id]).find(
      (c) => c.revealed && c.status === 'Working'
    );
    return workingCard ? workingCard.title : null;
  }, [demoBoard.cards]);

  const totalPins =
    activeBoard === 'project'
      ? customProject?.pins.length ?? 0
      : demoBoard.pins.length;

  const activeRevisionTarget = useMemo(() => {
    if (!activeRevisionCardId) return null;

    if (activeBoard === 'project' && customProject) {
      const card = customProject.cards.find((c) => c.id === activeRevisionCardId);
      if (!card) return null;
      const rev = customProject.revisions[card.id] ?? {
        cardId: card.id,
        brief: '',
        preview: null,
        status: 'idle' as const,
        acceptedCount: 0,
        lastUpdatedAt: null,
      };
      return {
        isCustom: true,
        cardId: card.id,
        cardOrder: card.order,
        cardTitle: card.title,
        originalDemoContent: null,
        previewDemoContent: null,
        originalCustomContent: { title: card.title, body: card.body },
        previewCustomContent: rev.preview,
        pinCount: customProject.pins.filter((p) => p.cardId === card.id).length,
        brief: rev.brief,
        revisionStatus: rev.status,
      };
    }

    const demoId = activeRevisionCardId as CardId;
    const card = demoBoard.cards[demoId];
    if (!card) return null;
    const rev = demoBoard.revisions[demoId];
    return {
      isCustom: false,
      cardId: card.id,
      cardOrder: card.order,
      cardTitle: card.title,
      originalDemoContent: card.content,
      previewDemoContent: rev.preview,
      originalCustomContent: null,
      previewCustomContent: null,
      pinCount: demoBoard.pins.filter((p) => p.cardId === card.id).length,
      brief: rev.brief,
      revisionStatus: rev.status,
    };
  }, [activeRevisionCardId, activeBoard, customProject, demoBoard]);

  const initialViewport =
    activeBoard === 'project'
      ? customProject?.viewport ?? { x: 48, y: 48, zoom: 1 }
      : demoBoard.viewport ?? { x: 48, y: 48, zoom: 0.95 };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0E14] text-slate-100 overflow-hidden">
      <TopBar
        activeBoard={activeBoard}
        projectName={customProject?.name ?? null}
        projectCardCount={customProject?.cards.length ?? 0}
        demoState={demoBoard.demoState}
        activeStepLabel={activeStepLabel}
        totalPins={totalPins}
        hasApiKey={apiKey.trim().length > 0}
        onSwitchBoard={handleSwitchBoard}
        onOpenNewProject={() => setShowNewProjectModal(true)}
        onOpenAddCard={() => setShowAddCardModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onRunDemo={handleRunDemo}
        onResetDemo={handleResetDemo}
      />

      <main ref={canvasContainerRef} className="relative flex-1 min-h-0 w-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onPaneClick={handleClosePin}
          onMoveEnd={handleMoveEnd}
          defaultViewport={initialViewport}
          fitView={!initialHasViewportRef.current && nodes.length > 0}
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
              if (activeBoard === 'project') return '#475569';
              const id = node.id as CardId;
              const status = demoBoard.cards[id]?.status;
              if (status === 'Working') return '#38BDF8';
              if (status === 'Done') return '#10B981';
              return '#334155';
            }}
            maskColor="rgba(11, 14, 20, 0.72)"
          />
        </ReactFlow>

        {/* Quiet canvas helper label on idle Demo board */}
        {activeBoard === 'demo' && demoBoard.demoState === 'idle' && (
          <div className="pointer-events-none absolute top-4 left-4 rounded-lg border border-slate-800/90 bg-[#131822]/95 px-3.5 py-2.5 text-xs text-slate-300 shadow-lg max-w-xs">
            <span className="font-semibold text-slate-100">Demo workspace</span>
            <span className="text-slate-500 mx-1.5">·</span>
            <span>
              Click <strong className="text-sky-400 font-semibold">Run demo</strong> to simulate
              the 3-step plan, drag cards anywhere, or click a card spot to pin a note.
            </span>
          </div>
        )}

        {/* Quiet project context header on populated Project board */}
        {activeBoard === 'project' && customProject && customProject.cards.length > 0 && (
          <div className="pointer-events-none absolute top-4 left-4 rounded-lg border border-slate-800/90 bg-[#131822]/95 px-3.5 py-2.5 text-xs text-slate-300 shadow-lg max-w-sm">
            <div className="font-semibold text-slate-100">{customProject.name}</div>
            {customProject.description && (
              <div className="text-slate-400 mt-0.5 leading-relaxed">
                {customProject.description}
              </div>
            )}
          </div>
        )}

        {/* Empty Project Board callout */}
        {activeBoard === 'project' && customProject && customProject.cards.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="pointer-events-auto w-full max-w-md rounded-xl border border-slate-800 bg-[#131822]/95 p-6 text-center shadow-2xl">
              <h2 className="font-display text-base font-semibold text-slate-100">
                {customProject.name}
              </h2>
              {customProject.description && (
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  {customProject.description}
                </p>
              )}
              <p className="text-xs text-slate-400 mt-3 leading-relaxed">
                This board is empty. Add cards with titles and multiline bodies, then pin notes,
                generate 2D concept images, or propose revisions on any card.
              </p>
              <button
                type="button"
                onClick={() => setShowAddCardModal(true)}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add card</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {showSettingsModal && (
        <SettingsModal
          currentKey={apiKey}
          isRemembered={isKeyRemembered}
          onSaveKey={handleSaveApiKey}
          onClearKey={handleClearApiKey}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {showNewProjectModal && (
        <NewProjectModal
          hasExistingProject={customProject !== null}
          existingProjectName={customProject?.name}
          onCreateProject={handleCreateProject}
          onClose={() => setShowNewProjectModal(false)}
        />
      )}

      {showAddCardModal && (
        <AddCardModal
          onAddCard={handleAddCustomCard}
          onClose={() => setShowAddCardModal(false)}
        />
      )}

      {activeRevisionTarget && (
        <RevisionModal
          cardId={activeRevisionTarget.cardId}
          cardOrder={activeRevisionTarget.cardOrder}
          cardTitle={activeRevisionTarget.cardTitle}
          isCustomCard={activeRevisionTarget.isCustom}
          originalDemoContent={activeRevisionTarget.originalDemoContent}
          previewDemoContent={activeRevisionTarget.previewDemoContent}
          originalCustomContent={activeRevisionTarget.originalCustomContent}
          previewCustomContent={activeRevisionTarget.previewCustomContent}
          pinCount={activeRevisionTarget.pinCount}
          brief={activeRevisionTarget.brief}
          revisionStatus={activeRevisionTarget.revisionStatus}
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
