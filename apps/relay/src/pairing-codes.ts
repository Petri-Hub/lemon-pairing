import { randomBytes } from 'node:crypto';
import {
  generatePairingCode,
  PAIRING_CODE_TTL_MS,
} from '@lemon-pairing/protocol';

export interface PendingPairing {
  readonly code: string;
  readonly threadId: string;
  readonly userId: string;
  readonly expiresAt: number;
}

export interface PairingCodesOptions {
  readonly ttlMs?: number;
  readonly now?: () => number;
  readonly random?: (size: number) => Uint8Array;
}

export class PairingCodes {
  readonly #ttlMs: number;
  readonly #now: () => number;
  readonly #random: (size: number) => Uint8Array;
  readonly #codes = new Map<string, PendingPairing>();

  constructor(options: PairingCodesOptions = {}) {
    this.#ttlMs = options.ttlMs ?? PAIRING_CODE_TTL_MS;
    this.#now = options.now ?? Date.now;
    this.#random = options.random ?? randomBytes;
  }

  issue(threadId: string, userId: string): PendingPairing {
    this.prune();

    const code = generatePairingCode(this.#random);
    const pending: PendingPairing = {
      code,
      threadId,
      userId,
      expiresAt: this.#now() + this.#ttlMs,
    };

    this.#codes.set(code, pending);
    return pending;
  }

  /** Single use: a successful claim removes the code before returning it. */
  claim(code: string): PendingPairing | null {
    this.prune();

    const pending = this.#codes.get(code);
    if (pending === undefined) return null;

    this.#codes.delete(code);
    return pending;
  }

  get size(): number {
    return this.#codes.size;
  }

  prune(): void {
    const now = this.#now();
    for (const [code, pending] of this.#codes) {
      if (pending.expiresAt <= now) this.#codes.delete(code);
    }
  }
}
