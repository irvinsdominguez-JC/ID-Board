import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Edge,
  EdgeTypes,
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
import { BottomPromptBar, SelectedSteerTarget } from './components/BottomPromptBar';
import { CardLayoutUpdate, CustomCardNode, CustomFlowNode } from './components/CustomCardNode';
import { ImageLightboxModal, ImagePreviewPayload } from './components/ImageLightboxModal';
import { LabeledBranchEdge } from './components/LabeledBranchEdge';
import { AddCardModal, NewProjectModal } from './components/ProjectModals';
import { RevisionModal } from './components/RevisionModal';
import { TopBar } from './components/TopBar';
import { WorkflowCardNode, WorkflowFlowNode } from './components/WorkflowCardNode';
import {
  buildCardRevisionBrief,
  buildCustomCardRevisionBrief,
  buildSimulatedDemoBranchContent,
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
  ImageMarkupState,
  ImageRunRecord,
  PinNote,
  ProjectImageHistoryState,
} from './types/storyboard';
import {
  blobToSourceImage,
  buildCardImageEditPrompt,
  buildCardImagePrompt,
  buildMarkupSummaryForAI,
  buildSteeredImageEditPrompt,
  generateGeminiCardImage,
  GeminiImageError,
  getExtensionForMimeType,
  hasActiveImageMarkup,
  renderAnnotatedImageToSourceInput,
  SourceImageInput,
  steerGeminiCard,
  validateAndEncodeReferenceBlob,
} from './utils/geminiImage';
import { getImageRunRecord, getProjectImageRuns, saveImageRun } from './utils/imageDb';
import {
  clearBoardState,
  loadActiveBoardMode,
  loadBoardState,
  loadCustomProjectState,
  loadImageMarkupMap,
  saveActiveBoardMode,
  saveBoardState,
  saveCustomProjectState,
  saveImageMarkupMap,
} from './utils/storage';

type AnyFlowNode = WorkflowFlowNode | CustomFlowNode;

const nodeTypes: NodeTypes = {
  workflowCard: WorkflowCardNode,
  customCard: CustomCardNode,
};

const edgeTypes: EdgeTypes = {
  labeledBranch: LabeledBranchEdge,
};

const DEFAULT_IMAGE_STATUS: CardImageStatus = {
  isRunning: false,
  error: null,
  storageWarning: null,
};

function makeRunCompositeKey(projectId: string, cardId: string): string {
  return `${projectId}:${cardId}`;
}

function makeImageMarkupKey(projectId: string, cardId: string, runId: string): string {
  return `${projectId}:${cardId}:${runId}`;
}

function truncateEdgeLabel(text: string, maxLen = 34): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}

