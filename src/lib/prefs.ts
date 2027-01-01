/**
 * @file src/lib/prefs.ts
 * Local-only preferences for Color Mode (dark/light), unified Themes (each with
 * dark & light base palettes), non-secret API endpoint settings, and per-user
 * Cloud Sync folder preferences (stored in `localStorage`).
 * Never stores API keys, OAuth tokens, or client secrets in the browser.
 */

export type ColorMode = 'dark' | 'light';
export type ThemeId = 'default' | 'ocean' | 'forest' | 'sunset' | 'rose';
export type CornerStyle = 'sharp' | 'rounded' | 'soft';

export interface DisplayPrefs {
  colorMode: ColorMode;
  theme: ThemeId;
  cornerStyle: CornerStyle;
  reducedMotion: boolean;
  showCardMeta: boolean;
  showCardScore: boolean;
}

export interface ThemePalette {
  base: string;
  sidebar: string;
  surface: string;
  elevated: string;
  hover: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderSubtle: string;
  borderStrong: string;
  accent: string;
  accentEnd: string;
  accentSoft: string;
}

export const THEME_PRESETS: Record<
  ThemeId,
  { label: string; dark: ThemePalette; light: ThemePalette }
> = {
  default: {
    label: 'Obsidian',
    dark: {
      base: '#090B0E',
      sidebar: '#0B0D11',
      surface: '#111419',
      elevated: '#171B22',
      hover: '#1F252F',
      textPrimary: '#F2F5F8',
      textSecondary: '#9EA8B5',
      textMuted: '#687382',
      borderSubtle: 'rgba(255, 255, 255, 0.08)',
      borderStrong: 'rgba(255, 255, 255, 0.16)',
      accent: '#3B93FF',
      accentEnd: '#2478EC',
      accentSoft: 'rgba(59, 147, 255, 0.16)',
    },
    light: {
      base: '#F3F5F8',
      sidebar: '#E9EDF3',
      surface: '#FFFFFF',
      elevated: '#F0F3F7',
      hover: '#E4E9F1',
      textPrimary: '#111827',
      textSecondary: '#4B5563',
      textMuted: '#6B7280',
      borderSubtle: 'rgba(15, 23, 42, 0.10)',
      borderStrong: 'rgba(15, 23, 42, 0.18)',
      accent: '#2563EB',
      accentEnd: '#1D4ED8',
      accentSoft: 'rgba(37, 99, 235, 0.14)',
    },
  },
  ocean: {
    label: 'Ocean',
    dark: {
      base: '#070E17',
      sidebar: '#09121E',
      surface: '#0F1B2B',
      elevated: '#152438',
      hover: '#1D314B',
      textPrimary: '#F0F7FF',
      textSecondary: '#9BB4CC',
      textMuted: '#66819D',
      borderSubtle: 'rgba(148, 197, 255, 0.11)',
      borderStrong: 'rgba(148, 197, 255, 0.22)',
      accent: '#38BDF8',
      accentEnd: '#0284C7',
      accentSoft: 'rgba(56, 189, 248, 0.16)',
    },
    light: {
      base: '#EFF6FB',
      sidebar: '#E3EFF8',
      surface: '#FFFFFF',
      elevated: '#EBF4FA',
      hover: '#DDEBF5',
      textPrimary: '#0C1F33',
      textSecondary: '#3E5A75',
      textMuted: '#5D7A96',
      borderSubtle: 'rgba(12, 31, 51, 0.10)',
      borderStrong: 'rgba(12, 31, 51, 0.18)',
      accent: '#0284C7',
      accentEnd: '#0369A1',
      accentSoft: 'rgba(2, 132, 199, 0.14)',
    },
  },
  forest: {
    label: 'Forest',
    dark: {
      base: '#08100D',
      sidebar: '#0B1511',
      surface: '#101E19',
      elevated: '#172922',
      hover: '#20382F',
      textPrimary: '#F0F7F4',
      textSecondary: '#9BB8AC',
      textMuted: '#648377',
      borderSubtle: 'rgba(134, 239, 172, 0.10)',
      borderStrong: 'rgba(134, 239, 172, 0.20)',
      accent: '#34C77B',
      accentEnd: '#1F9E5D',
      accentSoft: 'rgba(52, 199, 123, 0.16)',
    },
    light: {
      base: '#F1F6F3',
      sidebar: '#E5EFE9',
      surface: '#FFFFFF',
      elevated: '#ECF3EF',
      hover: '#DFEAE3',
      textPrimary: '#11221B',
      textSecondary: '#3F5D51',
      textMuted: '#5F7E72',
      borderSubtle: 'rgba(17, 34, 27, 0.10)',
      borderStrong: 'rgba(17, 34, 27, 0.18)',
      accent: '#16A34A',
      accentEnd: '#15803D',
      accentSoft: 'rgba(22, 163, 74, 0.14)',
    },
  },
  sunset: {
    label: 'Sunset',
    dark: {
      base: '#120E0B',
      sidebar: '#17120E',
      surface: '#1E1813',
      elevated: '#27201A',
      hover: '#332922',
      textPrimary: '#FAF4EF',
      textSecondary: '#C2B1A3',
      textMuted: '#8B796B',
      borderSubtle: 'rgba(253, 186, 116, 0.10)',
      borderStrong: 'rgba(253, 186, 116, 0.20)',
      accent: '#F59E0B',
      accentEnd: '#D97706',
      accentSoft: 'rgba(245, 158, 11, 0.16)',
    },
    light: {
      base: '#FBF6F1',
      sidebar: '#F2EAE1',
      surface: '#FFFFFF',
      elevated: '#F7F0E8',
      hover: '#EDE3D7',
      textPrimary: '#241A12',
      textSecondary: '#634E3D',
      textMuted: '#826C5B',
      borderSubtle: 'rgba(36, 26, 18, 0.10)',
      borderStrong: 'rgba(36, 26, 18, 0.18)',
      accent: '#D97706',
      accentEnd: '#B45309',
      accentSoft: 'rgba(217, 119, 6, 0.14)',
    },
  },
  rose: {
    label: 'Rose',
    dark: {
      base: '#110C10',
      sidebar: '#160F15',
      surface: '#1D151C',
      elevated: '#271C25',
      hover: '#332530',
      textPrimary: '#FAF2F6',
      textSecondary: '#C1A8B6',
      textMuted: '#8A707F',
      borderSubtle: 'rgba(251, 113, 133, 0.11)',
      borderStrong: 'rgba(251, 113, 133, 0.22)',
      accent: '#F43F5E',
      accentEnd: '#E11D48',
      accentSoft: 'rgba(244, 63, 94, 0.16)',
    },
    light: {
      base: '#FAF3F6',
      sidebar: '#F2E7EC',
      surface: '#FFFFFF',
      elevated: '#F7EDF2',
      hover: '#EFE0E7',
      textPrimary: '#25141C',
      textSecondary: '#634452',
      textMuted: '#826371',
      borderSubtle: 'rgba(37, 20, 28, 0.10)',
      borderStrong: 'rgba(37, 20, 28, 0.18)',
      accent: '#E11D48',
      accentEnd: '#BE123C',
      accentSoft: 'rgba(225, 29, 72, 0.14)',
    },
  },
};

