# Chat Maker for React

Browser components and streaming bindings for [Chat Maker Core](https://github.com/adsqx/chat-maker-core). The application owns the endpoint, templates and CSS. No framework or parser is bundled with this adapter.

## Install from npm

Use React 19 (`^19.0.0`) and a matching React DOM 19 for browser apps.

Install one copy of Core alongside [@adsq/chat-maker-react](https://www.npmjs.com/package/@adsq/chat-maker-react) at the application root:

```sh
npm install @adsq/chat-maker-core@0.0.0-stream.14 @adsq/chat-maker-react@0.0.0-stream.14
```

The `next` dist-tag tracks the preview release for both packages. Use matching Core and adapter versions; pin the exact version for reproducible installs.

## Install from Git (source alternative)

Replace `CORE_SHA` and `ADAPTER_SHA` with reviewed commits. Use the Core revision pinned in this adapter's `package.json` for the chosen adapter commit.

```sh
npm install 'git+https://github.com/adsqx/chat-maker-core.git#CORE_SHA' 'git+https://github.com/adsqx/react-chat-maker.git#ADAPTER_SHA'
```

Git installs build via `prepare`; allow lifecycle scripts only for revisions you trust. For a source checkout, use Node 22.13+ or 24, then run `npm ci`, `npm test` and `npm pack`. Tests mount the adapter in jsdom and mock fetch.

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

## Existing history and manual input

Use `<ChatMaker ref={controller} initialMessages={history} />` for the default safe, live Markdown body. It uses the same core renderer as `/stream`, including leading-pipe tables and paired double-tilde strikethrough. The automatic body projects standard text paths only, never arbitrary provider objects. The body uses `.chat-answer[role="article"]` inside `.chat-message`. To select one different field, pass `contentField`. For a custom layout, supply a render function instead; it replaces the default body completely. Native JSX text stays plain.

Import `ChatMaker` and `MessageField` from `@adsq/chat-maker-react`. The following fragment assumes existing `history` and a controller variable. Access `feed`, `getMessages`, `setMessages` and `reset` via the forwarded ref.

```tsx
<ChatMaker ref={controller} initialMessages={history}>
  {m => <MessageField message={m} path="content" complete={m.complete} />}
</ChatMaker>
```

Manual `feed` accepts decoded chunks and processes them on the main thread. For a live Worker stream, use the stream bindings above rather than feeding the same tokens again. The `connectChatHistory` helper is available from `/stream` for custom history slots.


## One default renderer

Both MessageField and /stream use Chat Maker Core's FieldCodec and SafeDomOps. The framework owns the surrounding template. Pass a path such as `key.key2.key3`, `{{key.key2.key3}}` or `{{items[0].label || title}}`; only data paths are accepted, not executable expressions. Changing the selected path resets that field. Use the same ID for successive fragments. Identical adjacent text deltas append twice; set contentMode to snapshot when each incoming value replaces the preceding field. A correction does not rebuild surrounding rows. Restored records should include complete: true if no more text is expected. Host render callbacks remain the application's responsibility.

For JSX pass the path as a string prop, e.g. `<MessageField message={row} path="{{key.key2.key3}}" />`. JSX expression evaluation and custom render functions stay on the main thread. A Worker only receives field descriptors for template bindings.

## Field updates (stream.13)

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
