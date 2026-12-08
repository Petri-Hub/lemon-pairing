import { describe, expect, it } from 'vitest';
import type { JsonRpcResponse } from '@lemon-pairing/protocol';
import { answerStudioCall } from '../src/mcp-pipe';
import type { StudioMcpClient } from '../src/studio-mcp';

function studio(answer?: JsonRpcResponse) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const client: StudioMcpClient = {
    listTools: () => Promise.resolve([]),
    callTool: (name, args) => {
      calls.push({ name, args });
      if (answer === undefined) {
        return Promise.reject(new Error('no answer configured'));
      }
      return Promise.resolve(answer);
    },
    close: () => undefined,
  };

  return { client, calls };
}

const REQUEST = {
  jsonrpc: '2.0',
  id: 'relay-1',
  method: 'tools/call',
  params: { name: 'execute_luau', arguments: { code: 'return 1' } },
} as const;

describe('companion MCP pipe', () => {
  it('forwards an allowlisted tool and keeps the relay id', async () => {
    const fake = studio({
      jsonrpc: '2.0',
      id: 7,
      result: { content: [{ type: 'text', text: 'ok' }] },
    });

    const response = await answerStudioCall(REQUEST, fake.client);

    expect(fake.calls).toEqual([
      { name: 'execute_luau', args: { code: 'return 1' } },
    ]);
    expect(response).toMatchObject({
      id: 'relay-1',
      result: { content: [{ type: 'text', text: 'ok' }] },
    });
  });

  it('refuses a denied tool without touching the Studio (T2)', async () => {
    const fake = studio();

    const response = await answerStudioCall(
      {
        jsonrpc: '2.0',
        id: 'relay-2',
        method: 'tools/call',
        params: { name: 'open_cloud_invoke', arguments: {} },
      },
      fake.client,
    );

    expect(fake.calls).toHaveLength(0);
    expect(response.error?.message).toContain('does not forward');
  });

  it('refuses a tool outside the allowlist', async () => {
    const fake = studio();

    const response = await answerStudioCall(
      {
        jsonrpc: '2.0',
        id: 'relay-3',
        method: 'tools/call',
        params: { name: 'drop_database', arguments: {} },
      },
      fake.client,
    );

    expect(fake.calls).toHaveLength(0);
    expect(response.error?.code).toBe(-32601);
  });

  it('refuses a method other than tools/call', async () => {
    const fake = studio();

    const response = await answerStudioCall(
      { jsonrpc: '2.0', id: 4, method: 'tools/list' },
      fake.client,
    );

    expect(fake.calls).toHaveLength(0);
    expect(response.error?.message).toContain('does not forward tools/list');
  });

  it('refuses call parameters without a tool name', async () => {
    const fake = studio();

    const response = await answerStudioCall(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { arguments: { code: 'return 1' } },
      },
      fake.client,
    );

    expect(fake.calls).toHaveLength(0);
    expect(response.error?.code).toBe(-32601);
  });

  it('answers with an error when no Studio is attached', async () => {
    const response = await answerStudioCall(REQUEST, null);

    expect(response.error?.message).toContain('no Studio is attached');
  });

  it('turns a Studio failure into a JSON-RPC error', async () => {
    const fake = studio();
    fake.client.callTool = () =>
      Promise.reject(new Error('Studio MCP did not answer tools/call in time'));

    const response = await answerStudioCall(REQUEST, fake.client);

    expect(response.error).toMatchObject({
      code: -32603,
      message: 'Studio MCP did not answer tools/call in time',
    });
  });

  it('refuses a response sent where a call belongs', async () => {
    const fake = studio();

    const response = await answerStudioCall(
      { jsonrpc: '2.0', id: 6, result: { content: [] } },
      fake.client,
    );

    expect(fake.calls).toHaveLength(0);
    expect(response.error?.message).toContain('response, not a request');
  });
});
