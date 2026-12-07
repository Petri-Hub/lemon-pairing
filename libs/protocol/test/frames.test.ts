import { describe, expect, it } from 'vitest';
import {
  MAX_FRAME_BYTES,
  parseCompanionFrame,
  parseRelayFrame,
  PROTOCOL_VERSION,
} from '../src/frames';

describe('frames', () => {
  it('accepts a hello frame', () => {
    const parsed = parseCompanionFrame(
      JSON.stringify({
        type: 'hello',
        protocol: PROTOCOL_VERSION,
        companionId: 'companion-1',
        label: 'Studio',
        platform: 'linux',
        studio: { connected: true, tools: ['screen_capture'] },
      }),
    );

    expect(parsed?.type).toBe('hello');
  });

  it('accepts an MCP message inside a frame', () => {
    const parsed = parseRelayFrame(
      JSON.stringify({
        type: 'mcp',
        requestId: 'request-1',
        message: { jsonrpc: '2.0', id: 3, result: { ok: true } },
      }),
    );

    expect(parsed?.type).toBe('mcp');
  });

  it('rejects an unknown frame type', () => {
    expect(parseCompanionFrame(JSON.stringify({ type: 'explode' }))).toBeNull();
  });

  it('rejects malformed JSON and oversized frames', () => {
    expect(parseCompanionFrame('{')).toBeNull();
    expect(parseCompanionFrame('x'.repeat(MAX_FRAME_BYTES + 1))).toBeNull();
  });
});
