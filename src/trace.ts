import { useState, useSyncExternalStore } from 'react';
import { createTrace, type Trace, type TraceItem, type TraceMapper } from '@adsq/chat-maker-core/trace';

export type * from '@adsq/chat-maker-core/trace';
export { createTrace, readTrace, anthropicTrace, openaiResponsesTrace, aiSdkTrace } from '@adsq/chat-maker-core/trace';

/** One trace for the lifetime of the component. The mapper of the first render is kept. */
export function useTrace<Frame = any>(map?: TraceMapper<Frame>): { trace: Trace<Frame>; steps: readonly TraceItem[] } {
  const [trace] = useState(() => createTrace<Frame>(map));
  const steps = useSyncExternalStore(trace.subscribe, () => trace.steps, () => trace.steps);
  return { trace, steps };
}
