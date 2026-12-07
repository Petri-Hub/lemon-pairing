import { describe, expect, it } from 'vitest';
import { Connections } from '../src/connections';
import { createMcpHandler } from '../src/mcp';

const INITIALIZE = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '0.0.0' },
  },
};

function mcpRequest(body: unknown, sessionId?: string): Request {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (sessionId !== undefined) headers['mcp-session-id'] = sessionId;

  return new Request('http://relay.test/mcp', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

describe('relay MCP surface', () => {
  it('initializes and lists the connection tool', async () => {
    const mcp = createMcpHandler(new Connections());

    const initialized = await mcp.handle(mcpRequest(INITIALIZE));
    expect(initialized.status).toBe(200);

    const sessionId = initialized.headers.get('mcp-session-id');
    expect(sessionId).toBeTruthy();

    const listed = await mcp.handle(
      mcpRequest(
        { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
        sessionId ?? '',
      ),
    );
    const payload = (await listed.json()) as {
      result?: { tools?: { name: string }[] };
    };

    expect(payload.result?.tools?.map((tool) => tool.name)).toContain(
      'list_connections',
    );
  });
});
