import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  disable as disableAutostart,
  enable as enableAutostart,
  isEnabled as isAutostartEnabled,
} from '@tauri-apps/plugin-autostart';
import {
  check as checkForUpdate,
  type Update,
} from '@tauri-apps/plugin-updater';

export type ThreadConnectionStatus =
  'connected' | 'connecting' | 'reconnecting' | 'paused' | 'error';

export interface ThreadView {
  id: string;
  threadId: string;
  label: string;
  relayUrl: string;
  enabled: boolean;
  pairedAt: string;
  status: ThreadConnectionStatus;
  connectionId: string | null;
  lastError: string | null;
}

export interface StudioView {
  commandDisplay: string;
  autoDetected: boolean;
  online: boolean;
  toolNames: string[];
  lastError: string | null;
}

export interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
}

export interface AppSnapshot {
  version: string;
  relayUrl: string;
  pagePort: number;
  studioMcpOverride: string | null;
  studio: StudioView;
  threads: ThreadView[];
  logs: LogEntry[];
}

export interface MetricsSnapshot {
  appRssMb: number;
  childRssMb: number;
  totalRssMb: number;
  cpuPercent: number;
  uptimeSecs: number;
}

export async function minimizeWindow(): Promise<void> {
  await getCurrentWindow().minimize();
}

export async function closeToTray(): Promise<void> {
  await getCurrentWindow().close();
}

export async function getSnapshot(): Promise<AppSnapshot> {
  return invoke<AppSnapshot>('get_snapshot');
}

export async function getMetrics(): Promise<MetricsSnapshot> {
  return invoke<MetricsSnapshot>('get_metrics');
}

export async function pairWithCode(
  code: string,
  label: string,
): Promise<string> {
  return invoke<string>('pair_with_code', {
    code,
    label: label.trim().length > 0 ? label.trim() : null,
  });
}

export async function toggleThread(
  id: string,
  enabled: boolean,
): Promise<void> {
  await invoke('toggle_thread', { id, enabled });
}

export async function unpairThread(id: string): Promise<void> {
  await invoke('unpair_thread', { id });
}

export async function reconnectAll(): Promise<void> {
  await invoke('reconnect_all');
}

export async function updateSettings(
  relayUrl: string,
  studioMcpOverride: string,
): Promise<void> {
  await invoke('update_settings', {
    relayUrl,
    studioMcpOverride:
      studioMcpOverride.trim().length > 0 ? studioMcpOverride.trim() : null,
  });
}

export async function getDiagnosticsText(): Promise<string> {
  return invoke<string>('get_diagnostics_text');
}

export async function restartApp(): Promise<void> {
  await invoke('restart_app');
}

export async function getAutostart(): Promise<boolean> {
  try {
    return await isAutostartEnabled();
  } catch {
    return false;
  }
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  if (enabled) {
    await enableAutostart();
  } else {
    await disableAutostart();
  }
  return isAutostartEnabled();
}

export async function checkUpdate(): Promise<Update | null> {
  return checkForUpdate();
}

export function onStateChanged(handler: () => void): Promise<UnlistenFn> {
  return listen('state-changed', () => {
    handler();
  });
}

export function onPairingSucceeded(
  handler: (threadId: string) => void,
): Promise<UnlistenFn> {
  return listen<string>('pairing-succeeded', (event) => {
    handler(event.payload);
  });
}
