/**
 * The pairing page is served from loopback only, and the two checks below are
 * the whole DNS-rebinding defense: a page on another origin can reach a
 * loopback port, so we refuse any Host or Origin that is not exactly ours.
 * The relay URL is built into the running companion and never read from the
 * link that opened the page.
 */

/** The only two Host values the page may be served under. */
function loopbackHosts(port: number): readonly string[] {
  return [`127.0.0.1:${String(port)}`, `localhost:${String(port)}`];
}

export function isLoopbackHost(
  hostHeader: string | null,
  port: number,
): boolean {
  return hostHeader !== null && loopbackHosts(port).includes(hostHeader);
}

export function isSameOrigin(
  originHeader: string | null,
  port: number,
): boolean {
  if (originHeader === null) return false;
  const allowedOrigins = loopbackHosts(port).map((host) => `http://${host}`);
  return allowedOrigins.includes(originHeader);
}

export function isJsonContentType(contentType: string | null): boolean {
  if (contentType === null) return false;
  return contentType.split(';')[0]?.trim().toLowerCase() === 'application/json';
}
