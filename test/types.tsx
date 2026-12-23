import { createRef } from 'react';
import { ChatMaker, MessageField, type ChatController, type ChatMakerHandle, type FieldModes } from '@adsq/chat-maker-react';
import type { TemplateController } from '@adsq/chat-maker-react/stream';

interface Reply {
  id: string;
  complete?: boolean;
  content?: string;
  tool?: { status: 'pending' | 'done'; result?: number };
}

const ref = createRef<ChatMakerHandle<Reply>>();
const history: readonly Reply[] = [{ id: 'm', content: 'hello' }];
const fields = { 'tool.result': 'snapshot' } satisfies FieldModes;
<ChatMaker ref={ref} initialMessages={history} fieldModes={fields} messageKey={row => row.id}>
  {row => <>
    <MessageField message={row} path="content" complete={row.complete} />
    {row.tool?.result?.toFixed()}
    {/* @ts-expect-error Unknown application field, no implicit any. */}
    {row.tool?.message}
  </>}
</ChatMaker>;

<ChatMaker<Reply> template={row => row.tool?.status} />;
const api: ChatController<Reply> = ref.current!;
api.feed([{ id: 'm', tool: { status: 'done' } }]);
api.setMessages(history);
const result: number | undefined = api.getMessages()[0].tool?.result;
// @ts-expect-error Saved history must match the declared application shape.
api.setMessages([{id:'m', tool:{status:'oops'}}]);
// @ts-expect-error Field modes have two supported values.
<ChatMaker fieldModes={{content:'replace'}} />;

declare const stream: TemplateController;
stream.bind<NonNullable<Reply['tool']>, string>({
  host: document.createElement('div'), path: 'tool',
  when: (tool, meta) => meta.role === 'assistant' && tool.status === 'done',
  select: tool => String(tool.result),
  render: (node, text) => { node.textContent = text.toUpperCase(); }
});
