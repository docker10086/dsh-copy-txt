import test from 'node:test';
import assert from 'node:assert/strict';
import { previewPastedAttachment, installPreviewRoute, MAX_PREVIEW_BYTES } from '../preview-host.js';
const text = 'MySQL 中文\r\n  原始缩进\n<code>只显示文本</code>';
const bytes = Buffer.from(text);
const ref = { name: '粘贴的文本 (20261117-133945).txt', attachmentId: 'sha256:' + 'a'.repeat(64), bytes: bytes.length };
const validEvent = { seq: 0, type: 'user/message', surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'file', attachment: ref }] } };
function setup(event = validEvent, stream = async function* () {
  for (const b of bytes) yield Uint8Array.of(b);
}) {
  const calls = { read: 0, lookup: 0 };
  const ctx = {
    sessionQuery: { async readEvent({ sessionId, seq, before, after }, signal) {
      assert.equal(sessionId, 'session-test');
      assert.equal(before + after, 0);
      assert.ok(signal instanceof AbortSignal);
      calls.lookup++;
      return { target: seq === event.seq ? event : undefined };
    } },
    attachments: { readFileStream(actual, signal) {
      calls.read++;
      assert.ok(signal instanceof AbortSignal);
      assert.equal(actual, event.data.content[0].attachment);
      return stream();
    } },
  };
  return { ctx, calls };
}
function request(overrides) {
  return new Request('http://localhost/api/copy-txt-preview?' + new URLSearchParams({ session: 'session-test', seq: '0', id: ref.attachmentId, name: ref.name, ...overrides }));
}

test('uses owner-authenticated connection route, GET only', () => {
  let route;
  installPreviewRoute({ effect: f => f(), connection: { fetch: { register: r => { route = r; } } } });
  assert.deepEqual(route.methods, ['GET']);
  assert.equal(route.path, '/api/copy-txt-preview');
});
test('reads the canonical committed attachment and preserves raw UTF-8 and newlines', async () => {
  const { ctx, calls } = setup();
  const response = await previewPastedAttachment(ctx, request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(await response.text(), text);
  assert.deepEqual(calls, { read: 1, lookup: 1 });
});
test('does not read bytes if committed occurrence, requested ref, or name does not match', async () => {
  for (const overrides of [{ seq: '1' }, { id: 'sha256:' + 'b'.repeat(64) }, { name: '粘贴的文本 (1)(20261117-133945).txt' }]) {
    const { ctx, calls } = setup();
    assert.equal((await previewPastedAttachment(ctx, request(overrides))).status, 404);
    assert.deepEqual(calls, { read: 0, lookup: 1 });
  }
});
test('declines oversized files before reading and avoids partial text on storage failure', async () => {
  const event = structuredClone(validEvent);
  event.data.content[0].attachment.bytes = MAX_PREVIEW_BYTES + 1;
  const big = setup(event);
  assert.equal((await previewPastedAttachment(big.ctx, request())).status, 413);
  assert.equal(big.calls.read, 0);
  const missing = setup(validEvent, async function* () { yield bytes.subarray(0, 2); });
  const response = await previewPastedAttachment(missing.ctx, request());
  assert.equal(response.status, 404);
  assert.equal(await response.text(), '');
});
