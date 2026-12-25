import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { codeBlocks, stickToBottom, type CodeBlockOptions, type StickToBottom } from '@adsq/chat-maker-core/dom';

export type * from '@adsq/chat-maker-core/dom';
export { codeBlocks, stickToBottom, createAnnouncer } from '@adsq/chat-maker-core/dom';

/** Follow new content in the referenced scroll container while the reader is at its end. */
export function useStickToBottom(ref: RefObject<HTMLElement | null>, options?: { threshold?: number }) {
  const stick = useRef<StickToBottom | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const threshold = options?.threshold;
  useEffect(() => {
    if (!ref.current) return;
    const value = stick.current = stickToBottom(ref.current, { threshold });
    value.subscribe(() => setAtBottom(value.atBottom));
    return () => { value.dispose(); stick.current = null; };
  }, [ref, threshold]);
  return { atBottom, scrollToBottom: useCallback(() => stick.current?.scrollToBottom(), []) };
}

/** Copy buttons and highlighting for code in the referenced container. Options are read
 * when it mounts. */
export function useCodeBlocks(ref: RefObject<HTMLElement | null>, options?: CodeBlockOptions) {
  const initial = useRef(options);
  useEffect(() => ref.current ? codeBlocks(ref.current, initial.current).dispose : undefined, [ref]);
}
