import { useInsertionEffect, useMemo, type RefObject } from 'react';
import {
  createStreamBinding, createTemplateStream,
  type StreamOptions, type StreamController, type TemplateController
} from '@adsq/chat-maker-core/stream';
export type * from '@adsq/chat-maker-core/stream';
export { connectChatHistory } from '@adsq/chat-maker-core/stream';

/** Acquire the lifetime before descendant layout effects bind fields. No refs
 * are read or DOM created by setup itself, including React strict rerenders. */
function useScope(ref: RefObject<HTMLElement | null> | undefined, options: StreamOptions) {
  const { mode, workerUrl, batchMs, maxBatchCost, maxMessages, highlightMs, additionalFields } = options;
  const url = workerUrl?.toString();
  // Inline descriptors are common in JSX. Equivalent arrays must not cancel a
  // request. Core validates and copies the original descriptors on creation.
  const fieldsKey = additionalFields && JSON.stringify(additionalFields.map(
    ({ name, path, role, contentMode }) => ({ name, path, role, contentMode })
  ));
  const scope = useMemo(() => {
    const opts = { mode, workerUrl: url, batchMs, maxBatchCost, maxMessages, highlightMs, additionalFields };
    const create = () => ref ? createStreamBinding(() => ref.current, opts) : createTemplateStream(opts);
    let binding: StreamController | TemplateController | undefined = create();
    let closed = false;
    const slots = new Set<() => void>();
    function release() {
      // An insertion cleanup can run before layout cleanups on the same host.
      // Empty old slots before the next controller tries to acquire them.
      binding?.cancel();
      for (const detach of slots) detach();
      slots.clear();
      binding?.dispose();
      binding = undefined;
    }
    const controller: StreamController = {
      async start(request, onComplete) {
        if (!binding || closed) throw Error('Disposed stream');
        return binding.start(request, onComplete);
      },
      cancel() { binding?.cancel(); },
      dispose() { closed = true; release(); }
    };
    const template: TemplateController = {
      ...controller,
      bind(spec) {
        if (!binding || closed || !('bind' in binding)) throw Error('Disposed stream');
        const detach = binding.bind(spec);
        slots.add(detach);
        return () => { if (slots.delete(detach)) detach(); };
      }
    };
    return {
      controller, template,
      mount() {
        if (!closed) binding ??= create();
        return release;
      }
    };
  }, [ref, mode, url, batchMs, maxBatchCost, maxMessages, highlightMs, fieldsKey]);
  useInsertionEffect(scope.mount, [scope]);
  return scope;
}

export function useChatStream(ref: RefObject<HTMLElement | null>, options: StreamOptions): StreamController {
  return useScope(ref, options).controller;
}

export function useTemplateStream(options: StreamOptions): TemplateController {
  return useScope(undefined, options).template;
}
