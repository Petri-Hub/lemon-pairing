/**
 * How long a single Studio call may take. The relay and the companion share it
 * so neither side gives up first: a `playtest` script that moves a character
 * across a place can legitimately take the better part of a minute.
 */
export const STUDIO_CALL_TIMEOUT_MS = 60_000;
