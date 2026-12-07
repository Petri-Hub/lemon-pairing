/**
 * A stand-in for the Roblox Studio MCP, so the relay, the companion, and CI can
 * run end to end without Studio. It speaks the subset the companion uses and
 * returns one deliberately large reply to exercise the frame cap.
 */
import { createInterface } from 'node:readline';

const PROTOCOL_VERSION = '2025-06-18';
const LARGE_REPLY_BYTES = 3 * 1024 * 1024;

const TOOLS = [
  {
    name: 'list_roblox_studios',
    description: 'List connected studios',
    inputSchema: {},
  },
  {
    name: 'get_studio_state',
    description: 'Read the studio state',
    inputSchema: {},
  },
  {
    name: 'start_stop_play',
    description: 'Start or stop play',
    inputSchema: {},
  },
  {
    name: 'screen_capture',
    description: 'Capture the viewport',
    inputSchema: {},
  },
  {
    name: 'get_console_output',
    description: 'Read the console',
    inputSchema: {},
  },
  {
    name: 'execute_luau',
    description: 'Run a read-only snippet',
    inputSchema: {},
  },
  {
    name: 'open_cloud_invoke',
    description: 'Dangerous cloud operation',
    inputSchema: {},
  },
];

function reply(id: unknown, result: unknown): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
}

function fail(id: unknown, code: number, message: string): void {
  process.stdout.write(
    `${JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } })}\n`,
  );
}

function callTool(name: string, args: Record<string, unknown>): unknown {
  switch (name) {
    case 'list_roblox_studios':
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify([
              {
                name: 'Fake Studio',
                placeId: 1,
                universeId: 2,
                mode: 'Edit',
                persisted: true,
              },
            ]),
          },
        ],
      };
    case 'screen_capture':
      return {
        content: [
          {
            type: 'image',
            mimeType: 'image/jpeg',
            data: 'A'.repeat(LARGE_REPLY_BYTES),
          },
        ],
      };
    case 'open_cloud_invoke':
      return {
        isError: true,
        content: [{ type: 'text', text: 'the fake refuses cloud operations' }],
      };
    default:
      return {
        content: [{ type: 'text', text: JSON.stringify({ tool: name, args }) }],
      };
  }
}

interface Incoming {
  id?: unknown;
  method?: string;
  params?: { name?: unknown; arguments?: unknown };
}

const lines = createInterface({ input: process.stdin });

lines.on('line', (line) => {
  if (line.trim().length === 0) return;

  let message: Incoming;
  try {
    message = JSON.parse(line) as Incoming;
  } catch {
    return;
  }

  if (message.method === undefined) return;
  if (message.id === undefined) return; // notification

  switch (message.method) {
    case 'initialize':
      reply(message.id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'fake-studio-mcp', version: '0.1.0' },
      });
      break;
    case 'tools/list':
      reply(message.id, { tools: TOOLS });
      break;
    case 'tools/call': {
      const name =
        typeof message.params?.name === 'string' ? message.params.name : '';
      if (!TOOLS.some((tool) => tool.name === name)) {
        fail(message.id, -32602, `unknown tool: ${name}`);
        break;
      }
      const args =
        message.params?.arguments !== null &&
        typeof message.params?.arguments === 'object'
          ? (message.params.arguments as Record<string, unknown>)
          : {};
      reply(message.id, callTool(name, args));
      break;
    }
    default:
      fail(message.id, -32601, 'method not found');
  }
});
