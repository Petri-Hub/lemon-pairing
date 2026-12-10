import { describe, expect, it, vi } from 'vitest';
import type { RelayFrame, StudioTool } from '@lemon-pairing/protocol';
import { Connections, type RegisteredCompanion } from '../src/connections';
import { createMcpHandler } from '../src/mcp';
import { PassThrough } from '../src/pass-through';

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

const STUDIO_TOOL: StudioTool = {
  name: 'execute_luau',
  description: 'Run a read-only snippet',
  inputSchema: {
    type: 'object',
    properties: { code: { type: 'string' } },
    required: ['code'],
    additionalProperties: false,
  },
};

interface FakeCompanion {
  readonly companion: RegisteredCompanion;
  readonly sent: RelayFrame[];
}

function companion(
  overrides: Partial<RegisteredCompanion> = {},
): FakeCompanion {
  const sent: RelayFrame[] = [];
  const value: RegisteredCompanion = {
    id: 'connection-1',
    companionId: 'companion-1',
    label: 'Fake Studio',
    threadId: 'thread-1',
    userId: 'user-1',
    platform: 'linux-x64',
    tools: [STUDIO_TOOL],
    connectedAt: Date.now(),
    send: (frame) => {
      sent.push(frame);
    },
    close: () => undefined,
    ...overrides,
  };

  return { companion: value, sent };
}

interface McpAnswer {
  result?: {
    capabilities?: {
      tools?: { listChanged?: boolean };
    };
    tools?: {
      name: string;
      title?: string;
      description?: string;
      inputSchema?: Record<string, unknown>;
      outputSchema?: Record<string, unknown>;
      annotations?: Record<string, unknown>;
    }[];
    content?: { type: string; text?: string }[];
    isError?: boolean;
  };
  error?: { code: number; message: string };
}

/** A small MCP client over the handler, so the tests drive the real surface. */
function connect(
  connections: Connections,
  passThrough = new PassThrough(),
  shared?: ReturnType<typeof createMcpHandler>,
) {
  const mcp = shared ?? createMcpHandler(connections, passThrough);
  let sessionId = '';
  let id = 1;

  async function post(body: unknown): Promise<McpAnswer> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    };
    if (sessionId.length > 0) headers['mcp-session-id'] = sessionId;

    const response = await mcp.handle(
      new Request('http://relay.test/mcp', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      }),
    );
    sessionId = response.headers.get('mcp-session-id') ?? sessionId;
    return (await response.json()) as McpAnswer;
  }

  return {
    get session(): string {
      return sessionId;
    },
    async initialize(): Promise<McpAnswer> {
      return post(INITIALIZE);
    },
    async listTools(): Promise<McpAnswer> {
      id += 1;
      return post({ jsonrpc: '2.0', id, method: 'tools/list', params: {} });
    },
    async callTool(
      name: string,
      args: Record<string, unknown>,
    ): Promise<McpAnswer> {
      id += 1;
      return post({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args },
      });
    },
  };
}

function text(answer: McpAnswer): string {
  return answer.result?.content?.[0]?.text ?? '';
}

const BRIDGE = { threadId: 'thread-1', userId: 'user-1' };

