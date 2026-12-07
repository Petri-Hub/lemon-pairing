import { describe, expect, it } from 'vitest';
import { isJsonContentType, isLoopbackHost, isSameOrigin } from './guards';

describe('loopback guards', () => {
  it('accepts only loopback hosts on the exact page port', () => {
    expect(isLoopbackHost('127.0.0.1:2938', 2938)).toBe(true);
    expect(isLoopbackHost('localhost:2938', 2938)).toBe(true);
    expect(isLoopbackHost('127.0.0.1:2939', 2938)).toBe(false);
    expect(isLoopbackHost('evil.example:2938', 2938)).toBe(false);
    expect(isLoopbackHost(null, 2938)).toBe(false);
  });

  it('accepts only the page origin', () => {
    expect(isSameOrigin('http://127.0.0.1:2938', 2938)).toBe(true);
    expect(isSameOrigin('http://localhost:2938', 2938)).toBe(true);
    expect(isSameOrigin('https://127.0.0.1:2938', 2938)).toBe(false);
    expect(isSameOrigin('http://127.0.0.1:2938.evil.example', 2938)).toBe(
      false,
    );
    expect(isSameOrigin(null, 2938)).toBe(false);
  });

  it('accepts JSON with parameters', () => {
    expect(isJsonContentType('application/json; charset=utf-8')).toBe(true);
    expect(isJsonContentType('text/plain')).toBe(false);
    expect(isJsonContentType(null)).toBe(false);
  });
});
