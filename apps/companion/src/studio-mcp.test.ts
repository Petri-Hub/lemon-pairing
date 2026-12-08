import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startStudioMcp, type StudioMcpClient } from './studio-mcp';

/**
 * A stand-in for the Studio MCP process. The modes cover the two ways pairing
 * goes wrong: Studio is closed when the companion starts, and Studio dies right
 * after it accepts the connection.
 */
const SCRIPT = `
import { readFileSync, writeFileSync } from 'node:fs';
import readline from 'node:readline';

const mode = process.env.FAKE_STUDIO_MODE ?? 'steady';
const marker = process.env.FAKE_STUDIO_MARKER;

let firstSpawn = true;
if (marker !== undefined) {
  try {
    readFileSync(marker);
    firstSpawn = false;
  } catch {
    firstSpawn = true;
  }
  writeFileSync(marker, 'seen');
}

if (mode === 'fail-init-once' && firstSpawn) {
  process.exit(1);
}

function respond(id, result, after) {
  const line = JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n';
  if (after === undefined) process.stdout.write(line);
  else process.stdout.write(line, after);
}

let calls = 0;
const input = readline.createInterface({ input: process.stdin });

input.on('line', (line) => {
  const message = JSON.parse(line);

  if (message.method === 'initialize') {
    respond(
      message.id,
      {
        protocolVersion: '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'fake-studio', version: '0.0.0' },
      },
      () => {
        if (mode === 'exit-after-initialize' && firstSpawn) process.exit(0);
      },
    );
    return;
  }

  if (message.method === 'tools/list') {
    respond(message.id, {
      tools: [
        {
          name: 'execute_luau',
          description: 'Run a snippet',
          inputSchema: { type: 'object' },
        },
      ],
    });
    return;
  }

  if (message.method === 'tools/call') {
    calls += 1;
    respond(message.id, {
      content: [{ type: 'text', text: 'call ' + calls }],
    });
  }
});
`;

let studio: StudioMcpClient | null = null;

afterEach(() => {
  studio?.close();
  studio = null;
  delete process.env.FAKE_STUDIO_MODE;
  delete process.env.FAKE_STUDIO_MARKER;
});

async function startFake(
  mode: string,
  marker?: string,
): Promise<StudioMcpClient> {
  const directory = await mkdtemp(join(tmpdir(), 'lemon-pairing-fake-'));
  const script = join(directory, 'fake-studio.mjs');
  await writeFile(script, SCRIPT, 'utf8');

  process.env.FAKE_STUDIO_MODE = mode;
  if (marker !== undefined) process.env.FAKE_STUDIO_MARKER = marker;

  studio = startStudioMcp([process.execPath, script]);
  return studio;
}

describe('studio-mcp', () => {
  it('reads the tool list from a healthy Studio', async () => {
    const client = await startFake('steady');

    await expect(client.listTools()).resolves.toMatchObject([
      { name: 'execute_luau' },
    ]);
  });

  it('starts a fresh process after the Studio dies', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'lemon-pairing-marker-'));
    const client = await startFake(
      'exit-after-initialize',
      join(directory, 'marker'),
    );

    await expect(client.listTools()).rejects.toThrow('exited');
    // Nobody restarts the companion: the next request does.
    await expect(client.listTools()).resolves.toMatchObject([
      { name: 'execute_luau' },
    ]);
  });

  it('does not cache a failed initialize', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'lemon-pairing-marker-'));
    const client = await startFake('fail-init-once', join(directory, 'marker'));

    await expect(client.listTools()).rejects.toThrow('exited');
    await expect(client.listTools()).resolves.toMatchObject([
      { name: 'execute_luau' },
    ]);
  });

  it('answers calls without restarting between them', async () => {
    const client = await startFake('steady');

    const first = await client.callTool('execute_luau', { code: 'return 1' });
    const second = await client.callTool('execute_luau', { code: 'return 2' });

    expect(first.result).toMatchObject({
      content: [{ type: 'text', text: 'call 1' }],
    });
    expect(second.result).toMatchObject({
      content: [{ type: 'text', text: 'call 2' }],
    });
  });
});
