import {
  parseRelayFrame,
  PROTOCOL_VERSION,
  type CompanionFrame,
  type RelayFrame,
  type StudioTool,
} from '@lemon-pairing/protocol';

export interface RelayClientOptions {
  readonly relayUrl: string;
  readonly token: string;
  readonly companionId: string;
  readonly label: string;
  readonly platform: string;
  readonly tools: readonly StudioTool[];
  readonly onFrame: (
    frame: RelayFrame,
    send: (frame: CompanionFrame) => void,
  ) => void;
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
  // Bun's WebSocket takes fetch-style options, including the Authorization
  // header; the DOM typings only describe the protocols argument.
  const socket = new WebSocket(relaySocketUrl(options.relayUrl), {
    headers: { Authorization: `Bearer ${options.token}` },
  } as unknown as string[]);

  const send = (frame: CompanionFrame): void => {
    socket.send(JSON.stringify(frame));
  };

  // `error` is usually followed by `close`, so report the first reason once.
  let closeReported = false;
  const reportClose = (reason: string): void => {
    if (closeReported) return;
    closeReported = true;
    options.onClose(reason);
  };

  const hello: CompanionFrame = {
    type: 'hello',
    protocol: PROTOCOL_VERSION,
    companionId: options.companionId,
    label: options.label,
    platform: options.platform,
    studio: { connected: options.tools.length > 0, tools: [...options.tools] },
  };

  socket.addEventListener('open', () => {
    send(hello);
  });

  socket.addEventListener('message', (event) => {
    if (typeof event.data !== 'string') return;

    const frame = parseRelayFrame(event.data);
    if (frame !== null) options.onFrame(frame, send);
  });

  socket.addEventListener('close', (event) => {
    reportClose(
      event.reason.length > 0 ? event.reason : 'relay closed the connection',
    );
  });

  socket.addEventListener('error', () => {
    reportClose('could not reach the relay');
  });

  return {
    close: () => {
      socket.close();
    },
  };
}
