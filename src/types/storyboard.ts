export type CardId = 'gather-inputs' | 'draft-workflow' | 'review-draft';

export type CardStatus = 'Queued' | 'Working' | 'Done';

export type DemoRunState = 'idle' | 'running' | 'completed';

export type BoardMode = 'demo' | 'project';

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
  branches?: CustomCard[];
  branchPins?: CustomPinNote[];
  branchRevisions?: Record<string, CustomCardRevisionState>;
  viewport: BoardViewport | null;
}

export interface CustomCard {
  id: string;
  order: number;
  title: string;
  body: string;
  position: { x: number; y: number };
  parentCardId?: string;
  steerPrompt?: string;
  isBranching?: boolean;
  branchError?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface CustomPinNote {
  id: string;
  cardId: string;
  xPercent: number;
  yPercent: number;
  text: string;
  createdAt: number;
}

export interface CustomCardContent {
  title: string;
  body: string;
}

export interface CustomCardRevisionState {
  cardId: string;
  brief: string;
  preview: CustomCardContent | null;
  status: RevisionStatus;
  acceptedCount: number;
  lastUpdatedAt: number | null;
}

export interface CustomProjectState {
  version: number;
  id: string;
  name: string;
  description: string;
  cards: CustomCard[];
  pins: CustomPinNote[];
  revisions: Record<string, CustomCardRevisionState>;
  viewport: BoardViewport | null;
  createdAt: number;
}

export interface StoredImageBlob {
  mimeType: string;
  blob: Blob;
}

export interface ImageRunRecord {
  id: string;
  projectId: string;
  cardId: string;
  createdAt: number;
  promptSnapshot: string;
  cardTitleSnapshot: string;
  images: StoredImageBlob[];
}

export interface DisplayImageItem {
  mimeType: string;
  objectUrl: string;
  extension: string;
}

export interface CardImageRunView {
  id: string;
  projectId: string;
  cardId: string;
  createdAt: number;
  cardTitleSnapshot: string;
  images: DisplayImageItem[];
  savedToDb: boolean;
}

export interface CardImageStatus {
  isRunning: boolean;
  error: string | null;
  storageWarning: string | null;
}
