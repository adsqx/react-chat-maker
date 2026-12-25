import { useEffect, useInsertionEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createChatSession, type ChatSession, type SessionOptions, type SessionStatus } from '@adsq/chat-maker-core/session';

export type * from '@adsq/chat-maker-core/session';
export { createChatSession } from '@adsq/chat-maker-core/session';

/** A conversation controller for a mounted ChatMaker. The session is stable; the latest
 * callbacks are used. Unmounting stops a running request. */
export function useChatSession(options: SessionOptions): { session: ChatSession; status: SessionStatus; error: string | undefined } {
  const latest = useRef(options);
  useInsertionEffect(() => { latest.current = options; });
  const [session] = useState(() => createChatSession(new Proxy({} as SessionOptions, {
    get: (_, name: keyof SessionOptions) => latest.current[name]
  })));
  useEffect(() => () => session.stop(), [session]);
  const status = useSyncExternalStore(session.subscribe, () => session.status, () => session.status);
  const error = useSyncExternalStore(session.subscribe, () => session.error, () => session.error);
  return { session, status, error };
}
