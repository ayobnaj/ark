/**
 * @file src/lib/plugins.ts
 * Optional feature toggles persisted in `localStorage` (`ga-plugins-v1`), plus last-backup marker.
 * Both plugins default to `false` so the app stays minimal and strictly offline out of the box.
 * Enabling `metadataApis` only unlocks manual user-triggered lookup — never background requests.
 */
import { PluginState } from '../types';

const PLUGINS_STORAGE_KEY = 'ga-plugins-v1';
const LAST_EXPORT_STORAGE_KEY = 'ga-last-exported-at';

export const DEFAULT_PLUGINS: PluginState = {
  timeEstimates: false,
  metadataApis: false,
};

export interface PluginDefinition {
  id: keyof PluginState;
  name: string;
  description: string;
  detail: string;
}

export const PLUGIN_DEFINITIONS: PluginDefinition[] = [
  {
    id: 'timeEstimates',
    name: 'Time Estimates',
    description:
      'Adds manual Main Story, Main + Extras, and 100% hour estimates to game records, comparison view, detail progress bars, and shortest-first sorting.',
    detail: '100% local & manual',
  },
  {
    id: 'metadataApis',
    name: 'Metadata APIs',
    description:
      'Enables the optional manual Lookup button inside the game form and displays the Free Game APIs directory here. Never sends automatic or background requests.',
    detail: 'Manual lookup only',
  },
];

export function normalizePluginState(raw: unknown): PluginState {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PLUGINS };
  const obj = raw as Record<string, unknown>;
  return {
    timeEstimates: Boolean(obj.timeEstimates),
    metadataApis: Boolean(obj.metadataApis),
  };
}

export function loadPluginState(): PluginState {
  try {
    const raw = localStorage.getItem(PLUGINS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLUGINS };
    return normalizePluginState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PLUGINS };
  }
}

export function savePluginState(state: PluginState): void {
  try {
    localStorage.setItem(PLUGINS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastExportedAt(): string | null {
  try {
    return localStorage.getItem(LAST_EXPORT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveLastExportedAt(iso: string): void {
  try {
    localStorage.setItem(LAST_EXPORT_STORAGE_KEY, iso);
  } catch {
    // Ignore storage errors
  }
}
