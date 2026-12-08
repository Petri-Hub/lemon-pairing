import { describe, expect, it } from 'vitest';
import {
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
  parseCompanionFrame,
  parseRelayFrame,
} from '../src/frames';

function hello(tools: unknown[]) {
  return {
    type: 'hello',
    protocol: PROTOCOL_VERSION,
    companionId: 'companion-1',
    label: 'Studio',
    platform: 'linux',
    studio: { connected: true, tools },
  };
}

describe('frames', () => {
  it('accepts a hello frame', () => {
    const parsed = parseCompanionFrame(
      JSON.stringify(hello([{ name: 'screen_capture' }])),
    );

    expect(parsed?.type).toBe('hello');
  });

  it('accepts a hello that carries full tool definitions', () => {
    const parsed = parseCompanionFrame(
      JSON.stringify(
        hello([
          {
            name: 'execute_luau',
            description: 'Run a read-only snippet',
            inputSchema: {
              type: 'object',
              properties: { code: { type: 'string' } },
            },
          },
        ]),
      ),
    );

    expect(parsed).toMatchObject({
      type: 'hello',
      studio: {
        tools: [
          {
            name: 'execute_luau',
            description: 'Run a read-only snippet',
            inputSchema: { properties: { code: { type: 'string' } } },
          },
        ],
      },
    });
  });

  it('drops a hello whose tool has no name', () => {
    const parsed = parseCompanionFrame(
      JSON.stringify(hello([{ description: 'nameless' }])),
    );

    expect(parsed).toBeNull();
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
