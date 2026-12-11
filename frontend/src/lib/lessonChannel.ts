export type LessonEvent =
  | { type: 'saved'; lessonId: string; updatedAt: string; sourceId: string }
  | { type: 'deleted'; lessonId: string; sourceId: string };

export type LessonEventInput =
  | { type: 'saved'; lessonId: string; updatedAt: string }
  | { type: 'deleted'; lessonId: string };

const CHANNEL_NAME = 'leviz-lessons';

let channel: BroadcastChannel | null = null;

/** Per-tab identity; a tab never reacts to its own messages. */
export const tabSourceId: string =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}`;

export function getTabSourceId(): string {
  return tabSourceId;
}

function getChannel(): BroadcastChannel | null {
  if (channel) return channel;
  if (typeof BroadcastChannel === 'undefined') return null;
  channel = new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

/** No-op when BroadcastChannel is unavailable; visibility recheck is the fallback. */
export function publishLessonEvent(event: LessonEventInput): void {
  const bus = getChannel();
  if (!bus) return;
  try {
    bus.postMessage({ ...event, sourceId: tabSourceId });
  } catch {
    // Messaging is an enhancement, never the save path.
  }
}

export function subscribeLessonEvents(listener: (event: LessonEvent) => void): () => void {
  const bus = getChannel();
  if (!bus) return () => {};

  const handler = (message: MessageEvent<unknown>) => {
    const data = message.data as Partial<LessonEvent> | null;
    if (!data || typeof data.lessonId !== 'string' || typeof data.sourceId !== 'string') return;
    if (data.type === 'saved' && typeof data.updatedAt === 'string') {
      listener({
        type: 'saved',
        lessonId: data.lessonId,
        updatedAt: data.updatedAt,
        sourceId: data.sourceId,
      });
      return;
    }
    if (data.type === 'deleted') {
      listener({ type: 'deleted', lessonId: data.lessonId, sourceId: data.sourceId });
    }
  };

  bus.addEventListener('message', handler);
  return () => bus.removeEventListener('message', handler);
}
