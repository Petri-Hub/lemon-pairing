import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';

const configSchema = z.object({
  relayUrl: z.url(),
  token: z.string().min(16),
  companionId: z.string().min(8).max(64),
  label: z.string().min(1).max(80),
  threadId: z.string().min(1).max(128),
});

export type CompanionConfig = z.infer<typeof configSchema>;

/**
 * The token lives only on this machine. There is no relay-side session, so the
 * file is the pairing: deleting it unpairs, and it is written 0600.
 */
export function configPath(env: NodeJS.ProcessEnv = process.env): string {
  if (
    env.LEMON_PAIRING_HOME !== undefined &&
    env.LEMON_PAIRING_HOME.length > 0
  ) {
    return join(env.LEMON_PAIRING_HOME, 'config.json');
  }

  if (process.platform === 'win32') {
    const appData = env.APPDATA ?? join(homedir(), 'AppData', 'Roaming');
    return join(appData, 'lemon-pairing', 'config.json');
  }

  const configHome = env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
  return join(configHome, 'lemon-pairing', 'config.json');
}

export async function loadConfig(
  path: string,
): Promise<CompanionConfig | null> {
  try {
    const text = await readFile(path, 'utf8');
    // A missing, unreadable or malformed file all mean the same thing: this
    // machine is not paired.
    const parsed = configSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function saveConfig(
  path: string,
  config: CompanionConfig,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, {
    mode: 0o600,
  });
  // writeFile only applies the mode when creating the file.
  await chmod(path, 0o600).catch(() => undefined);
}