function isCoreDemoCardId(cardId: string): cardId is CardId {
  return (CARD_ORDER as string[]).includes(cardId);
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
      const hasBlob = typeof Blob !== 'undefined' && img?.blob instanceof Blob;
      const objectUrl = hasBlob ? URL.createObjectURL(img.blob) : '';
      if (objectUrl) {
        trackUrl(objectUrl);
      }
      const mimeType = img?.mimeType || 'image/png';
      return {
        mimeType,
        objectUrl,
        extension: getExtensionForMimeType(mimeType),
        blob: hasBlob ? img.blob : undefined,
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

  // Per-(projectId:cardId) image runs & status
  const [imageRunsByKey, setImageRunsByKey] = useState<Record<string, CardImageRunView[]>>({});
  const [imageStatusByKey, setImageStatusByKey] = useState<Record<string, CardImageStatus>>({});
  const [imageMarkupByKey, setImageMarkupByKey] = useState<Record<string, ImageMarkupState>>(() =>
    loadImageMarkupMap()
  );
  const [imageHistoryState, setImageHistoryState] = useState<ProjectImageHistoryState>(() => ({
    projectId: customProject?.id ?? null,
    status: customProject ? 'loading' : 'idle',
    error: null,
  }));

  const [openPinId, setOpenPinId] = useState<string | null>(null);
  const [newlyCreatedPinId, setNewlyCreatedPinId] = useState<string | null>(null);
  const [pinningCardId, setPinningCardId] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [isSteering, setIsSteering] = useState(false);
  const [steerError, setSteerError] = useState<string | null>(null);
  const [activeRevisionCardId, setActiveRevisionCardId] = useState<string | null>(null);
  const [activeLightboxImage, setActiveLightboxImage] = useState<ImagePreviewPayload | null>(null);
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [showAddCardModal, setShowAddCardModal] = useState(false);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const nodeMeasuredByIdRef = useRef<Record<string, { width?: number; height?: number }>>({});
  const initialHasViewportRef = useRef<boolean>(
    activeBoard === 'project'
      ? customProject?.viewport !== null
      : demoBoard.viewport !== null
  );
  const demoTimersRef = useRef<number[]>([]);
  const saveDemoTimerRef = useRef<number | null>(null);
  const saveProjectTimerRef = useRef<number | null>(null);
  const saveMarkupTimerRef = useRef<number | null>(null);
  const latestDemoRef = useRef<BoardState>(demoBoard);
  const latestProjectRef = useRef<CustomProjectState | null>(customProject);
  const latestActiveBoardRef = useRef<BoardMode>(activeBoard);
  const latestImageRunsByKeyRef = useRef<Record<string, CardImageRunView[]>>(imageRunsByKey);
  const latestImageMarkupByKeyRef = useRef<Record<string, ImageMarkupState>>(imageMarkupByKey);
  const latestHistoryStateRef = useRef<ProjectImageHistoryState>(imageHistoryState);
  const pendingImageRunsRef = useRef<Set<string>>(new Set());
  const objectUrlsRef = useRef<Set<string>>(new Set());

  latestDemoRef.current = demoBoard;
  latestProjectRef.current = customProject;
  latestActiveBoardRef.current = activeBoard;
  latestImageRunsByKeyRef.current = imageRunsByKey;
  latestImageMarkupByKeyRef.current = imageMarkupByKey;
  latestHistoryStateRef.current = imageHistoryState;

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
      saveImageMarkupMap(latestImageMarkupByKeyRef.current);
    };
    window.addEventListener('beforeunload', flushState);
    return () => {
      window.removeEventListener('beforeunload', flushState);
      clearDemoTimers();
      if (saveDemoTimerRef.current !== null) window.clearTimeout(saveDemoTimerRef.current);
      if (saveProjectTimerRef.current !== null) window.clearTimeout(saveProjectTimerRef.current);
      if (saveMarkupTimerRef.current !== null) window.clearTimeout(saveMarkupTimerRef.current);
      flushState();
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current.clear();
    };
  }, [clearDemoTimers]);

  useEffect(() => {
    if (!pinningCardId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinningCardId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pinningCardId]);

  // Load saved IndexedDB image runs for the active custom project on mount / project switch
  useEffect(() => {
    const projectId = customProject?.id;
    if (!projectId) {
      setImageHistoryState({ projectId: null, status: 'idle', error: null });
      return;
    }

    let cancelled = false;
    setImageHistoryState({ projectId, status: 'loading', error: null });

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
        setImageHistoryState({ projectId, status: 'loaded', error: null });
      })
      .catch(() => {
        if (cancelled || latestProjectRef.current?.id !== projectId) return;
        setImageHistoryState({
          projectId,
          status: 'error',
          error:
            'Could not read saved image history from local storage. Choose Start fresh to generate a new image without a reference.',
        });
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

  // Persist image markup annotations
  useEffect(() => {
    if (saveMarkupTimerRef.current !== null) {
      window.clearTimeout(saveMarkupTimerRef.current);
    }
    saveMarkupTimerRef.current = window.setTimeout(() => {
      saveImageMarkupMap(imageMarkupByKey);
    }, 80);
  }, [imageMarkupByKey]);

  const handleChangeImageMarkup = useCallback(
    (cardId: string, runId: string, next: ImageMarkupState) => {
      const project = latestProjectRef.current;
      if (!project) return;
      const markupKey = makeImageMarkupKey(project.id, cardId, runId);
      setImageMarkupByKey((prev) => {
        if (!hasActiveImageMarkup(next)) {
          if (!(markupKey in prev)) return prev;
          const updated = { ...prev };
          delete updated[markupKey];
          return updated;
        }
        return {
          ...prev,
          [markupKey]: next,
        };
      });
    },
    []
  );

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
      setPinningCardId(null);
      setSelectedCardId(null);
      setSteerError(null);
      setActiveRevisionCardId(null);
      setActiveLightboxImage(null);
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
      setPinningCardId(null);
      setSelectedCardId(null);
      setSteerError(null);
      setActiveRevisionCardId(null);
      setActiveLightboxImage(null);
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
      setSelectedCardId(id);
      setShowAddCardModal(false);
    },
    [customProject, screenToFlowPosition]
  );

  const handleSaveCustomCard = useCallback(
    (cardId: string, title: string, body: string, layout?: CardLayoutUpdate) => {
      const applyUpdates = (c: CustomCard): CustomCard => ({
        ...c,
        title,
        body,
        width: layout?.width ?? c.width,
        height: layout && 'height' in layout ? layout.height : c.height,
        shape: layout?.shape ?? c.shape,
        updatedAt: Date.now(),
      });

      if (activeBoard === 'demo') {
        setDemoBoard((prev) => ({
          ...prev,
          branches: (prev.branches ?? []).map((c) => (c.id === cardId ? applyUpdates(c) : c)),
        }));
        return;
      }

      setCustomProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          cards: prev.cards.map((c) => (c.id === cardId ? applyUpdates(c) : c)),
        };
      });
    },
    [activeBoard]
  );

  // Real Gemini 3.1 Flash Lite Image generation per custom card (never runs on load/edit/save/reload)
  const executeCardImageRun = useCallback(
    async (
      cardId: string,
      mode: 'edit' | 'fresh' = 'edit',
      options?: {
        targetRunId?: string;
        overrideMarkup?: ImageMarkupState;
      }
    ): Promise<ImagePreviewPayload | null> => {
      const project = latestProjectRef.current;
      if (!project) return null;

      const card = project.cards.find((c) => c.id === cardId);
      if (!card) return null;

      const targetProjectId = project.id;
      const targetCardId = card.id;
      const runKey = makeRunCompositeKey(targetProjectId, targetCardId);

      // Guard against repeat clicks while a run on this card is pending
      if (pendingImageRunsRef.current.has(runKey)) {
        return null;
      }

      // Never decide there is no reference before history finishes loading
      const histState = latestHistoryStateRef.current;
      const isHistoryStillLoading =
        histState.projectId !== targetProjectId ||
        histState.status === 'loading' ||
        histState.status === 'idle';
      if (isHistoryStillLoading && !options?.targetRunId) {
        return null;
      }

      // Never silently switch an edit to a fresh run if history failed to load
      if (mode === 'edit' && histState.status === 'error' && !options?.targetRunId) {
        setImageStatusByKey((prev) => ({
          ...prev,
          [runKey]: {
            isRunning: false,
            error:
              histState.error ||
              'Could not read saved image history from local storage. Choose Start fresh to generate a new image without a reference.',
            storageWarning: prev[runKey]?.storageWarning ?? null,
          },
        }));
        return null;
      }

      // Snapshot ONLY this card's saved title, body, non-empty pins, mode, and reference at click time
      const cardSnapshot: CustomCard = { ...card };
      const isolatedPins = project.pins
        .filter((p) => p.cardId === targetCardId)
        .map((p) => ({ ...p }));
      const cardTitleSnapshot = cardSnapshot.title;
      const runsForCard = latestImageRunsByKeyRef.current[runKey] ?? [];
      const referenceRunSnapshot = options?.targetRunId
        ? runsForCard.find((r) => r.id === options.targetRunId && r.images.length > 0) ?? null
        : runsForCard.find((r) => r.savedToDb && r.images.length > 0) ?? null;

      if (mode === 'edit' && !referenceRunSnapshot) {
        setImageStatusByKey((prev) => ({
          ...prev,
          [runKey]: {
            isRunning: false,
            error:
              'No saved reference image was found for this card. Choose Start fresh to generate a new image.',
            storageWarning: prev[runKey]?.storageWarning ?? null,
          },
        }));
        return null;
      }

      const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      pendingImageRunsRef.current.add(runKey);
      setImageStatusByKey((prev) => ({
        ...prev,
        [runKey]: {
          isRunning: true,
          error: null,
          storageWarning: null,
        },
      }));

      let tempGuideObjectUrl: string | null = null;
      try {
        let promptSnapshot: string;
        let sourceImage: SourceImageInput | undefined;
        let annotationImage: SourceImageInput | undefined;

        if (mode === 'edit' && referenceRunSnapshot) {
          let refBlob: Blob | undefined;
          let refMimeType: string | undefined;

          if (referenceRunSnapshot.savedToDb) {
            let storedRecord: ImageRunRecord | null = null;
            try {
              storedRecord = await getImageRunRecord(
                targetProjectId,
                targetCardId,
                referenceRunSnapshot.id
              );
            } catch {
              throw new GeminiImageError(
                'Saved reference image could not be read from local storage. Choose Start fresh to generate a new image.'
              );
            }

            const refItem = storedRecord?.images?.[0];
            refBlob = refItem?.blob;
            refMimeType = refItem?.mimeType;
          } else {
            const memItem = referenceRunSnapshot.images[0];
            refBlob = memItem?.blob;
            refMimeType = memItem?.mimeType;
          }

          if (!refBlob) {
            throw new GeminiImageError(
              'Saved reference image is missing or unreadable in local storage. Choose Start fresh to generate a new image.'
            );
          }

          sourceImage = await validateAndEncodeReferenceBlob(refBlob, refMimeType);

          const markupKey = makeImageMarkupKey(
            targetProjectId,
            targetCardId,
            referenceRunSnapshot.id
          );
          const rawMarkup = options?.overrideMarkup ?? latestImageMarkupByKeyRef.current[markupKey];
          const activeMarkup = hasActiveImageMarkup(rawMarkup) ? rawMarkup : null;

          if (activeMarkup && activeMarkup.annotations.length > 0) {
            tempGuideObjectUrl = URL.createObjectURL(refBlob);
            annotationImage = await renderAnnotatedImageToSourceInput(
              tempGuideObjectUrl,
              activeMarkup.annotations
            );
          }

          promptSnapshot = buildCardImageEditPrompt(cardSnapshot, isolatedPins, activeMarkup);
        } else {
          promptSnapshot = buildCardImagePrompt(cardSnapshot, isolatedPins);
          sourceImage = undefined;
          annotationImage = undefined;
        }

        const images = await generateGeminiCardImage(promptSnapshot, sourceImage, annotationImage);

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
              storageWarning,
            },
          }));
          const firstImg = runView.images[0];
          if (firstImg?.objectUrl) {
            const slug = cardTitleSnapshot
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .slice(0, 32);
            return {
              imageUrl: firstImg.objectUrl,
              mimeType: firstImg.mimeType,
              cardTitle: cardTitleSnapshot,
              createdAt: runView.createdAt,
              downloadFilename: `${slug || 'concept'}-${runView.id.slice(-6)}.${firstImg.extension}`,
              runLabel: 'Latest run',
              cardId: targetCardId,
              runId: runView.id,
              canAnnotate: true,
            };
          }
          return null;
        }

        setImageStatusByKey((prev) => ({
          ...prev,
          [runKey]: {
            ...DEFAULT_IMAGE_STATUS,
          },
        }));
        return null;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Image generation failed. Check your connection and try again.';
        setImageStatusByKey((prev) => ({
          ...prev,
          [runKey]: {
            isRunning: false,
            error: message,
            storageWarning: prev[runKey]?.storageWarning ?? null,
          },
        }));
        return null;
      } finally {
        if (tempGuideObjectUrl) {
          URL.revokeObjectURL(tempGuideObjectUrl);
        }
        pendingImageRunsRef.current.delete(runKey);
      }
    },
    [trackObjectUrl]
  );

  const handleRunCardImage = useCallback(
    (cardId: string, mode: 'edit' | 'fresh' = 'edit') => {
      void executeCardImageRun(cardId, mode);
    },
    [executeCardImageRun]
  );

  const handleApplyLightboxMarkupEdit = useCallback(
    async (cardId: string, runId: string, markup: ImageMarkupState) => {
      const nextPreview = await executeCardImageRun(cardId, 'edit', {
        targetRunId: runId,
        overrideMarkup: markup,
      });
      if (nextPreview) {
        setActiveLightboxImage(nextPreview);
      }
    },
    [executeCardImageRun]
  );

  const handleSteerSelectedCard = useCallback(
    async (steerPrompt: string) => {
      const cleanedPrompt = steerPrompt.trim();
      if (!cleanedPrompt || !selectedCardId) return;

      setSteerError(null);

      // Demo board: create an isolated simulated branch card (no live AI calls)
      if (activeBoard === 'demo') {
        const currentDemo = latestDemoRef.current;
        const parentCore = isCoreDemoCardId(selectedCardId)
          ? currentDemo.cards[selectedCardId]
          : null;
        const parentBranch = !parentCore
          ? (currentDemo.branches ?? []).find((b) => b.id === selectedCardId) ?? null
          : null;

        const parentTitle = parentCore
          ? parentCore.title
          : parentBranch
            ? parentBranch.title
            : '';
        const parentPos = parentCore
          ? parentCore.position
          : parentBranch
            ? parentBranch.position
            : null;
        if (!parentPos) return;

        const parentSummaryOrBody = parentCore
          ? parentCore.content
            ? [parentCore.content.summary, ...parentCore.content.bullets.map((b) => `- ${b}`)].join('\n')
            : parentCore.subtitle
          : parentBranch?.body ?? '';

        const siblingCount = (currentDemo.branches ?? []).filter(
          (b) => b.parentCardId === selectedCardId
        ).length;

        const branchId = `demo-branch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const simulated = buildSimulatedDemoBranchContent(
          parentTitle,
          parentSummaryOrBody,
          cleanedPrompt
        );
        const now = Date.now();
        const newBranchCard: CustomCard = {
          id: branchId,
          order: CARD_ORDER.length + (currentDemo.branches?.length ?? 0) + 1,
          title: simulated.title,
          body: simulated.body,
          position: {
            x: Math.round(parentPos.x + 440),
            y: Math.round(parentPos.y + siblingCount * 300),
          },
          parentCardId: selectedCardId,
          steerPrompt: cleanedPrompt,
          createdAt: now,
          updatedAt: now,
        };

        setDemoBoard((prev) => ({
          ...prev,
          branches: [...(prev.branches ?? []), newBranchCard],
          branchRevisions: {
            ...(prev.branchRevisions ?? {}),
            [branchId]: {
              cardId: branchId,
              brief: '',
              preview: null,
              status: 'idle',
              acceptedCount: 0,
              lastUpdatedAt: null,
            },
          },
        }));
        setSelectedCardId(branchId);
        window.setTimeout(() => {
          window.requestAnimationFrame(() => {
            fitView({
              nodes: [{ id: selectedCardId }, { id: branchId }],
              padding: 0.24,
              maxZoom: 1,
              duration: 350,
            });
          });
        }, 40);
        return;
      }

      // Custom project board: real Gemini text steering + image-to-image editing if parent has an image
      const project = latestProjectRef.current;
      if (!project) return;

      const parentCard = project.cards.find((c) => c.id === selectedCardId);
      if (!parentCard) return;

      const targetProjectId = project.id;
      const parentCardId = parentCard.id;
      const parentPins = project.pins.filter((p) => p.cardId === parentCardId);
      const nonEmptyPinNotes = parentPins
        .map((p) => p.text.trim())
        .filter((t) => t.length > 0);

      const parentRunKey = makeRunCompositeKey(targetProjectId, parentCardId);
      const parentLatestRun = (imageRunsByKey[parentRunKey] ?? [])[0];
      const parentLatestImage = parentLatestRun?.images?.[0] ?? null;
      const parentMarkup = parentLatestRun
        ? latestImageMarkupByKeyRef.current[
            makeImageMarkupKey(targetProjectId, parentCardId, parentLatestRun.id)
          ]
        : undefined;
      const activeParentMarkup = hasActiveImageMarkup(parentMarkup) ? parentMarkup : null;
      const parentMarkupSummary = activeParentMarkup
        ? buildMarkupSummaryForAI(activeParentMarkup.annotations, activeParentMarkup.instruction)
        : undefined;

      const siblingCount = project.cards.filter((c) => c.parentCardId === parentCardId).length;
      const branchId = `card-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const yStep = parentLatestImage ? 460 : 300;
      const now = Date.now();

      const pendingBranchCard: CustomCard = {
        id: branchId,
        order: project.cards.length + 1,
        title: `${parentCard.title} (Branched)`,
        body: '',
        position: {
          x: Math.round(parentCard.position.x + 440),
          y: Math.round(parentCard.position.y + siblingCount * yStep),
        },
        parentCardId,
        steerPrompt: cleanedPrompt,
        isBranching: true,
        branchError: null,
        createdAt: now,
        updatedAt: now,
      };

      setIsSteering(true);
      setCustomProject((prev) => {
        if (!prev || prev.id !== targetProjectId) return prev;
        return {
          ...prev,
          cards: [...prev.cards, pendingBranchCard],
          revisions: {
            ...prev.revisions,
            [branchId]: {
              cardId: branchId,
              brief: '',
              preview: null,
              status: 'idle',
              acceptedCount: 0,
              lastUpdatedAt: null,
            },
          },
        };
      });
      setSelectedCardId(branchId);

      window.setTimeout(() => {
        window.requestAnimationFrame(() => {
          fitView({
            nodes: [{ id: parentCardId }, { id: branchId }],
            padding: 0.24,
            maxZoom: 1,
            duration: 350,
          });
        });
      }, 40);

      let revisedTitle = pendingBranchCard.title;
      let revisedBody = parentCard.body;

      try {
        const steered = await steerGeminiCard({
          title: parentCard.title,
          body: parentCard.body,
          pins: nonEmptyPinNotes,
          steerPrompt: cleanedPrompt,
          imageMarkupSummary: parentMarkupSummary,
        });
        revisedTitle = steered.title;
        revisedBody = steered.body;

        setCustomProject((prev) => {
          if (!prev || prev.id !== targetProjectId) return prev;
          return {
            ...prev,
            cards: prev.cards.map((c) =>
              c.id === branchId
                ? {
                    ...c,
                    title: revisedTitle,
                    body: revisedBody,
                    isBranching: false,
                    branchError: null,
                    updatedAt: Date.now(),
                  }
                : c
            ),
          };
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to steer card direction.';
        setCustomProject((prev) => {
          if (!prev || prev.id !== targetProjectId) return prev;
          return {
            ...prev,
            cards: prev.cards.map((c) =>
              c.id === branchId
                ? {
                    ...c,
                    body: parentCard.body,
                    isBranching: false,
                    branchError: message,
                    updatedAt: Date.now(),
                  }
                : c
            ),
          };
        });
        setSteerError(message);
        setIsSteering(false);
        return;
      } finally {
        setIsSteering(false);
      }

      // If parent card had a concept image, automatically edit/branch its image using the steering prompt
      if (parentLatestImage) {
        const branchRunKey = makeRunCompositeKey(targetProjectId, branchId);
        pendingImageRunsRef.current.add(branchRunKey);
        setImageStatusByKey((prev) => ({
          ...prev,
          [branchRunKey]: {
            isRunning: true,
            error: null,
            storageWarning: null,
          },
        }));

        try {
          const blobRes = await window.fetch(parentLatestImage.objectUrl);
          const sourceBlob = await blobRes.blob();
          const sourceImage = await blobToSourceImage(sourceBlob);
          let annotationImage: SourceImageInput | undefined;
          if (activeParentMarkup && activeParentMarkup.annotations.length > 0) {
            annotationImage = await renderAnnotatedImageToSourceInput(
              parentLatestImage.objectUrl,
              activeParentMarkup.annotations
            );
          }
          const editPrompt = buildSteeredImageEditPrompt(
            cleanedPrompt,
            revisedTitle,
            revisedBody,
            parentPins,
            activeParentMarkup
          );

          const editedImages = await generateGeminiCardImage(
            editPrompt,
            sourceImage,
            annotationImage
          );
          const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const record: ImageRunRecord = {
            id: runId,
            projectId: targetProjectId,
            cardId: branchId,
            createdAt: Date.now(),
            promptSnapshot: editPrompt,
            cardTitleSnapshot: revisedTitle,
            images: editedImages,
          };

          let savedToDb = true;
          let storageWarning: string | null = null;
          try {
            await saveImageRun(record);
          } catch {
            savedToDb = false;
            storageWarning =
              'Local image storage failed. You can download this image now, but it was not saved.';
          }

          const currentProj = latestProjectRef.current;
          const cardStillExists =
            currentProj?.id === targetProjectId &&
            currentProj.cards.some((c) => c.id === branchId);

          if (cardStillExists) {
            const runView = recordToRunView(record, savedToDb, trackObjectUrl);
            setImageRunsByKey((prev) => ({
              ...prev,
              [branchRunKey]: [runView, ...(prev[branchRunKey] ?? [])],
            }));
            setImageStatusByKey((prev) => ({
              ...prev,
              [branchRunKey]: {
                isRunning: false,
                error: null,
                storageWarning,
              },
            }));
          }
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : 'Failed to generate revised concept image for branched card.';
          setImageStatusByKey((prev) => ({
            ...prev,
            [branchRunKey]: {
              isRunning: false,
              error: message,
              storageWarning: null,
            },
          }));
        } finally {
          pendingImageRunsRef.current.delete(branchRunKey);
        }
      }
    },
    [activeBoard, selectedCardId, imageRunsByKey, fitView, trackObjectUrl]
  );

  // Demo run controls (isolated from customProject)
  const handleRunDemo = useCallback(() => {
    clearDemoTimers();
    setOpenPinId(null);
    setPinningCardId(null);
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
    setPinningCardId(null);
    setSelectedCardId(null);
    setSteerError(null);
    setActiveRevisionCardId(null);
    setDemoBoard(createInitialBoardState());
    window.requestAnimationFrame(() => {
      fitView({ padding: 0.28, maxZoom: 1, duration: 250 });
    });
  }, [clearDemoTimers, fitView]);

  const handleTogglePinMode = useCallback((cardId: string) => {
    setOpenPinId(null);
    setNewlyCreatedPinId(null);
    setPinningCardId((curr) => (curr === cardId ? null : cardId));
    setSelectedCardId(cardId);
  }, []);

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
      setPinningCardId(null);
      setNewlyCreatedPinId(id);
      setOpenPinId(id);
    },
    []
  );

  // Pin handlers for Custom Project cards & Demo branched cards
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
      if (activeBoard === 'demo') {
        setDemoBoard((prev) => ({
          ...prev,
          branchPins: [...(prev.branchPins ?? []), newPin],
        }));
      } else {
        setCustomProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            pins: [...prev.pins, newPin],
          };
        });
      }
      setPinningCardId(null);
      setNewlyCreatedPinId(id);
      setOpenPinId(id);
    },
    [activeBoard]
  );

  const handleTogglePin = useCallback((pinId: string) => {
    setPinningCardId(null);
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
          branchPins: (prev.branchPins ?? []).map((pin) =>
            pin.id === pinId ? { ...pin, text } : pin
          ),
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
          branchPins: (prev.branchPins ?? []).filter((pin) => pin.id !== pinId),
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
      setPinningCardId(null);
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
      } else if (!isCoreDemoCardId(cardId)) {
        setDemoBoard((prev) => {
          const card = (prev.branches ?? []).find((c) => c.id === cardId);
          if (!card) return prev;
          const existingRev = (prev.branchRevisions ?? {})[cardId] ?? {
            cardId,
            brief: '',
            preview: null,
            status: 'idle' as const,
            acceptedCount: 0,
            lastUpdatedAt: null,
          };
          const isolatedPins = (prev.branchPins ?? []).filter((p) => p.cardId === cardId);
          const nextBrief =
            existingRev.status === 'previewing' && existingRev.brief.trim().length > 0
              ? existingRev.brief
              : buildCustomCardRevisionBrief(card, isolatedPins);
          return {
            ...prev,
            branchRevisions: {
              ...(prev.branchRevisions ?? {}),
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
      } else if (!isCoreDemoCardId(cardId)) {
        setDemoBoard((prev) => {
          const existing = (prev.branchRevisions ?? {})[cardId] ?? {
            cardId,
            brief: '',
            preview: null,
            status: 'briefing' as const,
            acceptedCount: 0,
            lastUpdatedAt: null,
          };
          return {
            ...prev,
            branchRevisions: {
              ...(prev.branchRevisions ?? {}),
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
      } else if (!isCoreDemoCardId(cardId)) {
        setDemoBoard((prev) => {
          const card = (prev.branches ?? []).find((c) => c.id === cardId);
          if (!card) return prev;
          const isolatedPins = (prev.branchPins ?? []).filter((p) => p.cardId === cardId);
          const rebuilt = buildCustomCardRevisionBrief(card, isolatedPins);
          const existing = (prev.branchRevisions ?? {})[cardId] ?? {
            cardId,
            brief: '',
            preview: null,
            status: 'briefing' as const,
            acceptedCount: 0,
            lastUpdatedAt: null,
          };
          return {
            ...prev,
            branchRevisions: {
              ...(prev.branchRevisions ?? {}),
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
      } else if (!isCoreDemoCardId(cardId)) {
        setDemoBoard((prev) => {
          const card = (prev.branches ?? []).find((c) => c.id === cardId);
          if (!card) return prev;
          const isolatedPins = (prev.branchPins ?? []).filter((p) => p.cardId === cardId);
          const rev = (prev.branchRevisions ?? {})[cardId] ?? {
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
            branchRevisions: {
              ...(prev.branchRevisions ?? {}),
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
      } else if (!isCoreDemoCardId(cardId)) {
        setDemoBoard((prev) => {
          const rev = (prev.branchRevisions ?? {})[cardId];
          if (!rev?.preview) return prev;
          return {
            ...prev,
            branches: (prev.branches ?? []).map((c) =>
              c.id === cardId
                ? {
                    ...c,
                    title: rev.preview!.title,
                    body: rev.preview!.body,
                    updatedAt: Date.now(),
                  }
                : c
            ),
            branchRevisions: {
              ...(prev.branchRevisions ?? {}),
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
      } else if (!isCoreDemoCardId(cardId)) {
        setDemoBoard((prev) => {
          const rev = (prev.branchRevisions ?? {})[cardId];
          if (!rev) return prev;
          return {
            ...prev,
            branchRevisions: {
              ...(prev.branchRevisions ?? {}),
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

  const isHistoryLoadingForActiveProject = Boolean(
    customProject &&
      (imageHistoryState.projectId !== customProject.id ||
        imageHistoryState.status === 'loading' ||
        imageHistoryState.status === 'idle')
  );
  const historyErrorForActiveProject =
    customProject &&
    imageHistoryState.projectId === customProject.id &&
    imageHistoryState.status === 'error'
      ? imageHistoryState.error
      : null;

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
        const markupByRunId: Record<string, ImageMarkupState> = {};
        for (const run of imageRuns) {
          const m = imageMarkupByKey[makeImageMarkupKey(customProject.id, card.id, run.id)];
          if (m) {
            markupByRunId[run.id] = m;
          }
        }

        const isHighlighted =
          card.id === selectedCardId || Boolean(card.isBranching || imageStatus.isRunning);

        return {
          id: card.id,
          type: 'customCard',
          position: card.position,
          measured: nodeMeasuredByIdRef.current[card.id],
          selected: card.id === selectedCardId,
          zIndex: isHighlighted ? 1000 : undefined,
          draggable: true,
          data: {
            card,
            pins: cardPins,
            openPinId,
            newlyCreatedPinId,
            revisionState: revState,
            imageRuns,
            imageStatus,
            markupByRunId,
            allowRunImage: true,
            isHistoryLoading: isHistoryLoadingForActiveProject,
            historyError: historyErrorForActiveProject,
            isPinning: pinningCardId === card.id,
            onSelectCard: setSelectedCardId,
            onTogglePinMode: handleTogglePinMode,
            onAddPin: handleAddCustomPin,
            onTogglePin: handleTogglePin,
            onUpdatePinText: handleUpdatePinText,
            onDeletePin: handleDeletePin,
            onClosePin: handleClosePin,
            onSaveCard: handleSaveCustomCard,
            onOpenRevision: handleOpenRevision,
            onRunImage: handleRunCardImage,
            onOpenImagePreview: setActiveLightboxImage,
          },
        };
      });
    }

    const coreNodes: AnyFlowNode[] = CARD_ORDER.filter(
      (id) => demoBoard.cards[id].revealed
    ).map((id) => {
      const card = demoBoard.cards[id];
      const cardPins = demoBoard.pins.filter((pin) => pin.cardId === id);
      const isHighlighted = id === selectedCardId || card.status === 'Working';
      return {
        id,
        type: 'workflowCard',
        position: card.position,
        measured: nodeMeasuredByIdRef.current[id],
        selected: id === selectedCardId,
        zIndex: isHighlighted ? 1000 : undefined,
        draggable: true,
        data: {
          card,
          pins: cardPins,
          openPinId,
          newlyCreatedPinId,
          revisionState: demoBoard.revisions[id],
          isPinning: pinningCardId === id,
          onSelectCard: setSelectedCardId,
          onTogglePinMode: handleTogglePinMode,
          onAddPin: handleAddDemoPin,
          onTogglePin: handleTogglePin,
          onUpdatePinText: handleUpdatePinText,
          onDeletePin: handleDeletePin,
          onClosePin: handleClosePin,
          onOpenRevision: handleOpenRevision,
        },
      };
    });

    const branchNodes: AnyFlowNode[] = (demoBoard.branches ?? []).map((card) => {
      const cardPins = (demoBoard.branchPins ?? []).filter((p) => p.cardId === card.id);
      const revState = (demoBoard.branchRevisions ?? {})[card.id] ?? {
        cardId: card.id,
        brief: '',
        preview: null,
        status: 'idle' as const,
        acceptedCount: 0,
        lastUpdatedAt: null,
      };
      return {
        id: card.id,
        type: 'customCard',
        position: card.position,
        measured: nodeMeasuredByIdRef.current[card.id],
        selected: card.id === selectedCardId,
        zIndex: card.id === selectedCardId ? 1000 : undefined,
        draggable: true,
        data: {
          card,
          pins: cardPins,
          openPinId,
          newlyCreatedPinId,
          revisionState: revState,
          imageRuns: [],
          imageStatus: DEFAULT_IMAGE_STATUS,
          allowRunImage: false,
          isPinning: pinningCardId === card.id,
          onSelectCard: setSelectedCardId,
          onTogglePinMode: handleTogglePinMode,
          onAddPin: handleAddCustomPin,
          onTogglePin: handleTogglePin,
          onUpdatePinText: handleUpdatePinText,
          onDeletePin: handleDeletePin,
          onClosePin: handleClosePin,
          onSaveCard: handleSaveCustomCard,
          onOpenRevision: handleOpenRevision,
          onRunImage: handleRunCardImage,
          onOpenImagePreview: setActiveLightboxImage,
        },
      };
    });

    return [...coreNodes, ...branchNodes];
  }, [
    activeBoard,
    customProject,
    demoBoard.cards,
    demoBoard.pins,
    demoBoard.revisions,
    demoBoard.branches,
    demoBoard.branchPins,
    demoBoard.branchRevisions,
    imageRunsByKey,
    imageStatusByKey,
    imageMarkupByKey,
    isHistoryLoadingForActiveProject,
    historyErrorForActiveProject,
    selectedCardId,
    openPinId,
    newlyCreatedPinId,
    pinningCardId,
    handleTogglePinMode,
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
    if (activeBoard === 'project') {
      if (!customProject) return [];
      const cardIds = new Set(customProject.cards.map((c) => c.id));
      return customProject.cards
        .filter((card) => Boolean(card.parentCardId && cardIds.has(card.parentCardId)))
        .map((card) => {
          const runKey = makeRunCompositeKey(customProject.id, card.id);
          const isActive = Boolean(card.isBranching || imageStatusByKey[runKey]?.isRunning);
          return {
            id: `edge-${card.parentCardId}-${card.id}`,
            type: 'labeledBranch',
            source: card.parentCardId!,
            target: card.id,
            animated: isActive,
            data: {
              labelText: card.steerPrompt ? truncateEdgeLabel(card.steerPrompt) : undefined,
            },
            style: { stroke: isActive ? '#38BDF8' : '#475569', strokeWidth: 1.75 },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: isActive ? '#38BDF8' : '#64748B',
              width: 16,
              height: 16,
            },
          };
        });
    }

    const result: Edge[] = [];
    if (demoBoard.cards['draft-workflow'].revealed) {
      const working = demoBoard.cards['draft-workflow'].status === 'Working';
      result.push({
        id: 'edge-gather-draft',
        type: 'labeledBranch',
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
        type: 'labeledBranch',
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
    const demoBranchList = demoBoard.branches ?? [];
    for (const branch of demoBranchList) {
      if (!branch.parentCardId) continue;
      result.push({
        id: `edge-${branch.parentCardId}-${branch.id}`,
        type: 'labeledBranch',
        source: branch.parentCardId,
        target: branch.id,
        animated: false,
        data: {
          labelText: branch.steerPrompt ? truncateEdgeLabel(branch.steerPrompt) : undefined,
        },
        style: { stroke: '#475569', strokeWidth: 1.75 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: '#64748B',
          width: 16,
          height: 16,
        },
      });
    }
    return result;
  }, [activeBoard, customProject, imageStatusByKey, demoBoard.cards, demoBoard.branches]);

  const onNodesChange: OnNodesChange<AnyFlowNode> = useCallback(
    (changes) => {
      let hasPositionChange = false;
      for (const change of changes) {
        if (change.type === 'dimensions' && change.dimensions) {
          nodeMeasuredByIdRef.current[change.id] = {
            width: change.dimensions.width,
            height: change.dimensions.height,
          };
        } else if (change.type === 'position') {
          hasPositionChange = true;
        }
      }

      if (!hasPositionChange) {
        return;
      }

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
        const coreNodes: AnyFlowNode[] = CARD_ORDER.filter(
          (id) => prev.cards[id].revealed
        ).map((id) => ({
          id,
          type: 'workflowCard',
          position: prev.cards[id].position,
          data: {} as WorkflowFlowNode['data'],
        }));
        const branchNodes: AnyFlowNode[] = (prev.branches ?? []).map((card) => ({
          id: card.id,
          type: 'customCard',
          position: card.position,
          data: {} as CustomFlowNode['data'],
        }));

        const updatedNodes = changes.applyTo([...coreNodes, ...branchNodes]);
        const posMap = new Map(updatedNodes.map((n) => [n.id, n.position]));
        let changed = false;
        const nextCards = { ...prev.cards };

        for (const id of CARD_ORDER) {
          if (!prev.cards[id].revealed) continue;
          const nextPos = posMap.get(id);
          const oldPos = prev.cards[id].position;
          if (nextPos && (oldPos.x !== nextPos.x || oldPos.y !== nextPos.y)) {
            nextCards[id] = {
              ...nextCards[id],
              position: { x: nextPos.x, y: nextPos.y },
            };
            changed = true;
          }
        }

        const nextBranches = (prev.branches ?? []).map((branch) => {
          const nextPos = posMap.get(branch.id);
          if (nextPos && (branch.position.x !== nextPos.x || branch.position.y !== nextPos.y)) {
            changed = true;
            return { ...branch, position: { x: nextPos.x, y: nextPos.y } };
          }
          return branch;
        });

        return changed ? { ...prev, cards: nextCards, branches: nextBranches } : prev;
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
      : demoBoard.pins.length + (demoBoard.branchPins?.length ?? 0);

  const selectedSteerTarget: SelectedSteerTarget | null = useMemo(() => {
    if (!selectedCardId) return null;

    if (activeBoard === 'project' && customProject) {
      const card = customProject.cards.find((c) => c.id === selectedCardId);
      if (!card) return null;
      const runKey = makeRunCompositeKey(customProject.id, card.id);
      const hasImage = (imageRunsByKey[runKey]?.length ?? 0) > 0;
      return {
        id: card.id,
        title: card.title,
        hasImage,
        isDemo: false,
      };
    }

    if (isCoreDemoCardId(selectedCardId)) {
      const card = demoBoard.cards[selectedCardId];
      if (!card?.revealed) return null;
      return {
        id: card.id,
        title: card.title,
        hasImage: false,
        isDemo: true,
      };
    }

    const branchCard = (demoBoard.branches ?? []).find((b) => b.id === selectedCardId);
    if (!branchCard) return null;
    return {
      id: branchCard.id,
      title: branchCard.title,
      hasImage: false,
      isDemo: true,
    };
  }, [selectedCardId, activeBoard, customProject, imageRunsByKey, demoBoard.cards, demoBoard.branches]);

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

    if (!isCoreDemoCardId(activeRevisionCardId)) {
      const branchCard = (demoBoard.branches ?? []).find((c) => c.id === activeRevisionCardId);
      if (!branchCard) return null;
      const rev = (demoBoard.branchRevisions ?? {})[branchCard.id] ?? {
        cardId: branchCard.id,
        brief: '',
        preview: null,
        status: 'idle' as const,
        acceptedCount: 0,
        lastUpdatedAt: null,
      };
      return {
        isCustom: true,
        cardId: branchCard.id,
        cardOrder: branchCard.order,
        cardTitle: branchCard.title,
        originalDemoContent: null,
        previewDemoContent: null,
        originalCustomContent: { title: branchCard.title, body: branchCard.body },
        previewCustomContent: rev.preview,
        pinCount: (demoBoard.branchPins ?? []).filter((p) => p.cardId === branchCard.id).length,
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

  const handlePaneClick = useCallback(() => {
    handleClosePin();
    setPinningCardId(null);
    setSelectedCardId(null);
  }, [handleClosePin]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0E14] text-slate-100 overflow-hidden">
      <main ref={canvasContainerRef} className="relative flex-1 min-h-0 w-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeClick={(_event, node) => {
            setSelectedCardId(node.id);
            if (pinningCardId && pinningCardId !== node.id) {
              setPinningCardId(null);
            }
          }}
          onNodeDragStart={(_event, node) => setSelectedCardId(node.id)}
          onPaneClick={handlePaneClick}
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

        <TopBar
          activeBoard={activeBoard}
          projectName={customProject?.name ?? null}
          demoState={demoBoard.demoState}
          onSwitchBoard={handleSwitchBoard}
          onOpenNewProject={() => setShowNewProjectModal(true)}
          onOpenAddCard={() => setShowAddCardModal(true)}
          onRunDemo={handleRunDemo}
          onResetDemo={handleResetDemo}
        />

        {/* Quiet canvas helper label on idle Demo board */}
        {activeBoard === 'demo' && demoBoard.demoState === 'idle' && (
          <div className="pointer-events-none absolute top-16 left-4 rounded-lg border border-slate-800/90 bg-[#131822]/95 px-3.5 py-2.5 text-xs text-slate-300 shadow-lg max-w-xs">
            <span className="font-semibold text-slate-100">Demo workspace</span>
            <span className="text-slate-500 mx-1.5">·</span>
            <span>
              Click <strong className="text-sky-400 font-semibold">Run demo</strong> to simulate
              the 3-step plan, drag cards anywhere, or click Pin on a card to leave a note.
            </span>
          </div>
        )}

        {/* Quiet project description context on populated Project board */}
        {activeBoard === 'project' &&
          customProject &&
          customProject.cards.length > 0 &&
          customProject.description && (
            <div className="pointer-events-none absolute top-16 left-4 rounded-lg border border-slate-800/90 bg-[#131822]/95 px-3.5 py-2 text-xs text-slate-400 shadow-lg max-w-sm leading-relaxed">
              {customProject.description}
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
                generate 2D concept images, or steer directions from the prompt bar below.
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

      <BottomPromptBar
        activeBoard={activeBoard}
        hasCardsOnBoard={nodes.length > 0}
        selectedTarget={selectedSteerTarget}
        isSubmitting={isSteering}
        errorMessage={steerError}
        onClearError={() => setSteerError(null)}
        onClearSelection={() => setSelectedCardId(null)}
        onSubmitSteer={handleSteerSelectedCard}
      />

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

      {activeLightboxImage && (
        <ImageLightboxModal
          preview={activeLightboxImage}
          markup={
            activeBoard === 'project' &&
            customProject &&
            activeLightboxImage.cardId &&
            activeLightboxImage.runId
              ? imageMarkupByKey[
                  makeImageMarkupKey(
                    customProject.id,
                    activeLightboxImage.cardId,
                    activeLightboxImage.runId
                  )
                ]
              : undefined
          }
          isApplying={Boolean(
            activeBoard === 'project' &&
              customProject &&
              activeLightboxImage.cardId &&
              imageStatusByKey[makeRunCompositeKey(customProject.id, activeLightboxImage.cardId)]
                ?.isRunning
          )}
          applyError={
            activeBoard === 'project' &&
            customProject &&
            activeLightboxImage.cardId
              ? imageStatusByKey[makeRunCompositeKey(customProject.id, activeLightboxImage.cardId)]
                  ?.error ?? null
              : null
          }
          onChangeMarkup={handleChangeImageMarkup}
          onApplyMarkupEdit={handleApplyLightboxMarkupEdit}
          onClose={() => setActiveLightboxImage(null)}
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
