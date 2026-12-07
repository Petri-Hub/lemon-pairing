import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  configPath,
  loadConfig,
  saveConfig,
  type CompanionConfig,
} from './config';

const config: CompanionConfig = {
  relayUrl: 'https://relay.example.test',
  token: 't'.repeat(32),
  companionId: 'companion-0001',
  label: 'Roblox With SWE',
  threadId: 'thread-1',
};

describe('companion config', () => {
  it('returns null when nothing is saved', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lemon-pairing-'));
    await expect(loadConfig(join(dir, 'config.json'))).resolves.toBeNull();
  });

  it('round trips through a file with owner-only permissions', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lemon-pairing-'));
    const path = join(dir, 'nested', 'config.json');

    await saveConfig(path, config);

    await expect(loadConfig(path)).resolves.toEqual(config);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readFile(path, 'utf8')).toContain('"threadId": "thread-1"');
  });

  it('uses the home directory override', () => {
    expect(configPath({ LEMON_PAIRING_HOME: '/tmp/pairing' })).toBe(
      '/tmp/pairing/config.json',
    );
  });
});
