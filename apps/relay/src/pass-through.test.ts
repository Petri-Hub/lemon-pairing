import { describe, expect, it } from 'vitest';
import type { RelayFrame } from '@lemon-pairing/protocol';
import { PassThrough } from '../src/pass-through';

function target(id: string) {
  const sent: RelayFrame[] = [];
  return {
    id,
    close: () => undefined,
    send: (frame: RelayFrame) => {
      sent.push(frame);
    },
    sent,
  };
}

const REQUEST = {
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name: 'execute_luau', arguments: { code: 'return 1' } },
} as const;

describe('pass-through', () => {
  it('resolves the call that a companion answered', async () => {
    const passThrough = new PassThrough();
    const studio = target('connection-1');

    const call = passThrough.call(studio, REQUEST);
    const frame = studio.sent[0] as Extract<RelayFrame, { type: 'mcp' }>;

    passThrough.settle('connection-1', frame.requestId, {
      jsonrpc: '2.0',
      id: frame.message.id ?? null,
      result: { content: [{ type: 'text', text: 'ok' }] },
    });

    await expect(call).resolves.toMatchObject({
      result: { content: [{ type: 'text', text: 'ok' }] },
    });
    expect(passThrough.pendingCount).toBe(0);
  });

  it('ignores an answer from another connection (T8)', async () => {
    const passThrough = new PassThrough();
    const studio = target('connection-1');
    const other = target('connection-2');

    const call = passThrough.call(studio, REQUEST);
    const frame = studio.sent[0] as Extract<RelayFrame, { type: 'mcp' }>;

    passThrough.settle('connection-2', frame.requestId, {
      jsonrpc: '2.0',
      id: 2,
      result: { content: [{ type: 'text', text: 'stolen' }] },
    });
    expect(passThrough.pendingCount).toBe(1);

    passThrough.settle('connection-1', frame.requestId, {
      jsonrpc: '2.0',
      id: 3,
      result: { content: [{ type: 'text', text: 'mine' }] },
    });

    await expect(call).resolves.toMatchObject({
      result: { content: [{ type: 'text', text: 'mine' }] },
    });
    expect(other.sent).toHaveLength(0);
  });

  it('rejects a reply that is a request, not a response', async () => {
    const passThrough = new PassThrough();
    const studio = target('connection-1');

    const call = passThrough.call(studio, REQUEST);
    const frame = studio.sent[0] as Extract<RelayFrame, { type: 'mcp' }>;

    passThrough.settle('connection-1', frame.requestId, {
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: {},
    });

    await expect(call).rejects.toThrow('answered with a request');
  });

  it('rejects the call when the companion does not answer', async () => {
    const passThrough = new PassThrough(10);
    const studio = target('connection-1');

    await expect(passThrough.call(studio, REQUEST)).rejects.toThrow(
      'did not answer',
    );
    expect(passThrough.pendingCount).toBe(0);
  });

  it('refuses more calls than one Studio should handle at once', async () => {
    const passThrough = new PassThrough(60_000, 1);
    const studio = target('connection-1');

    const first = passThrough.call(studio, REQUEST);
    await expect(passThrough.call(studio, REQUEST)).rejects.toThrow(
      'in flight',
    );

    const frame = studio.sent[0] as Extract<RelayFrame, { type: 'mcp' }>;
    passThrough.settle('connection-1', frame.requestId, {
      jsonrpc: '2.0',
      id: frame.message.id ?? null,
      result: { content: [{ type: 'text', text: 'ok' }] },
    });
    await expect(first).resolves.toHaveProperty('result');
  });

  it('fails the pending calls of a companion that left', async () => {
    const passThrough = new PassThrough();
    const studio = target('connection-1');
    const other = target('connection-2');

    const failed = passThrough.call(studio, REQUEST);
    const kept = passThrough.call(other, REQUEST);
    expect(passThrough.pendingCount).toBe(2);

    passThrough.failConnection('connection-1', 'the companion disconnected');

    await expect(failed).rejects.toThrow('disconnected');
    expect(passThrough.pendingCount).toBe(1);

    const frame = other.sent[0] as Extract<RelayFrame, { type: 'mcp' }>;
    passThrough.settle('connection-2', frame.requestId, {
      jsonrpc: '2.0',
      id: 2,
      result: { content: [{ type: 'text', text: 'still here' }] },
    });
    await expect(kept).resolves.toMatchObject({
      result: { content: [{ type: 'text', text: 'still here' }] },
    });
  });
});
