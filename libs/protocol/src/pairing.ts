import { z } from 'zod';

/**
 * Characters that cannot be confused with one another in a message that
 * someone copies by hand from Discord into a browser page.
 */
export const PAIRING_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PAIRING_CODE_LENGTH = 8;
export const PAIRING_CODE_TTL_MS = 5 * 60 * 1000;

const PAIRING_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export const pairingCodeSchema = z
  .string()
  .regex(PAIRING_CODE_PATTERN, 'expected a pairing code such as ABCD-EFGH');

/** Renders the eight safe characters as the canonical `XXXX-XXXX` form. */
function formatPairingCode(compact: string): string {
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

/**
 * Accepts what a person actually types: lowercase, missing dash, spaces.
 * Returns the canonical `XXXX-XXXX` form, or null when it cannot be a code.
 */
export function normalizePairingCode(input: string): string | null {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, '');

  if (compact.length !== PAIRING_CODE_LENGTH) return null;
  for (const character of compact) {
    if (!PAIRING_CODE_ALPHABET.includes(character)) return null;
  }

  return formatPairingCode(compact);
}

/**
 * Deterministic on purpose: the caller owns the source of randomness, so the
 * relay and the tests can share this function.
 */
export function generatePairingCode(
  random: (size: number) => Uint8Array,
): string {
  const bytes = random(PAIRING_CODE_LENGTH);
  if (bytes.length < PAIRING_CODE_LENGTH) {
    throw new Error('not enough random bytes for a pairing code');
  }

  // 32 characters divide 256 exactly, so `% 32` keeps every character equally
  // likely instead of biasing the ones early in the alphabet.
  const characters = Array.from(
    bytes.subarray(0, PAIRING_CODE_LENGTH),
    (byte) => PAIRING_CODE_ALPHABET.charAt(byte % PAIRING_CODE_ALPHABET.length),
  );

  return formatPairingCode(characters.join(''));
}

export const tokenPayloadSchema = z.object({
  v: z.literal(1),
  companionId: z.string().min(8).max(64),
  threadId: z.string().min(1).max(128),
  userId: z.string().min(1).max(128),
  label: z.string().min(1).max(80),
  iat: z.number().int().nonnegative(),
});

export type TokenPayload = z.infer<typeof tokenPayloadSchema>;
