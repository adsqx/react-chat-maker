# Chat Maker for React

React 19 components and hooks that show a streaming AI chat: a message list with safe, incrementally rendered Markdown, on [Chat Maker Core](https://github.com/adsqx/chat-maker-core). Bring your own endpoint, input and CSS.

## Install

Git preview `0.0.0-stream.14`. Replace the SHAs with reviewed commits and use the Core revision pinned in this package's `package.json`. `prepare` builds on install. The npm release `stream.13` is older and has none of the optional entries.

```sh
npm install 'git+https://github.com/adsqx/chat-maker-core.git#CORE_SHA' 'git+https://github.com/adsqx/react-chat-maker.git#ADAPTER_SHA'
```

## Example

```tsx
import {useRef} from 'react';
import {ChatMaker, type ChatMakerHandle} from '@adsq/chat-maker-react';
import {useChatSession} from '@adsq/chat-maker-react/session';
import {openaiChat} from '@adsq/chat-maker-core/presets';

export function Chat() {
  const chat = useRef<ChatMakerHandle>(null);
  const {session, status} = useChatSession({
    chat: () => chat.current,
    map: openaiChat,
    request: history => ({url: '/api/chat', body: JSON.stringify({messages: history})}),
  });
  return <>
    <ChatMaker ref={chat} />
    <form onSubmit={event => {
      event.preventDefault();
      const input = event.currentTarget.elements.namedItem('text') as HTMLInputElement;
      void session.send(input.value);
      input.value = '';
    }}>
      <input name="text" /> <button>Send</button>
    </form>
    {status !== 'ready' && status !== 'error' && <button onClick={() => session.stop()}>Stop</button>}
  </>;
}
```

## Size

gzip -9, minified, React external, Core included. The adapter's own code is 1.2 kB. [Method and versions](https://github.com/adsqx/chat-maker-core/blob/main/bench/compare/RESULTS.md).

| render one streamed Markdown answer | kB |
| --- | ---: |
| **`MessageField`** | **29.5** |
| `react-markdown` 10 + `remark-gfm` 4 | 51.0 |
| `streamdown` 2 | 197.5 |

| message list, streaming answer, stop and regenerate | kB |
| --- | ---: |
| **`ChatMaker` + `useChatSession` + `openaiChat`** | **36.1** |
| `@chatscope/chat-ui-kit-react` (list and input only, no Markdown or transport) | 44.1 |
| AI SDK `useChat` + `react-markdown` (no list component) | 77.8 |
| `assistant-ui` primitives, local runtime, Markdown | 234.6 |

`assistant-ui` and the AI SDK do more than this package: composer and attachment primitives, tool UI, provider integrations. Chat Maker ships no input component.

## Performance

Milliseconds to stream an answer with code, tables and lists, Chromium 159 on a shared Xeon VM; "over" means stopped after 2.5 s. Timings vary about 40% between runs.

| renderer | 20k chars, 4 per update | 20k, 100 per update | 100k, 100 per update | selection in a growing code block |
| --- | ---: | ---: | ---: | --- |
| **`MessageField`** | 403 | 147 | 1440 | kept |
| `streamdown` | over | 1108 | over | kept |
| `react-markdown` + `remark-gfm` | over | over | over | lost |

`react-markdown` implements more of CommonMark and GFM in the DOM (images, relative links, HTML handling); see the [conformance table](https://github.com/adsqx/chat-maker-core/blob/main/bench/compare/RESULTS.md).

## Optional entries

None of them is part of the default import.

| entry | gives | details |
| --- | --- | --- |
| `./stream` | one answer or selected fields, main thread or Worker | [guide](docs/guide.md) |
| `./session` | `useChatSession`: send, stop, resume, regenerate, edit with branches, approval, persistence | [session](https://github.com/adsqx/chat-maker-core/blob/main/docs/session.md) |
| `./trace` | `useTrace`: reasoning, tool calls and sources as plain steps | [trace](https://github.com/adsqx/chat-maker-core/blob/main/docs/trace.md) |
| `./dom` | `useStickToBottom`, `useCodeBlocks`: follow the end of the answer, copy buttons, highlighting | [DOM helpers](https://github.com/adsqx/chat-maker-core/blob/main/docs/dom.md) |

More: [guide](docs/guide.md) (fields, templates, Worker mode, update rules).

## Development

Node 22.13 or newer. `npm install`, `npm test`, `npm pack`. Tests compile a strict TypeScript consumer and mount the adapter in jsdom; `NODE_ENV=production node --conditions=browser test/bench.mjs` checks one template call per token.
