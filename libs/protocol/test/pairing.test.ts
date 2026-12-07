import { describe, expect, it } from 'vitest';
import {
  generatePairingCode,
  normalizePairingCode,
  PAIRING_CODE_ALPHABET,
  pairingCodeSchema,
  tokenPayloadSchema,
} from '../src/pairing';

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

describe('normalizePairingCode', () => {
  it('accepts lowercase, spaces and a missing dash', () => {
    expect(normalizePairingCode('abcd efgh')).toBe('ABCD-EFGH');
    expect(normalizePairingCode('ABC-DEFG-H')).toBe('ABCD-EFGH');
  });

  it('rejects ambiguous characters instead of guessing', () => {
    expect(normalizePairingCode('ABCD-EFG0')).toBeNull();
    expect(normalizePairingCode('ABCD-EFGI')).toBeNull();
  });

  it('rejects the wrong length', () => {
    expect(normalizePairingCode('ABCD-EFG')).toBeNull();
    expect(normalizePairingCode('ABCD-EFGHJ')).toBeNull();
  });

  it('returns the form the schema accepts', () => {
    const normalized = normalizePairingCode('abcd-efgh');
    expect(pairingCodeSchema.safeParse(normalized).success).toBe(true);
  });
});

describe('generatePairingCode', () => {
  it('builds a code only from the safe alphabet', () => {
    const code = generatePairingCode(() => bytes(0, 1, 2, 3, 4, 5, 6, 7));
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    for (const character of code.replace('-', '')) {
      expect(PAIRING_CODE_ALPHABET).toContain(character);
    }
  });

  it('refuses a short random source', () => {
    expect(() => generatePairingCode(() => bytes(1, 2, 3))).toThrow();
  });
});

describe('tokenPayloadSchema', () => {
  it('rejects a payload without a thread', () => {
    const result = tokenPayloadSchema.safeParse({
      v: 1,
      companionId: 'companion-1',
      userId: 'user-1',
      label: 'Studio',
      iat: 1,
    });

    expect(result.success).toBe(false);
  });
});
