# Chat Maker for React

Browser components and streaming bindings for [Chat Maker Core](https://github.com/adsqx/chat-maker-core). The application owns the endpoint, templates and CSS. No framework or parser is bundled with this adapter.

## Published preview

Use React 19 (`^19.0.0`) and a matching React DOM 19 for browser apps.

Install one copy of Core alongside [@adsq/chat-maker-react](https://www.npmjs.com/package/@adsq/chat-maker-react) at the application root:

```sh
npm install @adsq/chat-maker-core@0.0.0-stream.13 @adsq/chat-maker-react@0.0.0-stream.13
```

The npm command installs the earlier preview. For the typed React API and incremental row updates described below, use matching source revisions of Core and the adapter.

## Install this revision from Git

Replace `CORE_SHA` and `ADAPTER_SHA` with reviewed commits. Use the Core revision pinned in this adapter's `package.json` for the chosen adapter commit.

```sh
npm install 'git+https://github.com/adsqx/chat-maker-core.git#CORE_SHA' 'git+https://github.com/adsqx/react-chat-maker.git#ADAPTER_SHA'
```

Git installs build via `prepare`; allow lifecycle scripts only for revisions you trust. For a source checkout, use Node 22.13+ or 24, then run `npm install`, `npm test` and `npm pack`. Tests compile a strict TypeScript consumer and mount the adapter in jsdom with simulated network responses.

## Select the visible fields

```tsx
import { useLayoutEffect, useRef } from 'react';
import { useTemplateStream } from '@adsq/chat-maker-react/stream';

export function Reply() {
  const box = useRef<HTMLDivElement>(null);
  const stream = useTemplateStream({ mode: 'main', batchMs: 16 });
  useLayoutEffect(() => stream.bind({
    host: box.current!, path: 'choices[0].delta.content || content'
  }), [stream]);

  return <>
    <div ref={box} />
    <button onClick={() => stream.start({ url: '/api/chat' }).catch(console.error)}>
      Start
    </button>
  </>;
}
```

Use a dedicated empty HTML block per binding. Multiple fields can be visible at once, with optional `role` and `messageId` filters. Stream SSE or NDJSON; for example one line could be `{"id":"m","role":"assistant","content":"Hello"}`. Repeated deltas append, whereas `contentMode: 'snapshot'` treats each value as a replacement. Unbinding clears that slot. Late bindings replay matching data during an active request, not after it has ended.

Custom `select` and `render` functions run on the UI thread. Selecting an object explicitly selects its subtree. Keep paths, URLs and renderers application-controlled. Validate provider data before custom rendering; do not insert untrusted HTML. Field projection is not an authorization boundary.

For a single answer without custom slots use `useChatStream(ref, options)` from the same entry point. Start a request after mounting; `cancel()` interrupts it. Unmounting disposes the controller. Starting a new request replaces an active one.

## Worker and batching

Pass `mode: 'worker'` and `workerUrl` pointing to a trusted same-origin copy of `@adsq/chat-maker-core/stream.worker.mjs`. Serve that asset as JavaScript and allow it in the application's CSP. In Worker mode the Worker fetches and parses the response; main mode loads no Worker. Preserve the core's lazy main chunk when bundling. For detailed limits see the core README.

Set `batchMs` (0–50, default 16) and `maxBatchCost` (1–1,048,576, default 65,536) at initialization or override them on an individual `start` request. The soft cap counts UTF-16 units of selected input text or 32 per non-text custom selection at frame boundaries, not bytes or model tokens.

Both hooks forward `maxMessages` (1–65,536, default 1,024). A `start` request can override it. Re-rendering with equivalent inline `additionalFields` keeps an active request alive. Changing the options replaces the controller, cancels the previous request and releases template slots. Include the controller in binding effect dependencies.

## Existing history and manual input

Use `<ChatMaker ref={controller} initialMessages={history} />` for the default safe, live Markdown body. It uses the same core renderer as `/stream`, including leading-pipe tables and paired double-tilde strikethrough. The automatic body projects standard text paths only, never arbitrary provider objects. The body uses `.chat-answer[role="article"]` inside `.chat-message`. To select one different field, pass `contentField`. For a custom layout, supply a render function instead; it replaces the default body completely. Native JSX text stays plain.

Pass the row type to `ChatMaker` and `ChatMakerHandle` (also exported as `ChatController`). A typed history can supply the row type by inference. The same row reaches the `template` prop, its JSX children shorthand and `messageKey`. If both render functions are present, `template` wins. A template returning `null` hides the body. The generic describes your application data and does not validate network input.

```tsx
import { useRef } from 'react';
import { ChatMaker, MessageField, type ChatMakerHandle } from '@adsq/chat-maker-react';

interface ReplyRow {
  id: string;
  content?: string;
  complete?: boolean;
  tool?: { status: 'pending' | 'done'; result?: string };
}

export function History({ saved }: { saved: readonly ReplyRow[] }) {
  const chat = useRef<ChatMakerHandle<ReplyRow>>(null);
  return <>
    <ChatMaker<ReplyRow> ref={chat} initialMessages={saved}
      fieldModes={{ 'tool.result': 'snapshot' }}
      template={row => <>
        <MessageField message={row} path="content" />
        {row.tool?.status === 'done' &&
          <MessageField as="aside" message={row} path="tool.result" />}
      </>} />
    <button onClick={() => chat.current?.feed([
      { id: 'm', content: '**Tokyo**', tool: { status: 'pending' } },
      { id: 'm', tool: { status: 'done', result: '21 °C' }, complete: true }
    ])}>Simulate a tool response</button>
  </>;
}
```

The controller reads the initial history and engine settings at mount. Use `setMessages` to replace history, `reset` to clear it and `getMessages` to save a snapshot. Treat snapshots as immutable. To change the merge policy, remount with a new React key. A batch publishes the final state of each changed row once. React subscribes to row snapshots via `useSyncExternalStore`. Appending tokens to an existing row skips unrelated templates, and unchanged selected values skip Markdown updates. A new row or a changed custom key updates the list. Keep custom keys unique and stable.

Manual `feed` accepts decoded chunks and processes them on the main thread. For a live Worker stream, use the stream bindings above rather than feeding the same tokens again. The `connectChatHistory` helper is available from `/stream` for custom history slots.


## One default renderer

Both MessageField and /stream use Chat Maker Core's FieldCodec and SafeDomOps. The framework owns the surrounding template. Pass a path such as `key.key2.key3`, `{{key.key2.key3}}` or `{{items[0].label || title}}`; only data paths are accepted, not executable expressions. Changing the selected path resets that field. Use the same ID for successive fragments. Identical adjacent text deltas append twice; set contentMode to snapshot when each incoming value replaces the preceding field. A correction does not rebuild surrounding rows. Restored records should include complete: true if no more text is expected. Host render callbacks remain the application's responsibility.

For JSX pass the path as a string prop, e.g. `<MessageField message={row} path="{{key.key2.key3}}" />`. JSX expression evaluation and custom render functions stay on the main thread. A Worker only receives field descriptors for template bindings.

## Field updates

Configure a stable `fieldModes` map when creating ChatMaker. Use exact provider paths,
for example `{ 'tool.matches': 'snapshot', 'meta.label': 'snapshot', 'content': 'delta' }`.
When using a stream controller, pass the map in its `start` request instead.
Unspecified text appends, including repeated tokens; status and results replace by
default. Absent fields are preserved, explicit null clears the branch, and an
explicit snapshot of a list replaces it (including an empty list).

For a template stream, `bind({ host, path: 'status', when: value => value !== 'idle' })`
gates the selected value before any trusted select/render callbacks. The predicate
executes only in the host, not in the Worker. Only select data the host may receive:
even a hidden value is available to the predicate. Keep the Worker assets and
the core package at the same revision.

## Reproduce the rendering check

After building, run `NODE_ENV=production node --conditions=browser test/bench.mjs`.
The jsdom benchmark restores 500 rows, warms up one live answer, and commits
100 tokens per sample. It reports template calls per token and elapsed time
over five samples. The deterministic check is one template call per token.
Wall-clock measurements include React and jsdom and depend on the machine.
