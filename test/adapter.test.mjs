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

test('without a template the shared Markdown body is live; custom children replace it', () => {
  const app = createRoot(host);
  const ref = createRef();
  const render = (props, child) => flushSync(() => app.render(h(StrictMode, null, h(ChatMaker, { ref, ...props }, child))));
  try {
    render({});
    const feed = frame => flushSync(() => ref.current.feed({ id: 'm', role: 'assistant', ...frame }));
    feed({ delta: { tool: 'hidden' } });
    assert.equal(host.textContent, '');
    feed({ content: '**ready**' });
    const body = host.querySelector('.chat-message[data-role="assistant"] .chat-answer[role="article"]');
    const strong = body.querySelector('strong');
    assert.equal(strong.textContent, 'ready');
    feed({ content: ' <img onerror="bad">ok', complete: true, extra: { label: 'own' } });
    assert.equal(body.querySelector('strong'), strong);
    assert.equal(body.querySelector('img'), null);
    assert.equal(body.textContent, 'ready ok');
    render({ contentField: '{{extra.label}}' });
    assert.equal(host.textContent, 'own');
    render({}, message => h('aside', null, message.extra.label));
    assert.equal(host.querySelector('.chat-answer'), null);
    assert.equal(host.querySelector('aside').textContent, 'own');
  } finally { app.unmount(); }
});

test('replacing a row removes a missing answer without rendering provider metadata', () => {
  const app = createRoot(host);
  const ref = createRef();
  const row = { id: 'm', role: 'assistant' };
  try {
    flushSync(() => app.render(h(ChatMaker, { ref, initialMessages: [{ ...row, content: 'visible' }] })));
    const body = host.querySelector('.chat-answer');
    assert.equal(body.textContent, 'visible');
    flushSync(() => ref.current.setMessages([{ ...row, thinking: 'hidden' }]));
    assert.equal(host.querySelector('.chat-answer'), body);
    assert.equal(host.textContent, '');
    flushSync(() => ref.current.setMessages([{ ...row, choices: [{ delta: { content: '~~back~~' } }] }]));
    assert.equal(body.querySelector('del').textContent, 'back');
  } finally { app.unmount(); }
});

test('a React template gate clears, skips callbacks and reappears without replacing sibling Markdown', async t => {
  const {stream, dispose}=mountTemplate();
  const answer=document.createElement('div'), status=document.createElement('aside');
  const projected=[];
  let first;
  try {
    stream.bind({host:answer,path:'content'});
    stream.bind({
      host:status,path:'status',
      when(value,meta){
        assert.equal(meta.role,'assistant');
        const strong=answer.querySelector('strong');
        first??=strong;
        assert.equal(strong,first);
        return value==='found';
      },
      select(value){projected.push(value);return 'Found';}
    });
    const data=[
      {content:'**Hello**',status:'found'},{status:'pending'}, {status:'found'},
      {status:null}, {content:'!',status:'pending'}
    ].map(row=>JSON.stringify({id:'m',...row})).join('\n');
    t.mock.method(globalThis,'fetch',async()=>new Response(data));
    await stream.start({url:'/chat'},rows=>assert.deepEqual(rows.map(row=>row.content),['**Hello**!']));
    assert.deepEqual(projected,['found','found']);
    assert.equal(status.textContent,'');
    assert.equal(status.children.length,0);
    assert.ok(first);
    assert.equal(first,answer.querySelector('strong'));
  } finally {dispose();}
});
