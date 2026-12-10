import type { RelayFrame, StudioTool } from '@lemon-pairing/protocol';

export interface ConnectionSink {
  send(frame: RelayFrame): void;
  close(): void;
}

export interface RegisteredCompanion extends ConnectionSink {
  readonly id: string;
  readonly companionId: string;
  readonly label: string;
  readonly threadId: string;
  readonly userId: string;
  readonly platform: string;
  readonly companionVersion?: string;
  readonly tools: readonly StudioTool[];
  readonly connectedAt: number;
}

export const DEFAULT_MAX_COMPANIONS_PER_THREAD = 8;

export class Connections {
  readonly #byId = new Map<string, RegisteredCompanion>();
  readonly #maxPerThread: number;

  constructor(maxPerThread = DEFAULT_MAX_COMPANIONS_PER_THREAD) {
    this.#maxPerThread = maxPerThread;
  }

  /**
   * Refuses a new companion when the thread already has the maximum, so one
   * thread cannot grow unbounded while Lemon works.
   */
  add(companion: RegisteredCompanion): boolean {
    if (this.#byId.has(companion.id)) return false;
    if (this.forThread(companion.threadId).length >= this.#maxPerThread)
      return false;

    this.#byId.set(companion.id, companion);
    return true;
  }

  remove(id: string): void {
    this.#byId.delete(id);
  }

  forThread(threadId: string): RegisteredCompanion[] {
    return [...this.#byId.values()].filter(
      (companion) => companion.threadId === threadId,
    );
  }

  list(): RegisteredCompanion[] {
    return [...this.#byId.values()];
  }

  get size(): number {
    return this.#byId.size;
  }
}
