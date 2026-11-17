// Owner-only, session-checked preview of committed pasted text attachments.
export const PREVIEW_PATH = '/api/copy-txt-preview';
export const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;
const pastedName = /^粘贴的文本(?: \(\d+\))?\s*\(\d{8}-\d{6}\)\.txt$/u;

const headers = {
  'content-type': 'text/plain; charset=utf-8',
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "sandbox; default-src 'none'",
};
const reply = (status, text = '') => new Response(text, { status, headers });

export async function previewPastedAttachment(ctx, request) {
  const query = new URL(request.url).searchParams;
  const sessionId = query.get('session') ?? '';
  const rawSeq = query.get('seq') ?? '';
  const seq = Number(rawSeq);
  const id = query.get('id') ?? '';
  const name = query.get('name') ?? '';
  if (!/^[\w.-]{1,200}$/u.test(sessionId) || sessionId === '.' || sessionId === '..' ||
      !/^\d+$/u.test(rawSeq) || !Number.isSafeInteger(seq) ||
      !/^sha256:[a-f0-9]{64}$/u.test(id) || !pastedName.test(name)) return reply(400);

  const { signal } = request;
  try {
    const { target: event } = await ctx.sessionQuery.readEvent({ sessionId, seq, before: 0, after: 0 }, signal);
    if (event?.seq !== seq || event.type !== 'user/message' || event.surfaceOp !== 'append' ||
        event.data?.source?.kind !== 'user' || !Array.isArray(event.data.content)) return reply(404);
    const ref = event.data.content.find(block => block?.type === 'file' &&
      block.attachment?.attachmentId === id && block.attachment.name === name)?.attachment;
    if (!ref || !Number.isSafeInteger(ref.bytes) || ref.bytes < 0) return reply(404);
    if (ref.bytes > MAX_PREVIEW_BYTES) return reply(413);

    const decoder = new TextDecoder('utf-8');
    const text = [];
    let size = 0;
    for await (const chunk of ctx.attachments.readFileStream(ref, signal)) {
      size += chunk.byteLength;
      if (size > ref.bytes || size > MAX_PREVIEW_BYTES) return reply(404);
      text.push(decoder.decode(chunk, { stream: true }));
    }
    if (size !== ref.bytes) return reply(404);
    return reply(200, text.join('') + decoder.decode());
  } catch (error) {
    if (signal.aborted) return reply(499);
    if (error?.code === 'SESSION_QUERY_SESSION_NOT_FOUND' || error?.code === 'SESSION_QUERY_EVENT_NOT_FOUND' ||
        (typeof error?.code === 'string' && error.code.startsWith('ATTACHMENT_'))) return reply(404);
    return reply(500);
  }
}

export function installPreviewRoute(ctx) {
  // Connection's exact routes enforce the Host/Origin fence and owner principal.
  ctx.effect(() => ctx.connection.fetch.register({
    path: PREVIEW_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: request => previewPastedAttachment(ctx, request),
  }), 'dsh-copy-txt: owner-only attachment preview');
}
