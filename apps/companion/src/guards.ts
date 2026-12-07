/**
 * The pairing page is served from loopback only, and the two checks below are
 * the whole DNS-rebinding defense: a page on another origin can reach a
 * loopback port, so we refuse any Host or Origin that is not exactly ours.
 * The relay URL is built into the running companion and never read from the
 * link that opened the page.
 */
export function isLoopbackHost(
  hostHeader: string | null,
  port: number,
): boolean {
  if (hostHeader === null) return false;
  return (
    hostHeader === `127.0.0.1:${String(port)}` ||
    hostHeader === `localhost:${String(port)}`
  );
}

export function isSameOrigin(
  originHeader: string | null,
  port: number,
): boolean {
  if (originHeader === null) return false;
  return (
    originHeader === `http://127.0.0.1:${String(port)}` ||
    originHeader === `http://localhost:${String(port)}`
  );
}

export function isJsonContentType(contentType: string | null): boolean {
  if (contentType === null) return false;
  return contentType.split(';')[0]?.trim().toLowerCase() === 'application/json';
}
