import { describe, expect, it } from 'vitest';
import { PairingCodes } from '../src/pairing-codes';

function fixedRandom(byte: number): (size: number) => Uint8Array {
  return (size) => new Uint8Array(size).fill(byte);
}

describe('PairingCodes', () => {
  it('issues a code bound to a thread and user', () => {
    const codes = new PairingCodes({ random: fixedRandom(3), now: () => 1000 });
    const pending = codes.issue('thread-1', 'user-1');

    expect(pending.code).toBe('DDDD-DDDD');
    expect(pending.threadId).toBe('thread-1');
    expect(pending.userId).toBe('user-1');
    expect(pending.expiresAt).toBe(1000 + 5 * 60 * 1000);
  });

  it('claims a code exactly once', () => {
    const codes = new PairingCodes({ random: fixedRandom(5) });
    const pending = codes.issue('thread-1', 'user-1');

    expect(codes.claim(pending.code)?.threadId).toBe('thread-1');
    expect(codes.claim(pending.code)).toBeNull();
  });

  it('expires a code and prunes it', () => {
    let now = 1000;
    const codes = new PairingCodes({ random: fixedRandom(7), now: () => now });
    const pending = codes.issue('thread-1', 'user-1');

    now += 5 * 60 * 1000 + 1;
    expect(codes.claim(pending.code)).toBeNull();
    expect(codes.size).toBe(0);
  });
});
