import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import {
  jsonRpcMessageSchema,
  studioToolSchema,
  STUDIO_CALL_TIMEOUT_MS,
  type JsonRpcResponse,
  type StudioTool,
} from '@lemon-pairing/protocol';

/** Keep only the newest stderr output for the exit error. */
const STDERR_TAIL_MAX_CHARS = 2000;
/** The MCP revision, unrelated to the pairing protocol version. */
const MCP_PROTOCOL_VERSION = '2025-06-18';

interface PendingRequest {
  readonly resolve: (response: JsonRpcResponse) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export interface StudioMcpClient {
  listTools(): Promise<StudioTool[]>;
  callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<JsonRpcResponse>;
  close(): void;
}

/**
 * The companion never speaks Roblox. It spawns the Studio MCP process the user
 * already trusts and moves JSON-RPC between it and the relay, so new Studio MCP
 * tools need no companion change, only an allowlist entry.
 *
 * The process is supervised, not started once: Studio may be closed when the
 * person pairs and opened half an hour later, and it may crash while a call is
 * in flight. Either way the next request starts a fresh process and
 * initializes it again, so nobody has to restart the companion.
 */
export function startStudioMcp(command: readonly string[]): StudioMcpClient {
  const [bin, ...args] = command;
  if (bin === undefined || bin.length === 0) {
    throw new Error('the Studio MCP command is empty');
  }
  const program: string = bin;
  const argv: string[] = args;

  const pending = new Map<number, PendingRequest>();
  let nextId = 1;
  let child: ChildProcessWithoutNullStreams | null = null;
  let ready: Promise<void> | null = null;

  function failPending(error: Error): void {
    for (const [id, waiter] of pending) {
      pending.delete(id);
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
  }

  function forget(started: ChildProcessWithoutNullStreams): void {
    if (child !== started) return;
    child = null;
    // An initialize promise belongs to the process that just went away; the
    // next call has to negotiate with a new one.
    ready = null;
  }

  function write(
    active: ChildProcessWithoutNullStreams,
    message: unknown,
  ): void {
    active.stdin.write(`${JSON.stringify(message)}\n`);
  }

  function request(
    active: ChildProcessWithoutNullStreams,
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<JsonRpcResponse> {
    const id = nextId;
    nextId += 1;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Studio MCP did not answer ${method} in time`));
      }, STUDIO_CALL_TIMEOUT_MS);

      pending.set(id, { resolve, reject, timer });
      try {
        write(active, { jsonrpc: '2.0', id, method, params });
      } catch (error) {
        // A pipe that closed between the check and the write is a normal race;
        // the exit handler fails whatever else is in flight.
        clearTimeout(timer);
        pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  function handleLine(
    from: ChildProcessWithoutNullStreams,
    line: string,
  ): void {
    if (child !== from) return;

    let decoded: unknown;
    try {
      decoded = JSON.parse(line);
    } catch {
      return;
    }

    const parsed = jsonRpcMessageSchema.safeParse(decoded);
    if (!parsed.success || 'method' in parsed.data) return;

    const { id } = parsed.data;
    if (typeof id !== 'number') return;

    const waiter = pending.get(id);
    if (waiter === undefined) return;

    pending.delete(id);
    clearTimeout(waiter.timer);
    waiter.resolve(parsed.data);
  }

  function start(): ChildProcessWithoutNullStreams {
    const started: ChildProcessWithoutNullStreams = spawn(program, argv, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });

    let buffer = '';
    let stderrTail = '';

    started.stderr.setEncoding('utf8');
    started.stderr.on('data', (chunk: string) => {
      stderrTail = `${stderrTail}${chunk}`.slice(-STDERR_TAIL_MAX_CHARS);
    });

    started.stdout.setEncoding('utf8');
    started.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line.length > 0) handleLine(started, line);
        newline = buffer.indexOf('\n');
      }
    });

    // Writing to a process that just exited is a race, not a failure of the
    // companion: let the exit handler explain it and keep the process alive.
    started.stdin.on('error', () => undefined);

    started.on('error', (error) => {
      forget(started);
      failPending(new Error(`Studio MCP failed: ${error.message}`));
    });

    started.on('exit', (code) => {
      if (child !== started) return;

      const detail = stderrTail.trim();
      forget(started);
      failPending(
        new Error(
          `Studio MCP exited with code ${String(code)}${detail.length > 0 ? `: ${detail}` : ''}`,
        ),
      );
    });

    child = started;
    return started;
  }

  async function initialize(
    active: ChildProcessWithoutNullStreams,
  ): Promise<void> {
    const response = await request(active, 'initialize', {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'lemon-pairing-companion', version: '0.1.0' },
    });
    if (response.error !== undefined) {
      throw new Error(
        `Studio MCP refused initialize: ${response.error.message}`,
      );
    }

    write(active, { jsonrpc: '2.0', method: 'notifications/initialized' });
  }

  async function ensureReady(): Promise<ChildProcessWithoutNullStreams> {
    if (ready !== null) {
      try {
        await ready;
      } catch {
        ready = null;
      }
    }

    if (ready === null) {
      const active = child ?? start();
      const attempt = initialize(active);
      ready = attempt;
      try {
        await attempt;
      } catch (error) {
        if (ready === attempt) ready = null;
        throw error;
      }
    }

    if (child === null) {
      throw new Error('the Studio MCP process is not running');
    }
    return child;
  }

  return {
    async listTools(): Promise<StudioTool[]> {
      const active = await ensureReady();
      const response = await request(active, 'tools/list');
      if (response.error !== undefined) {
        throw new Error(
          `Studio MCP refused tools/list: ${response.error.message}`,
        );
      }

      const result = response.result as { tools?: unknown[] } | undefined;
      return (result?.tools ?? []).flatMap((tool) => {
        const parsed = studioToolSchema.safeParse(tool);
        return parsed.success ? [parsed.data] : [];
      });
    },

    async callTool(
      name: string,
      args: Record<string, unknown>,
    ): Promise<JsonRpcResponse> {
      const active = await ensureReady();
      return request(active, 'tools/call', { name, arguments: args });
    },

    close(): void {
      const active = child;
      if (active !== null) forget(active);
      active?.kill();
      failPending(new Error('companion is shutting down'));
    },
  };
}
