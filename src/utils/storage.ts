import { createInitialBoardState } from '../data/demoWorkflow';
import { BoardState, CardId } from '../types/storyboard';

const STORAGE_KEY = 'storyboard-workspace-v1';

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
        // If browser was reloaded mid-demo while a card was Working, settle it cleanly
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

    return {
      version: 1,
      demoState: normalizedDemoState,
      cards: mergedCards,
      pins: validPins,
      revisions: mergedRevisions,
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
    // Ignore quota or storage restriction errors silently
  }
}

export function clearBoardState(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors silently
  }
}
