import { randomUUID } from 'node:crypto';
import {
  isJsonRpcRequest,
  STUDIO_CALL_TIMEOUT_MS,
  type JsonRpcMessage,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from '@lemon-pairing/protocol';
import type { ConnectionSink } from './connections';

/**
 * A single Studio can only work on so much at once. The cap keeps a looping
 * model from piling up calls, timers and Studio work until the 60 s timeout.
 */
export const DEFAULT_MAX_PENDING = 16;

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
  readonly #maxPending: number;

  constructor(
    timeoutMs = STUDIO_CALL_TIMEOUT_MS,
    maxPending = DEFAULT_MAX_PENDING,
  ) {
    this.#timeoutMs = timeoutMs;
    this.#maxPending = maxPending;
  }

  #countFor(connectionId: string): number {
    let count = 0;
    for (const pending of this.#pending.values()) {
      if (pending.connectionId === connectionId) count += 1;
    }
    return count;
  }

  call(
    connection: CallTarget,
    message: JsonRpcRequest,
  ): Promise<JsonRpcResponse> {
    if (this.#countFor(connection.id) >= this.#maxPending) {
      return Promise.reject(
        new Error(
          `this Studio already has ${String(this.#maxPending)} calls in flight; wait for one to finish`,
        ),
      );
    }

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
