import { ChatEngine, type ChatEngineOptions, type ChatMakerHandle } from '@adsq/chat-maker-core';

/** One subscription for list structure, one per mounted row. All reads return
 * stable snapshots until the corresponding data actually changes. */
function cell<T>(initial: T) {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    write(value: T) { snapshot = value; },
    notify() { for (const listener of listeners) listener(); }
  };
}

export type Row<T> = ReturnType<typeof cell<T>>;
type KeyOf<T> = (message: T) => string | number;

export function createHistory<T extends object>(options: ChatEngineOptions, initial?: readonly T[]) {
  const engine = new ChatEngine(options);
  const rows = cell<Row<T>[]>([]);
  let customKey: KeyOf<T> | undefined;
  const api: ChatMakerHandle<T> = {
    feed(chunk) {
      const updates = new Map<number, T>();
      engine.feedChanges(chunk, ({ index, row }) => updates.set(index, row as T));
      if (!updates.size) return;

      // Collapse repeated IDs in a batch and commit every snapshot before
      // waking subscribers, including when a batch adds and edits rows.
      const current = rows.read();
      let next = current;
      for (const [index, message] of updates) {
        const row = current[index];
        if (!row || (customKey && customKey(row.read()) !== customKey(message))) {
          if (next === current) next = current.slice();
          next[index] = cell(message);
        } else {
          row.write(message);
        }
      }
      if (next !== current) {
        rows.write(next);
        rows.notify();
      }
      for (const index of updates.keys()) {
        if (next[index] === current[index]) current[index].notify();
      }
    },
    getMessages: () => engine.getMessages() as T[],
    setMessages(messages) {
      engine.setMessages(messages);
      rows.write(api.getMessages().map(cell));
      rows.notify();
    },
    reset() {
      engine.reset();
      rows.write([]);
      rows.notify();
    }
  };
  if (initial?.length) api.setMessages(initial);
  return { api, rows, setCustomKey(key?: KeyOf<T>) { customKey = key; } };
}
