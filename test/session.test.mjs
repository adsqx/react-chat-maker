import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>', { url: 'https://example.test/' });
for (const name of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'location', 'MutationObserver']) {
  globalThis[name] = window[name];
}
const host = document.querySelector('main');

const { createElement: h, createRef, StrictMode } = await import('react');
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const { renderToString } = await import('react-dom/server');
const { ChatMaker } = await import('@adsq/chat-maker-react');
const { useChatSession } = await import('@adsq/chat-maker-react/session');
const { useTrace, anthropicTrace } = await import('@adsq/chat-maker-react/trace');
const { useStickToBottom, useCodeBlocks } = await import('@adsq/chat-maker-react/dom');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function App({ onValue, transport, ref, box }) {
  const session = useChatSession({
    chat: () => ref.current, batchMs: 0, transport,
    request: history => ({ url: '/chat', body: JSON.stringify(history) })
  });
  const trace = useTrace(anthropicTrace());
  const scroll = useStickToBottom(box);
  useCodeBlocks(box);
  onValue({ ...session, ...trace, ...scroll });
  return h('div', { ref: box }, h(ChatMaker, { ref }),
    h('ul', null, trace.steps.map(step => h('li', { key: step.id }, step.title + ' ' + step.status))));
}

test('session, trace and DOM hooks drive a mounted ChatMaker in strict mode', async () => {
  const calls = [];
  const transport = (request, signal, receive) => new Promise((resolve, reject) => {
    calls.push({ signal, receive, resolve });
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  const ref = createRef(), box = createRef();
  let value;
  const app = createRoot(host);
  flushSync(() => app.render(h(StrictMode, null, h(App, { ref, box, transport, onValue: v => { value = v; } }))));
  const rows = () => [...host.querySelectorAll('.chat-message')];
  const answer = async text => {
    await tick();
    flushSync(() => calls.at(-1).receive({ content: text }));
    calls.at(-1).resolve();
  };

  let run = value.session.send('hi');
  await answer('**one**\n\n```js\nx\n```');
  await run;
  await new Promise(resolve => setTimeout(resolve, 100));
  flushSync(() => {});
  assert.equal(value.status, 'ready');
  assert.equal(rows()[1].querySelector('strong').textContent, 'one');
  assert.equal(rows()[1].querySelector('pre > button').textContent, 'Copy');
  const user = rows()[0];

  run = value.session.regenerate();
  await answer('two');
  await run;
  flushSync(() => {});
  assert.equal(rows()[0], user);
  assert.equal(rows()[1].textContent, 'two');
  assert.equal(value.session.branches(ref.current.getMessages()[1].id).count, 2);

  flushSync(() => value.trace.push({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't', name: 'read' } }));
  assert.equal(host.querySelector('li').textContent, 'read running');

  run = value.session.send('again');
  await tick();
  assert.equal(calls.at(-1).signal.aborted, false);
  app.unmount();
  assert.equal(calls.at(-1).signal.aborted, true);
  await run;
});

test('the hooks render on a server without a DOM request', () => {
  const html = renderToString(h(App, { ref: createRef(), box: createRef(), onValue() {} }));
  assert.match(html, /^<div><div[ >]/);
});
