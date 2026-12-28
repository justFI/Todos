export type ItemLane = 'now' | 'todo' | 'watch' | 'done';
export type ItemKind = 'action' | 'info' | 'waiting';
export type ItemSpace = 'work' | 'life' | 'general';
export type ItemPriority = 'urgent' | 'normal' | 'low';
export type PreviousLane = '' | 'now' | 'todo' | 'watch';

export interface ItemPayload {
  ownerId: string;
  title: string;
  note: string;
  lane: ItemLane;
  kind: ItemKind;
  space: ItemSpace;
  priority: ItemPriority;
  person: string;
  source: string;
  interrupted: boolean;
  resumeNote: string;
  interruptedAt: string;
  remindAt: string;
  steps: string;
  previousLane: PreviousLane;
  createdAt: string;
  updatedAt: string;
  completedAt: string;
}

export interface CaptureItem extends ItemPayload {
  id: string;
}

export interface CaptureDraft {
  title: string;
  note?: string;
  lane?: ItemLane;
  kind?: ItemKind;
  space?: ItemSpace;
  priority?: ItemPriority;
  person?: string;
  source?: string;
  remindAt?: string;
  steps?: string;
}

export interface StepEntry {
  id: string;
  text: string;
  done: boolean;
}

export type ActiveView = 'overview' | 'todo' | 'watch' | 'done';
export type SpaceFilter = 'all' | 'work' | 'life';
