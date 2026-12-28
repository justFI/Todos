import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CaptureDraft,
  CaptureItem,
  ItemLane,
  ItemPayload,
  PreviousLane,
} from '../types';

const ITEMS_COLLECTION = 'items';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function clipPreserveNewlines(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

export function subscribeUserItems(
  userId: string,
  onItems: (items: CaptureItem[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const q = query(collection(db, ITEMS_COLLECTION), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CaptureItem[] = snapshot.docs.map((snap) => {
        const data = snap.data() as Partial<ItemPayload>;
        return {
          id: snap.id,
          ownerId: data.ownerId ?? userId,
          title: data.title ?? '',
          note: data.note ?? '',
          lane: data.lane ?? 'todo',
          kind: data.kind ?? 'action',
          space: data.space ?? 'general',
          priority: data.priority ?? 'normal',
          person: data.person ?? '',
          source: data.source ?? '',
          interrupted: Boolean(data.interrupted),
          resumeNote: data.resumeNote ?? '',
          interruptedAt: data.interruptedAt ?? '',
          remindAt: data.remindAt ?? '',
          steps: data.steps ?? '',
          previousLane: data.previousLane ?? '',
          createdAt: data.createdAt ?? new Date().toISOString(),
          updatedAt: data.updatedAt ?? new Date().toISOString(),
          completedAt: data.completedAt ?? '',
        };
      });
      onItems(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, ITEMS_COLLECTION);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error
            ? wrapped.message
            : '无法同步云端记录，请稍后重试。'
        );
      }
    }
  );
}

export async function createItem(
  userId: string,
  draft: CaptureDraft
): Promise<string> {
  const title = clip(draft.title, 200);
  if (!title) {
    throw new Error('请输入事项内容');
  }
  const now = new Date().toISOString();
  const lane: ItemLane = draft.lane ?? 'todo';
  const payload: ItemPayload = {
    ownerId: userId,
    title,
    note: clipPreserveNewlines(draft.note, 2000),
    lane,
    kind: draft.kind ?? (lane === 'watch' ? 'info' : 'action'),
    space: draft.space ?? 'general',
    priority: draft.priority ?? 'normal',
    person: clip(draft.person, 60),
    source: clip(draft.source, 40),
    interrupted: false,
    resumeNote: '',
    interruptedAt: '',
    remindAt: clip(draft.remindAt, 40),
    steps: clipPreserveNewlines(draft.steps, 1500),
    previousLane: '',
    createdAt: now,
    updatedAt: now,
    completedAt: lane === 'done' ? now : '',
  };

  try {
    const ref = await addDoc(collection(db, ITEMS_COLLECTION), payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, ITEMS_COLLECTION);
  }
}

export async function createItemsBatch(
  userId: string,
  drafts: CaptureDraft[]
): Promise<number> {
  const validDrafts = drafts
    .map((d) => ({ ...d, title: clip(d.title, 200) }))
    .filter((d) => d.title.length > 0)
    .slice(0, 12);
  if (validDrafts.length === 0) return 0;

  const now = new Date().toISOString();
  const batch = writeBatch(db);
  for (const draft of validDrafts) {
    const lane: ItemLane = draft.lane ?? 'todo';
    const payload: ItemPayload = {
      ownerId: userId,
      title: draft.title,
      note: clipPreserveNewlines(draft.note, 2000),
      lane,
      kind: draft.kind ?? (lane === 'watch' ? 'info' : 'action'),
      space: draft.space ?? 'general',
      priority: draft.priority ?? 'normal',
      person: clip(draft.person, 60),
      source: clip(draft.source, 40),
      interrupted: false,
      resumeNote: '',
      interruptedAt: '',
      remindAt: clip(draft.remindAt, 40),
      steps: clipPreserveNewlines(draft.steps, 1500),
      previousLane: '',
      createdAt: now,
      updatedAt: now,
      completedAt: lane === 'done' ? now : '',
    };
    const ref = doc(collection(db, ITEMS_COLLECTION));
    batch.set(ref, payload);
  }

  try {
    await batch.commit();
    return validDrafts.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ITEMS_COLLECTION);
  }
}