export const CORNER_PRESETS: Record<CornerStyle, { label: string; radius: string }> = {
  sharp: { label: 'Sharp', radius: '4px' },
  rounded: { label: 'Rounded', radius: '12px' },
  soft: { label: 'Soft', radius: '18px' },
};

const DISPLAY_PREFS_KEY = 'ga-display-prefs-v1';

export const DEFAULT_DISPLAY_PREFS: DisplayPrefs = {
  colorMode: 'dark',
  theme: 'default',
  cornerStyle: 'rounded',
  reducedMotion: false,
  showCardMeta: true,
  showCardScore: true,
};

export function loadDisplayPrefs(): DisplayPrefs {
  try {
    const raw = localStorage.getItem(DISPLAY_PREFS_KEY);
    if (!raw) return DEFAULT_DISPLAY_PREFS;
    const p = JSON.parse(raw) as Partial<DisplayPrefs>;
    return {
      colorMode: p.colorMode === 'light' ? 'light' : 'dark',
      theme: p.theme && p.theme in THEME_PRESETS ? p.theme : 'default',
      cornerStyle: p.cornerStyle && p.cornerStyle in CORNER_PRESETS ? p.cornerStyle : 'rounded',
      reducedMotion: Boolean(p.reducedMotion),
      showCardMeta: p.showCardMeta !== false,
      showCardScore: p.showCardScore !== false,
    };
  } catch {
    return DEFAULT_DISPLAY_PREFS;
  }
}

