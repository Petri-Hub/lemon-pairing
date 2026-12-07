import {
  parseRelayFrame,
  PROTOCOL_VERSION,
  type CompanionFrame,
  type RelayFrame,
} from '@lemon-pairing/protocol';

export interface RelayClientOptions {
  readonly relayUrl: string;
  readonly token: string;
  readonly companionId: string;
  readonly label: string;
  readonly platform: string;
  readonly tools: readonly string[];
  readonly onFrame: (frame: RelayFrame) => void;
  readonly onClose: (reason: string) => void;
}

export function relaySocketUrl(relayUrl: string): string {
  const url = new URL(relayUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws';
  url.search = '';
  url.hash = '';
  return url.toString();
}

export function connectRelay(options: RelayClientOptions): {
  close: () => void;
} {
  const socket = new WebSocket(relaySocketUrl(options.relayUrl), {
    headers: { Authorization: `Bearer ${options.token}` },
  } as unknown as string[]);

  const hello: CompanionFrame = {
    type: 'hello',
    protocol: PROTOCOL_VERSION,
    companionId: options.companionId,
    label: options.label,
    platform: options.platform,
    studio: { connected: options.tools.length > 0, tools: [...options.tools] },
  };

  socket.addEventListener('open', () => {
    socket.send(JSON.stringify(hello));
  });

  socket.addEventListener('message', (event) => {
    if (typeof event.data !== 'string') return;

    const frame = parseRelayFrame(event.data);
    if (frame !== null) options.onFrame(frame);
  });

  socket.addEventListener('close', (event) => {
    options.onClose(
      event.reason.length > 0 ? event.reason : 'relay closed the connection',
    );
  });

  socket.addEventListener('error', () => {
    options.onClose('could not reach the relay');
  });

  return {
    close: () => {
      socket.close();
    },
  };
}
