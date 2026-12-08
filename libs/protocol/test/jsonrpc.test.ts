import { describe, expect, it } from 'vitest';
import {
  isJsonRpcRequest,
  jsonRpcMessageSchema,
  type JsonRpcMessage,
} from '../src/jsonrpc';

function parse(message: unknown): JsonRpcMessage {
  const parsed = jsonRpcMessageSchema.safeParse(message);
  if (!parsed.success) throw new Error('the message did not parse');
  return parsed.data;
}

describe('JSON-RPC messages', () => {
  it('reads a call as a request, not as a response with extra keys', () => {
    const message = parse({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'execute_luau' },
    });

    expect(isJsonRpcRequest(message)).toBe(true);
  });

  it('reads a result as a response', () => {
    const message = parse({
      jsonrpc: '2.0',
      id: 7,
      result: { content: [] },
    });

    expect(isJsonRpcRequest(message)).toBe(false);
  });

  it('reads an error as a response', () => {
    const message = parse({
      jsonrpc: '2.0',
      id: 7,
      error: { code: -32601, message: 'no such method' },
    });

    expect(isJsonRpcRequest(message)).toBe(false);
  });

  it('keeps the method a request arrived with', () => {
    const message = parse({ jsonrpc: '2.0', id: 7, method: 'tools/list' });

    expect(message).toMatchObject({ method: 'tools/list' });
  });
});
