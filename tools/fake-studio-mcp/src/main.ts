/**
 * A stand-in for the Roblox Studio MCP, so the relay, the companion, and CI can
 * run end to end without Studio. It speaks the subset the companion uses and
 * returns one deliberately large reply to exercise the frame cap.
 */
import { createInterface } from 'node:readline';

/** MCP's own protocol version; unrelated to the pairing PROTOCOL_VERSION. */
const MCP_PROTOCOL_VERSION = '2025-06-18';
const LARGE_REPLY_BYTES = 3 * 1024 * 1024;

function tool(
  name: string,
  description: string,
  inputSchema: Record<string, unknown> = {},
) {
  return { name, description, inputSchema };
}

const TOOLS = [
  tool('list_roblox_studios', 'List connected studios'),
  tool('get_studio_state', 'Read the studio state'),
  tool('start_stop_play', 'Start or stop play'),
  tool('screen_capture', 'Capture the viewport'),
  tool('get_console_output', 'Read the console'),
  tool('execute_luau', 'Run a read-only snippet', {
    type: 'object',
    properties: { code: { type: 'string' } },
    required: ['code'],
    additionalProperties: false,
  }),
  tool('open_cloud_invoke', 'Dangerous cloud operation'),
];

function writeMessage(message: unknown): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function reply(id: unknown, result: unknown): void {
  writeMessage({ jsonrpc: '2.0', id, result });
}

function fail(id: unknown, code: number, message: string): void {
  writeMessage({ jsonrpc: '2.0', id, error: { code, message } });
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

interface IncomingMessage {
  id?: unknown;
  method?: string;
  params?: { name?: unknown; arguments?: unknown };
}

/** MCP clients may omit `arguments`; only an object can be forwarded. */
function toolArguments(
  params: IncomingMessage['params'],
): Record<string, unknown> {
  const args = params?.arguments;
  if (args === null || typeof args !== 'object') return {};
  return args as Record<string, unknown>;
}

const lines = createInterface({ input: process.stdin });

lines.on('line', (line) => {
  if (line.trim().length === 0) return;

  let message: IncomingMessage;
  try {
    message = JSON.parse(line) as IncomingMessage;
  } catch {
    return;
  }

  if (message.method === undefined) return;
  if (message.id === undefined) return; // notification

  switch (message.method) {
    case 'initialize':
      reply(message.id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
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
      reply(message.id, callTool(name, toolArguments(message.params)));
      break;
    }
    default:
      fail(message.id, -32601, 'method not found');
  }
});
