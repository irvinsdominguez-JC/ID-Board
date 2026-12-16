export type CardId = 'gather-inputs' | 'draft-workflow' | 'review-draft';

export type CardStatus = 'Queued' | 'Working' | 'Done';

export type DemoRunState = 'idle' | 'running' | 'completed';

export interface WorkflowStepBox {
  id: string;
  index: number;
  label: string;
  detail: string;
}

export interface CardContent {
  summary: string;
  bullets: string[];
  workflowSteps?: WorkflowStepBox[];
}

export interface StoryboardCard {
  id: CardId;
  order: number;
  title: string;
  subtitle: string;
  status: CardStatus;
  revealed: boolean;
  position: { x: number; y: number };
  content: CardContent | null;
}

export interface PinNote {
  id: string;
  cardId: CardId;
  xPercent: number;
  yPercent: number;
  text: string;
  stepId?: string;
  stepLabel?: string;
  createdAt: number;
}

export type RevisionStatus = 'idle' | 'briefing' | 'previewing' | 'accepted' | 'rejected';

export interface CardRevisionState {
  cardId: CardId;
  brief: string;
  preview: CardContent | null;
  status: RevisionStatus;
  acceptedCount: number;
  lastUpdatedAt: number | null;
}

export interface BoardViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface BoardState {
  version: number;
  demoState: DemoRunState;
  cards: Record<CardId, StoryboardCard>;
  pins: PinNote[];
  revisions: Record<CardId, CardRevisionState>;
  viewport: BoardViewport | null;
}