export async function updateItem(
  itemId: string,
  patch: Partial<Omit<ItemPayload, 'ownerId' | 'createdAt'>>
): Promise<void> {
  const now = new Date().toISOString();
  const sanitized: Record<string, string | boolean> = {
    updatedAt: now,
  };

  if (patch.title !== undefined) {
    const t = clip(patch.title, 200);
    if (!t) throw new Error('标题不能为空');
    sanitized.title = t;
  }
  if (patch.note !== undefined) sanitized.note = clipPreserveNewlines(patch.note, 2000);
  if (patch.lane !== undefined) {
    sanitized.lane = patch.lane;
    if (patch.lane === 'done') {
      if (patch.completedAt === undefined) sanitized.completedAt = now;
      if (patch.interrupted === undefined) sanitized.interrupted = false;
      if (patch.interruptedAt === undefined) sanitized.interruptedAt = '';
    } else if (patch.completedAt === undefined) {
      sanitized.completedAt = '';
    }
  }
  if (patch.kind !== undefined) sanitized.kind = patch.kind;
  if (patch.space !== undefined) sanitized.space = patch.space;
  if (patch.priority !== undefined) sanitized.priority = patch.priority;
  if (patch.person !== undefined) sanitized.person = clip(patch.person, 60);
  if (patch.source !== undefined) sanitized.source = clip(patch.source, 40);
  if (patch.interrupted !== undefined) sanitized.interrupted = Boolean(patch.interrupted);
  if (patch.resumeNote !== undefined) sanitized.resumeNote = clip(patch.resumeNote, 300);
  if (patch.interruptedAt !== undefined) sanitized.interruptedAt = clip(patch.interruptedAt, 40);
  if (patch.remindAt !== undefined) sanitized.remindAt = clip(patch.remindAt, 40);
  if (patch.steps !== undefined) sanitized.steps = clipPreserveNewlines(patch.steps, 1500);
  if (patch.previousLane !== undefined) sanitized.previousLane = patch.previousLane;
  if (patch.completedAt !== undefined) sanitized.completedAt = clip(patch.completedAt, 40);

  const path = `${ITEMS_COLLECTION}/${itemId}`;
  try {
    await updateDoc(doc(db, ITEMS_COLLECTION, itemId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function completeItem(item: CaptureItem): Promise<void> {
  const now = new Date().toISOString();
  const prev: PreviousLane = item.lane === 'done' ? 'todo' : item.lane;
  await updateItem(item.id, {
    lane: 'done',
    previousLane: prev,
    interrupted: false,
    interruptedAt: '',
    completedAt: now,
  });
}

export async function restoreItem(item: CaptureItem): Promise<void> {
  const targetLane: ItemLane = item.previousLane || 'todo';
  await updateItem(item.id, {
    lane: targetLane,
    previousLane: '',
    completedAt: '',
  });
}

export async function interruptAndSwitch(
  userId: string,
  currentItem: CaptureItem,
  resumeNote: string,
  urgentDraft: {
    title: string;
    person?: string;
    space?: 'work' | 'life' | 'general';
    note?: string;
  }
): Promise<string> {
  const title = clip(urgentDraft.title, 200);
  if (!title) throw new Error('请输入插队急事内容');

  const now = new Date().toISOString();
  const batch = writeBatch(db);

  const currentRef = doc(db, ITEMS_COLLECTION, currentItem.id);
  batch.update(currentRef, {
    lane: 'todo',
    interrupted: true,
    resumeNote: clip(resumeNote, 300),
    interruptedAt: now,
    updatedAt: now,
  });

  const newRef = doc(collection(db, ITEMS_COLLECTION));
  const payload: ItemPayload = {
    ownerId: userId,
    title,
    note: clipPreserveNewlines(urgentDraft.note, 2000),
    lane: 'now',
    kind: 'action',
    space: urgentDraft.space ?? currentItem.space,
    priority: 'urgent',
    person: clip(urgentDraft.person, 60),
    source: '临时插队',
    interrupted: false,
    resumeNote: '',
    interruptedAt: '',
    remindAt: '',
    steps: '',
    previousLane: '',
    createdAt: now,
    updatedAt: now,
    completedAt: '',
  };
  batch.set(newRef, payload);

  try {
    await batch.commit();
    return newRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ITEMS_COLLECTION);
  }
}

export async function resumeInterruptedItem(item: CaptureItem): Promise<void> {
  await updateItem(item.id, {
    lane: 'now',
    interrupted: false,
    interruptedAt: '',
  });
}

export async function deleteItem(itemId: string): Promise<void> {
  const path = `${ITEMS_COLLECTION}/${itemId}`;
  try {
    await deleteDoc(doc(db, ITEMS_COLLECTION, itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedStarterExamples(userId: string): Promise<void> {
  const now = new Date();
  const inTwoHours = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  const samples: ItemPayload[] = [
    {
      ownerId: userId,
      title: '整理本周项目进度并同步给团队',
      note: '重点列清楚已完成项、阻塞项和下周计划。点右侧「有急事插队」可以体验临时被打断后如何自动记下断点、完事一键恢复。',
      lane: 'now',
      kind: 'action',
      space: 'work',
      priority: 'normal',
      person: '',
      source: '工作台',
      interrupted: false,
      resumeNote: '',
      interruptedAt: '',
      remindAt: '',
      steps: '[x] 汇总各模块状态\n[ ] 补充风险与阻塞点\n[ ] 发到项目群',
      previousLane: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: '',
    },
    {
      ownerId: userId,
      title: '确认新版报销单是否需要附电子发票明细',
      note: '刚才口头聊到新流程有调整，先挂在「留意」里防止忙起来忘记复核。',
      lane: 'watch',
      kind: 'waiting',
      space: 'work',
      priority: 'normal',
      person: '财务同事',
      source: '微信',
      interrupted: false,
      resumeNote: '',
      interruptedAt: '',
      remindAt: inTwoHours,
      steps: '',
      previousLane: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: '',
    },
    {
      ownerId: userId,
      title: '下班顺路取快递并买牛奶',
      note: '',
      lane: 'todo',
      kind: 'action',
      space: 'life',
      priority: 'low',
      person: '',
      source: '生活',
      interrupted: false,
      resumeNote: '',
      interruptedAt: '',
      remindAt: '',
      steps: '',
      previousLane: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: '',
    },
  ];

  const batch = writeBatch(db);
  for (const sample of samples) {
    const ref = doc(collection(db, ITEMS_COLLECTION));
    batch.set(ref, sample);
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ITEMS_COLLECTION);
  }
}
