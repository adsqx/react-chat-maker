import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>', { url: 'https://example.test/' });
for (const name of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'location']) {
  globalThis[name] = window[name];
}
const host = document.querySelector('main');

const { createElement: h, createRef, StrictMode, useLayoutEffect } = await import('react');
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const { ChatMaker, MessageField } = await import('@adsq/chat-maker-react');
const { FieldRenderer } = await import('@adsq/chat-maker-core');
const { useTemplateStream, useChatStream } = await import('@adsq/chat-maker-react/stream');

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

test('one commit per touched row, no history templates or unchanged sibling fields', t => {
  const app = createRoot(host);
  const ref = createRef();
  const calls = [];
  const initialMessages = Array.from({length: 100}, (_, i) => ({ id: String(i), content: 'old' }));
  const template = m => {
    calls.push(m.id);
    return h('section', null,
      h(MessageField, { message: m, path: 'content' }),
      h(MessageField, { message: m, path: 'tool.result', as: 'aside' }));
  };
  try {
    flushSync(() => app.render(h(ChatMaker, {
      ref, template, initialMessages, fieldModes: { 'tool.result': 'snapshot' }
    }, () => 'ignored')));
    const feed = input => flushSync(() => ref.current.feed(input));
    const saved = ref.current.getMessages();
    calls.length = 0;
    feed([{id: 'live', content: '**Hi**', tool: {result: 'wait'}}, {id:'live', content:'!'}]);
    assert.deepEqual(calls, ['live']);
    assert.equal(saved.length, 100);
    const live = host.querySelector('.chat-message:last-child');
    const strong = live.querySelector('strong');
    const result = live.querySelector('aside');
    const writes = t.mock.method(FieldRenderer.prototype, 'update');
    calls.length = 0;
    feed([{id: 'live', tool: {result:'found'}}, {id:'live', tool:{result:'done'}}]);
    feed([{}, null, {type:'thinking'}]);
    assert.deepEqual(calls, ['live']);
    assert.deepEqual(writes.mock.calls.map(c => c.arguments[0]), ['done']);
    assert.equal(result.textContent, 'done');
    assert.equal(live.querySelector('strong'), strong);
    feed([{id:'0', content:'A'}, {id:'live', content:'!'}, {id:'0', content:'B'}]);
    assert.equal(host.querySelector('.chat-message').textContent, 'oldAB');
    assert.equal(live.textContent, 'Hi!!done');
    assert.equal(saved[0].content, 'old');
    feed({id:'live', tool:null});
    assert.equal(result.textContent, '');
  } finally { app.unmount(); }
});

test('custom key changes remount only the selected row and setMessages can reorder it', () => {
  const app = createRoot(host);
  const ref = createRef();
  try {
    const initialMessages = [{id:'a', status:'first'}, {id:'b', status:'next'}];
    flushSync(() => app.render(h(ChatMaker, {
      ref, initialMessages, messageKey: m => m.status, template: m => m.status
    })));
    const rows = () => [...host.querySelectorAll('.chat-message')];
    const [a, b] = rows();
    flushSync(() => ref.current.feed({id:'a', status:'changed'}));
    const [changed, other] = rows();
    assert.notEqual(changed, a);
    assert.equal(other, b);
    flushSync(() => ref.current.setMessages([...ref.current.getMessages()].reverse()));
    assert.equal(rows()[0], b);
    assert.equal(rows()[1], changed);
  } finally { app.unmount(); }
});

test('equivalent inline fields keep an active SSE request, maxMessages reaches Core', async t => {
  const app = createRoot(host);
  const box = createRef();
  let stream, body;
  function Demo() {
    stream = useChatStream(box, {
      mode:'main', batchMs:0, maxMessages:1,
      additionalFields: [{name:'tool', path:'tool.text'}]
    });
    return h('section', {ref:box});
  }
  const render = () => flushSync(() => app.render(h(StrictMode, null, h(Demo))));
  const { promise: opened, resolve } = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) { body = controller; resolve(); }
  })));
  const send = frame => body.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(frame) + '\n\n'));
  try {
    render();
    const first = stream;
    const run = stream.start({url:'/chat', protocol:'sse'});
    await opened;
    send({id:'a', content:'hello'});
    render();
    assert.equal(stream, first);
    send({id:'a', tool:{text:'ready'}});
    send({id:'b', content:'over limit'});
    body.close();
    await assert.rejects(run, /Too many/);
    assert.equal(box.current.textContent, 'helloready');
  } finally { app.unmount(); }
});

test('reconfiguring a template releases occupied hosts before layout effects rebind', async t => {
  const app = createRoot(host);
  const box = createRef();
  let stream;
  function Demo({maxMessages}) {
    const next = useTemplateStream({mode:'main', maxMessages});
    stream = next;
    useLayoutEffect(() => next.bind({host:box.current, path:'content'}), [next]);
    return h('section', {ref:box});
  }
  const render = maxMessages => flushSync(() => app.render(h(StrictMode, null, h(Demo, {maxMessages}))));
  t.mock.method(globalThis, 'fetch', async () => new Response('{"id":"a","content":"ready"}\n'));
  try {
    render(1);
    const old = stream;
    await old.start({url:'/chat'});
    assert.equal(box.current.textContent, 'ready');
    render(2);
    assert.notEqual(stream, old);
    assert.equal(box.current.textContent, '');
    await assert.rejects(old.start({url:'/chat'}), /Disposed/);
    await stream.start({url:'/chat'});
    assert.equal(box.current.textContent, 'ready');
  } finally { app.unmount(); }
});

test('switching a field path or host reprojects an equal value, then clears missing text', () => {
  const app = createRoot(host);
  const message = {answer:'**ready**', other:'**ready**'};
  const render = (path, as) => flushSync(() =>
    app.render(h(MessageField, {message, path, as})));
  try {
    render('answer', 'section');
    const first = host.querySelector('section strong');
    assert.equal(first.textContent, 'ready');
    render('other', 'section');
    const second = host.querySelector('section strong');
    assert.ok(second);
    assert.notEqual(first, second);
    render('other', 'aside');
    assert.equal(host.querySelector('aside strong').textContent, 'ready');
    render('missing', 'aside');
    assert.equal(host.textContent, '');
  } finally { app.unmount(); }
});

test('split roles keep independent Markdown nodes through an interleaved batch', () => {
  const app = createRoot(host);
  const ref = createRef();
  try {
    flushSync(() => app.render(h(ChatMaker, { ref, splitOnRoleChange: true })));
    const feed = input => flushSync(() => ref.current.feed(input));
    feed([{id:'m',role:'assistant',content:'**A**'}, {id:'m',role:'tool',content:'**T**'}]);
    const assistant = host.querySelector('[data-role=assistant] strong');
    const tool = host.querySelector('[data-role=tool] strong');
    feed([{id:'m',role:'tool',content:'!'}, {id:'m',role:'assistant',content:'?'}]);
    assert.equal(host.textContent, 'A?T!');
    assert.equal(host.querySelector('[data-role=assistant] strong'), assistant);
    assert.equal(host.querySelector('[data-role=tool] strong'), tool);
  } finally { app.unmount(); }
});
