import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>', { url: 'https://example.test/' });
for (const name of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'location']) {
  globalThis[name] = window[name];
}
const host = document.querySelector('main');

const { createElement: h, createRef, StrictMode } = await import('react');
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const { ChatMaker, MessageField } = await import('@adsq/chat-maker-react');
const { useTemplateStream } = await import('@adsq/chat-maker-react/stream');

function mountHistory() {
  const app = createRoot(host);
  const ref = createRef();
  flushSync(() => app.render(h(StrictMode, null, h(ChatMaker, {
    ref, initialMessages: [{ role: 'user', content: 'Old' }]
  }, m => h(MessageField, { message: m, path: 'content', complete: m.complete })))));
  return {
    api: ref.current,
    update: flushSync,
    dispose: () => app.unmount()
  };
}

function mountTemplate() {
  const app = createRoot(host);
  let stream;
  function Demo() {
    stream = useTemplateStream({ mode: 'main', batchMs: 0 });
    return h('section');
  }
  flushSync(() => app.render(h(StrictMode, null, h(Demo))));
  return { stream, dispose: () => app.unmount() };
}

test('appending tokens preserves anonymous history and the current text node', () => {
  const { api, update, dispose } = mountHistory();
  try {
    const rows = () => [...host.querySelectorAll('.chat-message')];
    const old = rows()[0];
    const feed = content => update(() => api.feed({ id: 'm', role: 'assistant', content }));
    feed('Hello');
    const live = rows()[1];
    const first = () => document.createTreeWalker(live, window.NodeFilter.SHOW_TEXT).nextNode();
    const text = first();
    assert.ok(text);
    feed(' world');
    assert.equal(rows()[0], old);
    assert.equal(rows()[1], live);
    assert.equal(first(), text);
    assert.equal(live.textContent, 'Hello world');
    const history = api.getMessages();
    update(() => api.reset());
    assert.equal(rows().length, 0);
    update(() => api.setMessages(history));
    assert.equal(rows()[1].textContent, 'Hello world');
  } finally { dispose(); }
});

test('only the selected nested value is rendered, and unmount closes the stream', async t => {
  const { stream, dispose } = mountTemplate();
  const slot = host.querySelector('section');
  const unbind = stream.bind({
    host: slot, path: 'items[0].label', select: s => s.toUpperCase()
  });
  const spy = t.mock.method(globalThis, 'fetch', async () => new Response(
    JSON.stringify({ id: 'm', role: 'assistant', items: [{ label: 'ready' }], other: 'hidden' }) + '\n'
  ));
  try {
    await stream.start({ url: '/chat', protocol: 'ndjson' });
    assert.equal(slot.textContent, 'READY');
    assert.equal(spy.mock.callCount(), 1);
    unbind();
    assert.equal(slot.textContent, '');
  } finally { dispose(); }
  await assert.rejects(stream.start({ url: '/chat' }), /Disposed/);
});