export function saveDisplayPrefs(prefs: DisplayPrefs): void {
  try {
    localStorage.setItem(DISPLAY_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function applyDisplayPrefs(prefs: DisplayPrefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const palette = THEME_PRESETS[prefs.theme][prefs.colorMode];
  const corner = CORNER_PRESETS[prefs.cornerStyle];

  root.dataset.colorMode = prefs.colorMode;
  root.dataset.theme = prefs.theme;
  root.style.colorScheme = prefs.colorMode;

  root.style.setProperty('--bg-base', palette.base);
  root.style.setProperty('--bg-sidebar', palette.sidebar);
  root.style.setProperty('--bg-surface', palette.surface);
  root.style.setProperty('--bg-elevated', palette.elevated);
  root.style.setProperty('--bg-hover', palette.hover);
  root.style.setProperty('--text-primary', palette.textPrimary);
  root.style.setProperty('--text-secondary', palette.textSecondary);
  root.style.setProperty('--text-muted', palette.textMuted);
  root.style.setProperty('--border-subtle', palette.borderSubtle);
  root.style.setProperty('--border-strong', palette.borderStrong);
  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent-end', palette.accentEnd);
  root.style.setProperty('--accent-soft', palette.accentSoft);
  root.style.setProperty('--card-radius', corner.radius);

  if (prefs.reducedMotion) {
    root.dataset.reducedMotion = 'true';
  } else {
    delete root.dataset.reducedMotion;
  }

  if (prefs.showCardMeta) {
    delete root.dataset.hideCardMeta;
  } else {
    root.dataset.hideCardMeta = 'true';
  }

  if (prefs.showCardScore) {
    delete root.dataset.hideCardScore;
  } else {
    root.dataset.hideCardScore = 'true';
  }
}

// Non-secret per-API endpoint/proxy overrides (never stores API keys or credentials)
const API_ENDPOINTS_KEY = 'ga-api-endpoints-v1';

export function sanitizeEndpointUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function loadApiEndpoints(): Record<string, string> {
  try {
    const raw = localStorage.getItem(API_ENDPOINTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') {
        const clean = sanitizeEndpointUrl(v);
        if (clean) out[k] = clean;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveApiEndpoints(map: Record<string, string>): void {
  try {
    localStorage.setItem(API_ENDPOINTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export interface AiApiDefinition {
  id: string;
  serverKey: string;
  name: string;
  category: 'AI Images';
  authType: 'free-key';
  bestFor: string;
  endpointPreview: string;
  docsUrl: string;
  envHint: string;
}

export const AI_IMAGE_APIS: AiApiDefinition[] = [
  {
    id: 'gemini',
    serverKey: 'gemini',
    name: 'Gemini Image Generation',
    category: 'AI Images',
    authType: 'free-key',
    bestFor: 'Custom cover art, hero banners, and stylized posters via server proxy',
    endpointPreview: 'https://generativelanguage.googleapis.com/v1beta',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    envHint: 'GEMINI_API_KEY',
  },
  {
    id: 'openai',
    serverKey: 'openai',
    name: 'OpenAI Images',
    category: 'AI Images',
    authType: 'free-key',
    bestFor: 'High-detail artwork and cover concept generation via server proxy',
    endpointPreview: 'https://api.openai.com/v1/images/generations',
    docsUrl: 'https://platform.openai.com/docs/guides/images',
    envHint: 'OPENAI_API_KEY',
  },
  {
    id: 'stability',
    serverKey: 'stability',
    name: 'Stability AI',
    category: 'AI Images',
    authType: 'free-key',
    bestFor: 'Fast stylized posters, fantasy covers, and background illustrations',
    endpointPreview: 'https://api.stability.ai/v2beta/stable-image/generate',
    docsUrl: 'https://platform.stability.ai/docs/api-reference',
    envHint: 'STABILITY_API_KEY',
  },
];

export const SERVER_ENV_TEMPLATE = `# Game Database Metadata APIs (server-side only)
RAWG_API_KEY=""
TWITCH_CLIENT_ID=""
TWITCH_CLIENT_SECRET=""
STEAMGRIDDB_API_KEY=""
THEGAMESDB_API_KEY=""
MOBYGAMES_API_KEY=""
RETROACHIEVEMENTS_API_KEY=""

# AI Image Generation APIs (server-side only)
GEMINI_API_KEY=""
OPENAI_API_KEY=""
STABILITY_API_KEY=""

# Optional Per-User Cloud Sync Apps (server-side only)
GOOGLE_DRIVE_CLIENT_ID=""
ONEDRIVE_CLIENT_ID=""`;

// Per-user Cloud Sync folder preferences (user picks their own Drive/OneDrive/Dropbox folder)
export type CloudProviderId = 'none' | 'gdrive' | 'onedrive' | 'dropbox' | 'custom';

export interface CloudSyncPrefs {
  provider: CloudProviderId;
  fileName: string;
  lastSyncedAt: string | null;
}

const CLOUD_SYNC_KEY = 'ga-cloud-sync-v1';

export const CLOUD_PROVIDER_LABELS: Record<CloudProviderId, string> = {
  none: 'Local Only',
  gdrive: 'Google Drive',
  onedrive: 'Microsoft OneDrive',
  dropbox: 'Dropbox',
  custom: 'Custom Sync Folder',
};

export const DEFAULT_CLOUD_SYNC_PREFS: CloudSyncPrefs = {
  provider: 'none',
  fileName: 'game-archive-backup.json',
  lastSyncedAt: null,
};

export function loadCloudSyncPrefs(): CloudSyncPrefs {
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_KEY);
    if (!raw) return DEFAULT_CLOUD_SYNC_PREFS;
    const p = JSON.parse(raw) as Partial<CloudSyncPrefs>;
    const provider: CloudProviderId =
      p.provider && p.provider in CLOUD_PROVIDER_LABELS ? p.provider : 'none';
    const fileName =
      typeof p.fileName === 'string' && p.fileName.trim()
        ? p.fileName.trim()
        : 'game-archive-backup.json';
    return {
      provider,
      fileName,
      lastSyncedAt: typeof p.lastSyncedAt === 'string' ? p.lastSyncedAt : null,
    };
  } catch {
    return DEFAULT_CLOUD_SYNC_PREFS;
  }
}

export function saveCloudSyncPrefs(prefs: CloudSyncPrefs): void {
  try {
    localStorage.setItem(CLOUD_SYNC_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

interface FilePickerWindow extends Window {
  showSaveFilePicker?: (opts?: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<{
    name: string;
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
}

export function supportsSyncFilePicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as FilePickerWindow).showSaveFilePicker === 'function';
}

export async function saveJsonToSyncFile(
  json: string,
  suggestedName: string
): Promise<{ saved: boolean; fileName: string; fallback: boolean }> {
  const w = window as FilePickerWindow;
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName,
        types: [{ description: 'Game Archive Backup (JSON)', accept: { 'application/json': ['.json'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
      return { saved: true, fileName: handle.name || suggestedName, fallback: false };
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return { saved: false, fileName: suggestedName, fallback: false };
      }
    }
  }
  return { saved: false, fileName: suggestedName, fallback: true };
}
