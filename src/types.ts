/**
 * @file src/types.ts
 * Core TypeScript domain types for the local IndexedDB archive (`game-archive` v3).
 *
 * Notes for developers & AI assistants:
 * - Keep new fields optional when extending records so existing IndexedDB entries and older JSON
 *   backups remain compatible. Always mirror defaults inside `normalizeGame()` in `src/constants.ts`.
 * - Dates stored in date-only inputs should use `localTodayIso()` (YYYY-MM-DD in local timezone).
 */
export type GameStatus =
  | 'playing'
  | 'completed'
  | 'backlog'
  | 'paused'
  | 'dropped';

export type OwnershipFormat =
  | ''
  | 'Digital'
  | 'Physical'
  | 'Subscription'
  | 'Emulated'
  | 'Other';

export type CompletionType =
  | ''
  | 'Main Story'
  | 'Main + Extras'
  | '100%'
  | 'Endless';

export type DlcType = 'DLC' | 'Expansion' | 'Season Pass' | 'Edition';

export type PhysicalCondition =
  | ''
  | 'Sealed'
  | 'Complete in Box'
  | 'Disc / Cart Only'
  | 'Digital Backup'
  | 'DRM-Free Installer';

export interface ReferenceLink {
  label: string;
  url: string;
}

export interface DlcRecord {
  id: string;
  title: string;
  type: DlcType;
  status: GameStatus;
  hours: number | null;
  score: number | null;
  releaseYear: number | null;
  notes: string;
}

export interface DiaryEntry {
  id: string;
  date: string;
  label: string;
  content: string;
  createdAt: string;
}

export interface AchievementRecord {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface PreservationInfo {
  storageLocation: string;
  condition: PhysicalCondition;
  archiveVersion: string;
  serialCode: string;
  verifiedBackup: boolean;
}

export interface TimeEstimate {
  mainHours: number | null;
  extrasHours: number | null;
  completionistHours: number | null;
}

export interface PluginState {
  timeEstimates: boolean;
}

export interface CustomListRecord {
  id: string;
  name: string;
  description: string;
  isRanked: boolean;
  gameIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type RouteId =
  | 'dashboard'
  | 'library'
  | 'favorites'
  | 'ips'
  | 'ip'
  | 'lists'
  | 'list'
  | 'compare'
  | 'history'
  | 'backlog'
  | 'suggestions'
  | 'statistics'
  | 'settings'
  | 'game';

export type GameDetailTab =
  | 'overview'
  | 'sessions'
  | 'dlcs'
  | 'achievements'
  | 'diary'
  | 'links';

export type LibraryView = 'grid' | 'list';
export type LibrarySize = 'sm' | 'md' | 'lg';
export type SortOption =
  | 'updated-desc'
  | 'updated-asc'
  | 'title-asc'
  | 'title-desc'
  | 'score-desc'
  | 'score-asc'
  | 'hours-desc'
  | 'year-desc'
  | 'year-asc'
  | 'added-desc'
  | 'price-desc'
  | 'estimate-asc';

export interface GameRecord {
  id: string;
  title: string;
  cover: string;
  background: string;
  platforms: string[];
  edition: string;
  genres: string[];
  status: GameStatus;
  personalScore: number | null;
  notes: string;
  ipId: string | null;
  createdAt: string;
  updatedAt: string;
  // Catalog metadata
  releaseYear?: number | null;
  developer?: string;
  publisher?: string;
  format?: OwnershipFormat;
  storefront?: string;
  completionType?: CompletionType;
  tags?: string[];
  isFavorite?: boolean;
  acquiredAt?: string | null;
  pricePaid?: number | null;
  links?: ReferenceLink[];
  // v4 archival additions (all optional for full backward compatibility)
  region?: string;
  language?: string;
  dlcs?: DlcRecord[];
  achievements?: AchievementRecord[];
  diary?: DiaryEntry[];
  preservation?: PreservationInfo;
  // Optional Time Estimates plugin data (manual, local, portable)
  timeEstimate?: TimeEstimate;
}

export interface ExperienceRecord {
  id: string;
  gameId: string;
  startedAt: string | null;
  finishedAt: string | null;
  hours: number | null;
  isReplay: boolean;
  notes: string;
  createdAt: string;
}

export interface IpRecord {
  id: string;
  name: string;
  cover: string;
  background: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface ArchiveExportPayload {
  version: number;
  exportedAt: string;
  games: GameRecord[];
  experiences: ExperienceRecord[];
  ips: IpRecord[];
  customLists?: CustomListRecord[];
  plugins?: PluginState;
}

export interface FreeApiEntry {
  id: string;
  name: string;
  category: 'Metadata' | 'Artwork' | 'Pricing' | 'Technical' | 'Retro' | 'Knowledge';
  authType: 'no-key' | 'free-key';
  bestFor: string;
  endpointPreview: string;
  docsUrl: string;
  notes: string;
  envHint?: string;
}
