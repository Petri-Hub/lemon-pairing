import { randomUUID } from 'node:crypto';
import {
  isJsonRpcRequest,
  type JsonRpcMessage,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from '@lemon-pairing/protocol';
import type { ConnectionSink } from './connections';

/** Matches the companion's own Studio timeout, so neither side gives up first. */
export const DEFAULT_CALL_TIMEOUT_MS = 30_000;

type CallTarget = ConnectionSink & { readonly id: string };

interface PendingCall {
  readonly connectionId: string;
  readonly resolve: (response: JsonRpcResponse) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

/**
 * Correlates the MCP calls the relay sends with the replies a companion writes
 * back. A reply only settles a call from the same connection, so a companion
 * cannot answer another thread's call by guessing a request id (threat T8).
 */
export class PassThrough {
  readonly #pending = new Map<string, PendingCall>();
  readonly #timeoutMs: number;

  constructor(timeoutMs = DEFAULT_CALL_TIMEOUT_MS) {
    this.#timeoutMs = timeoutMs;
  }

  call(
    connection: CallTarget,
    message: JsonRpcRequest,
  ): Promise<JsonRpcResponse> {
    const requestId = randomUUID();

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(requestId);
        reject(
          new Error(
            `the companion did not answer in ${String(this.#timeoutMs)} ms`,
          ),
        );
      }, this.#timeoutMs);

      this.#pending.set(requestId, {
        connectionId: connection.id,
        resolve,
        reject,
        timer,
      });
      connection.send({ type: 'mcp', requestId, message });
    });
  }

  settle(
    connectionId: string,
    requestId: string,
    message: JsonRpcMessage,
  ): void {
    const pending = this.#pending.get(requestId);
    if (pending === undefined) return;
    if (pending.connectionId !== connectionId) return;

    this.#pending.delete(requestId);
    clearTimeout(pending.timer);

    if (isJsonRpcRequest(message)) {
      pending.reject(new Error('the companion answered with a request'));
      return;
    }

    pending.resolve(message);
  }

  /** Fails every call waiting on a companion that went away. */
  failConnection(connectionId: string, reason: string): void {
    for (const [requestId, pending] of this.#pending) {
      if (pending.connectionId !== connectionId) continue;

      this.#pending.delete(requestId);
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
  }

  get pendingCount(): number {
    return this.#pending.size;
  }
}
