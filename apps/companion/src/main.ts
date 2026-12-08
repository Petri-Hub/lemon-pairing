import { randomUUID } from 'node:crypto';
import {
  isToolAllowed,
  type CompanionFrame,
  type RelayFrame,
  type StudioTool,
} from '@lemon-pairing/protocol';
import {
  configPath,
  loadConfig,
  saveConfig,
  type CompanionConfig,
} from './config';
import { startPairingServer, type PairedResult } from './local-server';
import { answerStudioCall } from './mcp-pipe';
import { connectRelay } from './relay-client';
import { startStudioMcp, type StudioMcpClient } from './studio-mcp';

const DEFAULT_PAGE_PORT = 2938;
const RECONNECT_DELAY_MS = 5000;
const PLATFORM = `${process.platform}-${process.arch}`;
const RELAY_URL = (process.env.LEMON_PAIRING_RELAY_URL ?? '').trim();
const LABEL = (
  process.env.LEMON_PAIRING_STUDIO_LABEL ?? 'Roblox Studio'
).trim();
const PATH = configPath();

function pagePort(): number {
  const raw = process.env.LEMON_PAIRING_PAGE_PORT?.trim();
  if (raw === undefined || raw.length === 0) return DEFAULT_PAGE_PORT;

  const port = Number.parseInt(raw, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('LEMON_PAIRING_PAGE_PORT must be a TCP port');
  }
  return port;
}

function studioCommand(): string[] | null {
  const value = process.env.LEMON_PAIRING_STUDIO_MCP?.trim();
  if (value === undefined || value.length === 0) return null;
  return value.split(/\s+/);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pair(): Promise<CompanionConfig> {
  if (RELAY_URL.length === 0) {
    throw new Error('LEMON_PAIRING_RELAY_URL must point at the relay');
  }

  return new Promise((resolve, reject) => {
    const companionId = randomUUID();

    const server = startPairingServer({
      port: pagePort(),
      relayUrl: RELAY_URL,
      label: LABEL,
      companionId,
      onPaired,
    });

    // Hoisted on purpose: the server callback and the signal handler refer to
    // each other, and only one of them ever runs.
    async function onPaired(result: PairedResult): Promise<void> {
      const config: CompanionConfig = {
        relayUrl: RELAY_URL,
        token: result.token,
        companionId: result.companionId,
        label: LABEL,
        threadId: result.threadId,
      };

      await saveConfig(PATH, config);
      // The run loop installs its own handler; this one has done its job.
      process.off('SIGINT', cancel);
      console.info(
        'paired: this Studio now belongs to thread ' + config.threadId,
      );
      resolve(config);
    }

    function cancel(): void {
      server.close();
      reject(new Error('pairing cancelled'));
    }

    console.info(`open ${server.url} and paste the code Lemon sent you`);
    process.once('SIGINT', cancel);
  });
}

function handleRelayFrame(
  frame: RelayFrame,
  send: (frame: CompanionFrame) => void,
  studio: StudioMcpClient | null,
): void {
  switch (frame.type) {
    case 'welcome':
      console.info(
        `relay accepted this companion (connection ${frame.connectionId})`,
      );
      break;
    case 'error':
      console.warn(`relay: ${frame.message}`);
      break;
    case 'mcp':
      void answerStudioCall(frame.message, studio).then((message) => {
        send({ type: 'mcp', requestId: frame.requestId, message });
      });
      break;
    case 'pong':
      break;
  }
}

async function runConnection(
  config: CompanionConfig,
  studio: StudioMcpClient | null,
  tools: readonly StudioTool[],
): Promise<void> {
  await new Promise<void>((resolve) => {
    connectRelay({
      relayUrl: config.relayUrl,
      token: config.token,
      companionId: config.companionId,
      label: config.label,
      platform: PLATFORM,
      tools,
      onFrame: (frame, send) => {
        handleRelayFrame(frame, send, studio);
      },
      onClose: (reason) => {
        console.warn(`relay connection closed: ${reason}`);
        resolve();
      },
    });
  });
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? 'run';

  if (command === 'status') {
    const config = await loadConfig(PATH);
    if (config === null) {
      console.info('not paired');
      return;
    }
    console.info(`config:  ${PATH}`);
    console.info(`relay:   ${config.relayUrl}`);
    console.info(`label:   ${config.label}`);
    console.info(`thread:  ${config.threadId}`);
    console.info('token:   saved in the config file');
    return;
  }

  let config = command === 'pair' ? null : await loadConfig(PATH);
  config ??= await pair();

  const studioArgs = studioCommand();
  const studio = studioArgs === null ? null : startStudioMcp(studioArgs);
  let tools: StudioTool[] = [];
  if (studio === null) {
    console.warn(
      'LEMON_PAIRING_STUDIO_MCP is not set; pairing works but no Studio is attached',
    );
  } else {
    try {
      tools = (await studio.listTools()).filter((tool) =>
        isToolAllowed(tool.name),
      );
      console.info(`Studio MCP reports ${String(tools.length)} allowed tools`);
    } catch (error) {
      console.warn(`could not read the Studio MCP tool list: ${String(error)}`);
    }
  }

  const shutdown = (): void => {
    studio?.close();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  for (;;) {
    await runConnection(config, studio, tools);
    await delay(RECONNECT_DELAY_MS);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
