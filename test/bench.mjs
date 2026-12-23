// Run "npm run build && node --conditions=browser test/bench.mjs" in a clean checkout.
// Each token gets its own commit so React's automatic batching cannot hide list work.
import { JSDOM } from 'jsdom';
import { strict as assert } from 'node:assert';

const { window } = new JSDOM('<main></main>');
for (const name of ['window', 'document', 'HTMLElement', 'Node', 'Element']) globalThis[name] = window[name];
const { createElement: h, createRef } = await import('react');
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const { ChatMaker, MessageField } = await import('@adsq/chat-maker-react');

const rows = 500, tokens = 100;
const history = Array.from({ length: rows }, (_, i) => ({ id: String(i), content: 'history' }));
const root = createRoot(document.querySelector('main'));
const ref = createRef();
let calls = 0;
function template(message) {
  calls++;
  return message.id === 'live' ? h(MessageField, { message, path: 'content' }) : message.content;
}
flushSync(() => root.render(h(ChatMaker, { ref, initialMessages: history }, template)));
const push = () => flushSync(() => ref.current.feed({ id: 'live', content: 'x' }));
for (let i = 0; i < 10; i++) push();
const samples = [];
calls = 0;
for (let run = 0; run < 5; run++) {
  const start = performance.now();
  for (let i = 0; i < tokens; i++) push();
  samples.push(performance.now() - start);
}
assert.equal(document.querySelector('.chat-message:last-child').textContent, 'x'.repeat(tokens * samples.length + 10));
console.log(JSON.stringify({ rows, tokens, templateCallsPerToken: calls / (tokens * samples.length),
  medianMs: samples.sort((a, b) => a - b)[2], samples }));
root.unmount();
window.close();
