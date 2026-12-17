import { createInitialBoardState } from '../data/demoWorkflow';
import {
  BoardMode,
  BoardState,
  CardId,
  CustomProjectState,
} from '../types/storyboard';

const STORAGE_KEY = 'storyboard-workspace-v1';
const PROJECT_STORAGE_KEY = 'storyboard-custom-project-v1';
const ACTIVE_BOARD_KEY = 'storyboard-active-board-v1';

const VALID_CARD_IDS: CardId[] = ['gather-inputs', 'draft-workflow', 'review-draft'];

export function loadBoardState(): BoardState {
  const fallback = createInitialBoardState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<BoardState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.cards) {
      return fallback;
    }

    const mergedCards = { ...fallback.cards };
    for (const id of VALID_CARD_IDS) {
      const savedCard = parsed.cards[id];
      if (savedCard) {
        const normalizedStatus =
          savedCard.status === 'Working'
            ? savedCard.content
              ? 'Done'
              : 'Queued'
            : savedCard.status;

        mergedCards[id] = {
          ...fallback.cards[id],
          ...savedCard,
          id,
          status: normalizedStatus,
          position:
            savedCard.position &&
            typeof savedCard.position.x === 'number' &&
            typeof savedCard.position.y === 'number'
              ? savedCard.position
              : fallback.cards[id].position,
        };
      }
    }

    const mergedRevisions = { ...fallback.revisions };
    if (parsed.revisions) {
      for (const id of VALID_CARD_IDS) {
        if (parsed.revisions[id]) {
          mergedRevisions[id] = {
            ...fallback.revisions[id],
            ...parsed.revisions[id],
            cardId: id,
          };
        }
      }
    }

    const validPins = Array.isArray(parsed.pins)
      ? parsed.pins.filter(
          (pin) =>
            pin &&
            VALID_CARD_IDS.includes(pin.cardId) &&
            typeof pin.xPercent === 'number' &&
            typeof pin.yPercent === 'number'
        )
      : [];

    const allDone = VALID_CARD_IDS.every((id) => mergedCards[id].status === 'Done');
    const normalizedDemoState =
      parsed.demoState === 'running' ? (allDone ? 'completed' : 'idle') : parsed.demoState ?? 'idle';

    const branches = Array.isArray(parsed.branches)
      ? parsed.branches
          .filter(
            (c) =>
              c &&
              typeof c.id === 'string' &&
              typeof c.title === 'string' &&
              c.position &&
              typeof c.position.x === 'number' &&
              typeof c.position.y === 'number'
          )
          .map((c) => ({ ...c, isBranching: false }))
      : [];

    const validBranchIds = new Set(branches.map((c) => c.id));
    const branchPins = Array.isArray(parsed.branchPins)
      ? parsed.branchPins.filter(
          (pin) =>
            pin &&
            typeof pin.id === 'string' &&
            validBranchIds.has(pin.cardId) &&
            typeof pin.xPercent === 'number' &&
            typeof pin.yPercent === 'number'
        )
      : [];

    const branchRevisions: Record<string, NonNullable<BoardState['branchRevisions']>[string]> = {};
    if (parsed.branchRevisions && typeof parsed.branchRevisions === 'object') {
      for (const bCard of branches) {
        const rev = parsed.branchRevisions[bCard.id];
        if (rev) {
          branchRevisions[bCard.id] = {
            cardId: bCard.id,
            brief: typeof rev.brief === 'string' ? rev.brief : '',
            preview:
              rev.preview && typeof rev.preview.body === 'string'
                ? {
                    title: typeof rev.preview.title === 'string' ? rev.preview.title : bCard.title,
                    body: rev.preview.body,
                  }
                : null,
            status: rev.status ?? 'idle',
            acceptedCount: typeof rev.acceptedCount === 'number' ? rev.acceptedCount : 0,
            lastUpdatedAt: typeof rev.lastUpdatedAt === 'number' ? rev.lastUpdatedAt : null,
          };
        }
      }
    }

    return {
      version: 1,
      demoState: normalizedDemoState,
      cards: mergedCards,
      pins: validPins,
      revisions: mergedRevisions,
      branches,
      branchPins,
      branchRevisions,
      viewport:
        parsed.viewport &&
        typeof parsed.viewport.x === 'number' &&
        typeof parsed.viewport.y === 'number' &&
        typeof parsed.viewport.zoom === 'number'
          ? parsed.viewport
          : null,
    };
  } catch {
    return fallback;
  }
}

export function saveBoardState(state: BoardState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage restriction errors silently
  }
}

export function clearBoardState(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors silently
  }
}

export function loadCustomProjectState(): CustomProjectState | null {
  try {
    const raw = window.localStorage.getItem(PROJECT_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<CustomProjectState>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.name !== 'string') {
      return null;
    }

    const cards = Array.isArray(parsed.cards)
      ? parsed.cards
          .filter(
            (c) =>
              c &&
              typeof c.id === 'string' &&
              typeof c.title === 'string' &&
              c.position &&
              typeof c.position.x === 'number' &&
              typeof c.position.y === 'number'
          )
          .map((c) => ({
            ...c,
            isBranching: false,
          }))
      : [];

    const validCardIds = new Set(cards.map((c) => c.id));
    const pins = Array.isArray(parsed.pins)
      ? parsed.pins.filter(
          (pin) =>
            pin &&
            typeof pin.id === 'string' &&
            validCardIds.has(pin.cardId) &&
            typeof pin.xPercent === 'number' &&
            typeof pin.yPercent === 'number'
        )
      : [];

    const revisions: CustomProjectState['revisions'] = {};
    if (parsed.revisions && typeof parsed.revisions === 'object') {
      for (const card of cards) {
        const rev = parsed.revisions[card.id];
        if (rev) {
          revisions[card.id] = {
            cardId: card.id,
            brief: typeof rev.brief === 'string' ? rev.brief : '',
            preview:
              rev.preview && typeof rev.preview.body === 'string'
                ? {
                    title: typeof rev.preview.title === 'string' ? rev.preview.title : card.title,
                    body: rev.preview.body,
                  }
                : null,
            status: rev.status ?? 'idle',
            acceptedCount: typeof rev.acceptedCount === 'number' ? rev.acceptedCount : 0,
            lastUpdatedAt: typeof rev.lastUpdatedAt === 'number' ? rev.lastUpdatedAt : null,
          };
        }
      }
    }

    return {
      version: 1,
      id: typeof parsed.id === 'string' ? parsed.id : `project-${Date.now()}`,
      name: parsed.name,
      description: typeof parsed.description === 'string' ? parsed.description : '',
      cards,
      pins,
      revisions,
      viewport:
        parsed.viewport &&
        typeof parsed.viewport.x === 'number' &&
        typeof parsed.viewport.y === 'number' &&
        typeof parsed.viewport.zoom === 'number'
          ? parsed.viewport
          : null,
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveCustomProjectState(project: CustomProjectState | null): void {
  try {
    if (!project) {
      window.localStorage.removeItem(PROJECT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(project));
  } catch {
    // Ignore storage restriction errors silently
  }
}

export function loadActiveBoardMode(hasCustomProject: boolean): BoardMode {
  try {
    const raw = window.localStorage.getItem(ACTIVE_BOARD_KEY);
    if (raw === 'project' && hasCustomProject) {
      return 'project';
    }
    return 'demo';
  } catch {
    return 'demo';
  }
}

export function saveActiveBoardMode(mode: BoardMode): void {
  try {
    window.localStorage.setItem(ACTIVE_BOARD_KEY, mode);
  } catch {
    // Ignore storage restriction errors silently
  }
}