describe('relay MCP surface', () => {
  it('initializes with a session id', async () => {
    const client = connect(new Connections());
    const answer = await client.initialize();

    expect(answer.result).toBeDefined();
    expect(answer.result?.capabilities?.tools?.listChanged).toBe(true);
    expect(client.session).not.toBe('');
  });

  it('accepts a second client initializing while the first is open', async () => {
    const connections = new Connections();
    const mcp = createMcpHandler(connections, new PassThrough());
    const first = connect(connections, new PassThrough(), mcp);
    const second = connect(connections, new PassThrough(), mcp);

    await first.initialize();
    const answer = await second.initialize();

    // A relay that restarted its client must not need a restart itself.
    expect(answer.result).toBeDefined();
    expect(second.session).not.toBe('');
    expect(second.session).not.toBe(first.session);
    await expect(second.listTools()).resolves.toHaveProperty('result.tools');
  });

  it('asks a client with an unknown session to initialize again', async () => {
    const mcp = createMcpHandler(new Connections(), new PassThrough());

    const response = await mcp.handle(
      new Request('http://relay.test/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-session-id': 'gone',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/list',
          params: {},
        }),
      }),
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: { message: 'unknown session' },
    });
  });

  it('lists the allowlisted Studio tools with the routing fields', async () => {
    const connections = new Connections();
    connections.add(companion().companion);

    const client = connect(connections);
    await client.initialize();
    const answer = await client.listTools();

    const names = answer.result?.tools?.map((tool) => tool.name) ?? [];
    expect(names).toContain('list_connections');
    expect(names).toContain('execute_luau');
    expect(names).not.toContain('open_cloud_invoke');

    const luau = answer.result?.tools?.find(
      (tool) => tool.name === 'execute_luau',
    );
    const schema = luau?.inputSchema as {
      properties?: Record<string, unknown>;
      required?: string[];
      additionalProperties?: boolean;
    };

    expect(luau?.description).toBe('Run a read-only snippet');
    expect(Object.keys(schema.properties ?? {})).toEqual(
      expect.arrayContaining(['code', '_bridge', '_connection']),
    );
    expect(schema.required).toEqual(['code']);
    expect(schema.additionalProperties).toBe(false);
  });

  it('lists only the connections of the calling thread', async () => {
    const connections = new Connections();
    connections.add(companion({ companionVersion: '0.2.0' }).companion);
    connections.add(
      companion({ id: 'connection-2', threadId: 'thread-2' }).companion,
    );

    const client = connect(connections);
    await client.initialize();
    const answer = await client.callTool('list_connections', {
      _bridge: BRIDGE,
    });

    const listed = JSON.parse(text(answer)) as {
      id: string;
      companionVersion?: string;
      tools: string[];
    }[];
    expect(listed.map((entry) => entry.id)).toEqual(['connection-1']);
    expect(listed[0]?.companionVersion).toBe('0.2.0');
    expect(listed[0]?.tools).toEqual(['execute_luau']);
  });

  it('refuses a Studio call without a bridge (T7)', async () => {
    const connections = new Connections();
    const fake = companion();
    connections.add(fake.companion);

    const client = connect(connections);
    await client.initialize();
    const answer = await client.callTool('execute_luau', { code: 'return 1' });

    expect(answer.result?.isError).toBe(true);
    expect(text(answer)).toContain('needs a paired thread');
    expect(fake.sent).toHaveLength(0);
  });

  it('refuses list_connections without a bridge (T7)', async () => {
    const connections = new Connections();
    connections.add(companion().companion);

    const client = connect(connections);
    await client.initialize();
    const answer = await client.callTool('list_connections', {});

    expect(answer.result?.isError).toBe(true);
    expect(text(answer)).toContain('needs a paired thread');
  });

  it("refuses another thread's Studio (T8)", async () => {
    const connections = new Connections();
    const mine = companion();
    const theirs = companion({ id: 'connection-2', threadId: 'thread-2' });
    connections.add(mine.companion);
    connections.add(theirs.companion);

    const client = connect(connections);
    await client.initialize();
    const answer = await client.callTool('execute_luau', {
      _bridge: BRIDGE,
      _connection: 'connection-2',
      code: 'return 1',
    });

    expect(answer.result?.isError).toBe(true);
    expect(text(answer)).toContain('no Studio with id connection-2');
    expect(mine.sent).toHaveLength(0);
    expect(theirs.sent).toHaveLength(0);
  });

  it('refuses a tool outside the allowlist before forwarding (T2)', async () => {
    const connections = new Connections();
    const fake = companion({
      tools: [{ name: 'open_cloud_invoke' }, STUDIO_TOOL],
    });
    connections.add(fake.companion);

    const client = connect(connections);
    await client.initialize();
    const answer = await client.callTool('open_cloud_invoke', {
      _bridge: BRIDGE,
    });

    expect(answer.result?.isError).toBe(true);
    expect(text(answer)).toContain('does not forward open_cloud_invoke');
    expect(fake.sent).toHaveLength(0);
  });

  it('refuses a tool the chosen Studio does not expose', async () => {
    const connections = new Connections();
    const fake = companion({ tools: [STUDIO_TOOL] });
    connections.add(fake.companion);

    const client = connect(connections);
    await client.initialize();
    const answer = await client.callTool('screen_capture', { _bridge: BRIDGE });

    expect(answer.result?.isError).toBe(true);
    expect(text(answer)).toContain(
      'Fake Studio does not expose screen_capture',
    );
    expect(fake.sent).toHaveLength(0);
  });

  it('forwards the call to the only Studio and returns its result', async () => {
    const connections = new Connections();
    const fake = companion();
    connections.add(fake.companion);
    const passThrough = new PassThrough();

    const client = connect(connections, passThrough);
    await client.initialize();

    const call = client.callTool('execute_luau', {
      _bridge: BRIDGE,
      code: 'return 1',
    });

    await vi.waitFor(() => {
      expect(fake.sent).toHaveLength(1);
    });
    const frame = fake.sent[0] as Extract<RelayFrame, { type: 'mcp' }>;
    expect(frame.message).toMatchObject({
      method: 'tools/call',
      params: {
        name: 'execute_luau',
        arguments: { code: 'return 1' },
      },
    });

    passThrough.settle('connection-1', frame.requestId, {
      jsonrpc: '2.0',
      id: frame.message.id ?? null,
      result: { content: [{ type: 'text', text: 'ok' }] },
    });

    const answer = await call;
    expect(answer.result?.isError).toBeUndefined();
    expect(text(answer)).toBe('ok');
  });

  it('requires _connection when the thread has several Studios', async () => {
    const connections = new Connections();
    const first = companion();
    const second = companion({ id: 'connection-2', label: 'Second Studio' });
    connections.add(first.companion);
    connections.add(second.companion);

    const client = connect(connections);
    await client.initialize();
    const answer = await client.callTool('execute_luau', {
      _bridge: BRIDGE,
      code: 'return 1',
    });

    expect(answer.result?.isError).toBe(true);
    expect(text(answer)).toContain('_connection');
    expect(first.sent).toHaveLength(0);
    expect(second.sent).toHaveLength(0);
  });

  it('routes to the connection named in _connection', async () => {
    const connections = new Connections();
    const first = companion();
    const second = companion({ id: 'connection-2', label: 'Second Studio' });
    connections.add(first.companion);
    connections.add(second.companion);
    const passThrough = new PassThrough();

    const client = connect(connections, passThrough);
    await client.initialize();

    const call = client.callTool('execute_luau', {
      _bridge: BRIDGE,
      _connection: 'connection-2',
      code: 'return 2',
    });

    await vi.waitFor(() => {
      expect(second.sent).toHaveLength(1);
    });
    expect(first.sent).toHaveLength(0);

    const frame = second.sent[0] as Extract<RelayFrame, { type: 'mcp' }>;
    passThrough.settle('connection-2', frame.requestId, {
      jsonrpc: '2.0',
      id: frame.message.id ?? null,
      result: { content: [{ type: 'text', text: 'second' }] },
    });

    expect(text(await call)).toBe('second');
  });

  it('answers with an error when the companion falls silent', async () => {
    const connections = new Connections();
    connections.add(companion().companion);

    const client = connect(connections, new PassThrough(10));
    await client.initialize();
    const answer = await client.callTool('execute_luau', {
      _bridge: BRIDGE,
      code: 'return 1',
    });

    expect(answer.result?.isError).toBe(true);
    expect(text(answer)).toContain('did not answer');
  });

  it('answers with an error when the companion disconnects', async () => {
    const connections = new Connections();
    const fake = companion();
    connections.add(fake.companion);
    const passThrough = new PassThrough();

    const client = connect(connections, passThrough);
    await client.initialize();

    const call = client.callTool('execute_luau', {
      _bridge: BRIDGE,
      code: 'return 1',
    });
    await vi.waitFor(() => {
      expect(fake.sent).toHaveLength(1);
    });

    passThrough.failConnection('connection-1', 'the companion disconnected');
    const answer = await call;

    expect(answer.result?.isError).toBe(true);
    expect(text(answer)).toContain('disconnected');
  });

  it('passes outputSchema and extra tool metadata through untouched', async () => {
    const connections = new Connections();
    connections.add(
      companion({
        tools: [
          {
            ...STUDIO_TOOL,
            title: 'Execute Luau',
            outputSchema: {
              type: 'object',
              properties: { stdout: { type: 'string' } },
            },
            annotations: { openWorldHint: false },
          },
        ],
      }).companion,
    );

    const client = connect(connections);
    await client.initialize();
    const answer = await client.listTools();

    const luau = answer.result?.tools?.find(
      (tool) => tool.name === 'execute_luau',
    );
    expect(luau?.title).toBe('Execute Luau');
    expect(luau?.outputSchema).toEqual({
      type: 'object',
      properties: { stdout: { type: 'string' } },
    });
    expect(luau?.annotations).toEqual({ openWorldHint: false });
  });

  it('notifies live sessions only when the advertised toolset changes', async () => {
    const connections = new Connections();
    const mcp = createMcpHandler(connections, new PassThrough());
    const client = connect(connections, new PassThrough(), mcp);

    await client.initialize();

    const streamResponse = await mcp.handle(
      new Request('http://relay.test/mcp', {
        method: 'GET',
        headers: {
          accept: 'text/event-stream',
          'mcp-session-id': client.session,
        },
      }),
    );
    expect(streamResponse.status).toBe(200);
    const reader = streamResponse.body?.getReader();
    expect(reader).toBeDefined();
    const decoder = new TextDecoder();

    // First Studio adds execute_luau -> notifies
    connections.add(companion().companion);
    await expect(mcp.notifyToolsChanged()).resolves.toBe(true);
    const firstChunk = await reader?.read();
    expect(decoder.decode(firstChunk?.value)).toContain(
      'notifications/tools/list_changed',
    );

    // Second Studio with the exact same tools -> no notification
    connections.add(companion({ id: 'connection-2' }).companion);
    await expect(mcp.notifyToolsChanged()).resolves.toBe(false);

    // Dropping one of the two identical Studios -> no notification
    connections.remove('connection-2');
    await expect(mcp.notifyToolsChanged()).resolves.toBe(false);

    // Dropping the last Studio removes execute_luau -> notifies
    connections.remove('connection-1');
    await expect(mcp.notifyToolsChanged()).resolves.toBe(true);
    const secondChunk = await reader?.read();
    expect(decoder.decode(secondChunk?.value)).toContain(
      'notifications/tools/list_changed',
    );

    await reader?.cancel();
  });
});
