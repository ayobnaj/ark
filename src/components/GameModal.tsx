/**
 * @file src/components/GameModal.tsx
 * Full create/edit form for `GameRecord` entries. Local image uploads go through `compressImageFile()`.
 * External metadata Lookup calls `/api/metadata/search` ONLY when the user explicitly clicks
 * Lookup (never automatically on open or typing).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CopyPlus,
  Download,
  HardDrive,
  Info,
  Link2,
  Loader2,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import {
  COMMON_PLATFORMS,
  COMMON_REGIONS,
  COMMON_STOREFRONTS,
  COMPLETION_TYPES,
  DLC_TYPES,
  localTodayIso,
  OWNERSHIP_FORMATS,
  PHYSICAL_CONDITIONS,
  PRESET_COVERS,
  sanitizeUrl,
  STATUS_META,
  STATUS_ORDER,
  uid,
} from '../constants';
import {
  type FamousGameEntry,
  getCachedFamousGames,
  loadFamousGames,
} from '../lib/suggestions';
import { compressImageFile } from '../lib/localDb';
import {
  type LookupResult,
  searchAndEnrichMetadata,
} from '../lib/metadataComplete';
import {
  AchievementRecord,
  CompletionType,
  DlcRecord,
  DlcType,
  GameRecord,
  GameStatus,
  IpRecord,
  OwnershipFormat,
  PhysicalCondition,
  ReferenceLink,
} from '../types';

interface GameModalProps {
  isOpen: boolean;
  game: GameRecord | null;
  ips: IpRecord[];
  presetIpId?: string | null;
  presetSuggestion?: FamousGameEntry | null;
  suggestionsList?: FamousGameEntry[];
  existingTitles?: Set<string>;
  timeEstimatesEnabled?: boolean;
  onClose: () => void;
  onSave: (game: GameRecord, newIp?: IpRecord | null, keepOpen?: boolean) => Promise<void>;
}

type ModalSection = 'basic' | 'metadata' | 'dlcs' | 'achievements' | 'preservation' | 'links';

export function GameModal({
  isOpen,
  game,
  ips,
  presetIpId = null,
  presetSuggestion = null,
  suggestionsList = [],
  existingTitles,
  timeEstimatesEnabled = false,
  onClose,
  onSave,
}: GameModalProps) {
  const isEdit = Boolean(game);
  const [section, setSection] = useState<ModalSection>('basic');
  const [title, setTitle] = useState('');
  const [cover, setCover] = useState('');
  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [background, setBackground] = useState('');
  const [status, setStatus] = useState<GameStatus>('playing');
  const [personalScore, setPersonalScore] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [ipId, setIpId] = useState('');
  const [newIpName, setNewIpName] = useState('');
  const [creatingNewIp, setCreatingNewIp] = useState(false);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [edition, setEdition] = useState('');
  const [genresText, setGenresText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [notes, setNotes] = useState('');

  // Enhanced catalog metadata
  const [releaseYear, setReleaseYear] = useState('');
  const [developer, setDeveloper] = useState('');
  const [publisher, setPublisher] = useState('');
  const [format, setFormat] = useState<OwnershipFormat>('');
  const [storefront, setStorefront] = useState('');
  const [completionType, setCompletionType] = useState<CompletionType>('');
  const [acquiredAt, setAcquiredAt] = useState('');
  const [pricePaid, setPricePaid] = useState('');
  const [region, setRegion] = useState('');
  const [language, setLanguage] = useState('');
  const [links, setLinks] = useState<ReferenceLink[]>([]);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  // DLCs & Achievements
  const [dlcs, setDlcs] = useState<DlcRecord[]>([]);
  const [newDlcTitle, setNewDlcTitle] = useState('');
  const [newDlcType, setNewDlcType] = useState<DlcType>('DLC');
  const [newDlcStatus, setNewDlcStatus] = useState<GameStatus>('backlog');
  const [newDlcYear, setNewDlcYear] = useState('');
  const [newDlcHours, setNewDlcHours] = useState('');

  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [newAchTitle, setNewAchTitle] = useState('');
  const [newAchDesc, setNewAchDesc] = useState('');
  const [newAchUnlocked, setNewAchUnlocked] = useState(true);
  const [newAchDate, setNewAchDate] = useState(localTodayIso());

  // Preservation & backup info
  const [storageLocation, setStorageLocation] = useState('');
  const [condition, setCondition] = useState<PhysicalCondition>('');
  const [archiveVersion, setArchiveVersion] = useState('');
  const [serialCode, setSerialCode] = useState('');
  const [verifiedBackup, setVerifiedBackup] = useState(false);

  // Optional Time Estimates plugin state (manual local hours)
  const [estMainHours, setEstMainHours] = useState('');
  const [estExtrasHours, setEstExtrasHours] = useState('');
  const [estCompHours, setEstCompHours] = useState('');

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Offline suggestions from the bundled famous games list (debounced & non-empty only)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [debouncedTitle, setDebouncedTitle] = useState('');
  const [fallbackCatalog, setFallbackCatalog] = useState<FamousGameEntry[]>(getCachedFamousGames);

  // Manual free-API metadata completion & lookup (strictly user-initiated)
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [completingInfo, setCompletingInfo] = useState(false);
  const [completeMessage, setCompleteMessage] = useState('');
  const [lookupSource, setLookupSource] = useState<string>('all');
  const [configuredKeySources, setConfiguredKeySources] = useState<string[]>([]);
  const [lookupError, setLookupError] = useState('');
  const [lookupOverwrite, setLookupOverwrite] = useState(false);
  const [lookupResults, setLookupResults] = useState<LookupResult[]>([]);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const titleRef = useRef<HTMLInputElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const statusCheckedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setSection('basic');
    setError('');
    setCreatingNewIp(false);
    setNewIpName('');
    setNewLinkLabel('');
    setNewLinkUrl('');
    setNewDlcTitle('');
    setNewDlcType('DLC');
    setNewDlcStatus('backlog');
    setNewDlcYear('');
    setNewDlcHours('');
    setNewAchTitle('');
    setNewAchDesc('');
    setNewAchUnlocked(true);
    setNewAchDate(localTodayIso());
    setLookupOpen(false);
    setSuggestionsOpen(false);
    setDebouncedTitle('');
    setLookupResults([]);
    setLookupError('');
    setLookupLoading(false);
    setCompletingInfo(false);
    setCompleteMessage('');
    setApplyingId(null);
    statusCheckedRef.current = false;
    if (game) {
      setTitle(game.title);
      setCover(game.cover);
      setCoverUrlInput(game.cover.startsWith('http') ? game.cover : '');
      setBackground(game.background);
      setStatus(game.status);
      setPersonalScore(game.personalScore != null ? String(game.personalScore) : '');
      setIsFavorite(Boolean(game.isFavorite));
      setIpId(game.ipId || '');
      setPlatforms(game.platforms || []);
      setEdition(game.edition || '');
      setGenresText((game.genres || []).join(', '));
      setTagsText((game.tags || []).join(', '));
      setNotes(game.notes || '');
      setReleaseYear(game.releaseYear != null ? String(game.releaseYear) : '');
      setDeveloper(game.developer || '');
      setPublisher(game.publisher || '');
      setFormat(game.format || '');
      setStorefront(game.storefront || '');
      setCompletionType(game.completionType || '');
      setAcquiredAt(game.acquiredAt || '');
      setPricePaid(game.pricePaid != null ? String(game.pricePaid) : '');
      setRegion(game.region || '');
      setLanguage(game.language || '');
      setLinks(game.links ? [...game.links] : []);
      setDlcs(game.dlcs ? game.dlcs.map((d) => ({ ...d })) : []);
      setAchievements(game.achievements ? game.achievements.map((a) => ({ ...a })) : []);
      setStorageLocation(game.preservation?.storageLocation || '');
      setCondition(game.preservation?.condition || '');
      setArchiveVersion(game.preservation?.archiveVersion || '');
      setSerialCode(game.preservation?.serialCode || '');
      setVerifiedBackup(Boolean(game.preservation?.verifiedBackup));
      setEstMainHours(game.timeEstimate?.mainHours != null ? String(game.timeEstimate.mainHours) : '');
      setEstExtrasHours(
        game.timeEstimate?.extrasHours != null ? String(game.timeEstimate.extrasHours) : ''
      );
      setEstCompHours(
        game.timeEstimate?.completionistHours != null
          ? String(game.timeEstimate.completionistHours)
          : ''
      );
    } else {
      setTitle(presetSuggestion?.title || '');
      setCover('');
      setCoverUrlInput('');
      setBackground('');
      setStatus('playing');
      setPersonalScore('');
      setIsFavorite(false);
      setIpId(presetIpId || '');
      setPlatforms(['PC']);
      setEdition('');
      setGenresText('');
      setTagsText('');
      setNotes('');
      setReleaseYear(presetSuggestion ? String(presetSuggestion.releaseYear) : '');
      setDeveloper(presetSuggestion?.developer || '');
      setPublisher('');
      setFormat('');
      setStorefront('');
      setCompletionType('');
      setAcquiredAt('');
      setPricePaid('');
      setRegion('');
      setLanguage('');
      setLinks([]);
      setDlcs([]);
      setAchievements([]);
      setStorageLocation('');
      setCondition('');
      setArchiveVersion('');
      setSerialCode('');
      setVerifiedBackup(false);
      setEstMainHours('');
      setEstExtrasHours('');
      setEstCompHours('');
    }
    window.setTimeout(() => titleRef.current?.focus(), 60);
  }, [isOpen, game, presetIpId, presetSuggestion]);

  useEffect(() => {
    if (!isOpen || isEdit || suggestionsList.length > 0 || fallbackCatalog.length > 0) return;
    let cancelled = false;
    void loadFamousGames().then((list) => {
      if (!cancelled && list.length > 0) setFallbackCatalog(list);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isEdit, suggestionsList.length, fallbackCatalog.length]);

  // Debounce title suggestions so dropdown never flashes abruptly or opens on empty input
  useEffect(() => {
    if (!isOpen || isEdit || !suggestionsOpen) {
      setDebouncedTitle('');
      return;
    }
    const trimmed = title.trim();
    if (!trimmed) {
      setDebouncedTitle('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedTitle(trimmed);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [isOpen, isEdit, suggestionsOpen, title]);

  // Dismiss suggestions dropdown when clicking outside the title container
  useEffect(() => {
    if (!suggestionsOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (titleWrapRef.current && !titleWrapRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [suggestionsOpen]);

  const titleSuggestions = useMemo(() => {
    if (isEdit) return [];
    const q = debouncedTitle.trim().toLowerCase();
    if (!q) return [];
    const source = suggestionsList.length > 0 ? suggestionsList : fallbackCatalog;
    const prefix: FamousGameEntry[] = [];
    const contains: FamousGameEntry[] = [];
    for (const item of source) {
      const t = item.title.toLowerCase();
      const d = item.developer.toLowerCase();
      const y = String(item.releaseYear);
      const aliasPrefix = item.aliases?.some((a) => a.toLowerCase().startsWith(q)) ?? false;
      const aliasMatch = item.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false;
      if (t.startsWith(q) || aliasPrefix) {
        prefix.push(item);
      } else if (t.includes(q) || d.includes(q) || y.includes(q) || aliasMatch) {
        contains.push(item);
      }
    }
    return [...prefix, ...contains].slice(0, 6);
  }, [isEdit, debouncedTitle, suggestionsList, fallbackCatalog]);

  if (!isOpen) return null;

  const sortedIps = [...ips].sort((a, b) => a.name.localeCompare(b.name, 'en'));

  const handleApplySuggestion = (entry: FamousGameEntry) => {
    setTitle(entry.title);
    setDeveloper(entry.developer);
    setReleaseYear(String(entry.releaseYear));
    setSuggestionsOpen(false);
    setError('');
  };

  const togglePlatform = (p: string) => {
    setPlatforms((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  };

  const handleCompleteInfo = async () => {
    const q = title.trim();
    if (q.length < 2) {
      setCompleteMessage('Enter a game title first (at least 2 characters).');
      return;
    }
    setSuggestionsOpen(false);
    setCompletingInfo(true);
    setCompleteMessage('');
    setLookupError('');
    try {
      const parsedYear = releaseYear.trim() ? Number(releaseYear.trim()) : undefined;
      const resp = await searchAndEnrichMetadata(q, {
        source: 'all',
        knownYear: parsedYear && Number.isFinite(parsedYear) ? parsedYear : undefined,
        suggestions: suggestionsList,
      });
      setLookupResults(resp.results);
      if (!resp.merged) {
        if (resp.results.length > 0) {
          setLookupOpen(true);
          setCompleteMessage('Multiple possible matches — pick one below.');
        } else {
          setCompleteMessage(
            resp.warnings.length > 0
              ? `No match found (${resp.warnings.join(', ')}).`
              : 'No matching game info found online.'
          );
        }
        return;
      }

      const m = resp.merged;
      const ow = lookupOverwrite;
      const filled: string[] = [];

      if (resp.resolvedTitle && resp.resolvedTitle.toLowerCase() !== q.toLowerCase() && (ow || !title.trim())) {
        setTitle(resp.resolvedTitle);
        filled.push('title');
      } else if (m.title && ow) {
        setTitle(m.title);
        filled.push('title');
      }
      if (m.cover && (ow || !cover)) {
        setCover(m.cover);
        setCoverUrlInput(m.cover);
        filled.push('cover');
      }
      if (m.background && (ow || !background)) {
        setBackground(m.background);
        filled.push('background');
      }
      if (m.releaseYear != null && (ow || !releaseYear.trim())) {
        setReleaseYear(String(m.releaseYear));
        filled.push('year');
      }
      if (m.developer && (ow || !developer.trim())) {
        setDeveloper(m.developer);
        filled.push('developer');
      }
      if (m.publisher && (ow || !publisher.trim())) {
        setPublisher(m.publisher);
        filled.push('publisher');
      }
      if (m.genres.length > 0 && (ow || !genresText.trim())) {
        setGenresText(m.genres.join(', '));
        filled.push('genres');
      }
      if (m.platforms.length > 0 && (ow || platforms.length === 0)) {
        setPlatforms(m.platforms);
        filled.push('platforms');
      }
      if (m.language && (ow || !language.trim())) {
        setLanguage(m.language);
        filled.push('language');
      }
      if (m.storefront && (ow || !storefront.trim())) {
        setStorefront(m.storefront);
        filled.push('storefront');
      }
      if (m.summary && (ow || !notes.trim())) {
        setNotes(m.summary);
        filled.push('summary');
      }
      if (m.links.length > 0) {
        const existingUrls = new Set(links.map((l) => l.url));
        const additions = m.links.filter((l) => !existingUrls.has(l.url));
        if (additions.length > 0 && (ow || links.length === 0)) {
          setLinks((prev) => (ow ? m.links : [...prev, ...additions]));
          filled.push('links');
        }
      }

      if (filled.length > 0) {
        const srcText = m.sources.length > 0 ? ` (${m.sources.join(', ')})` : '';
        setCompleteMessage(`Filled ${filled.join(', ')}${srcText}.`);
      } else {
        setCompleteMessage('All available fields are already filled.');
      }
    } catch {
      setCompleteMessage('Offline or lookup service unavailable. Continue manually anytime.');
    } finally {
      setCompletingInfo(false);
    }
  };

  const handleLookup = async () => {
    const q = title.trim();
    if (q.length < 2) {
      setLookupOpen(true);
      setSuggestionsOpen(false);
      setLookupError('Enter at least 2 characters in Title before looking up metadata.');
      return;
    }
    setLookupOpen(true);
    setSuggestionsOpen(false);
    setLookupLoading(true);
    setLookupError('');
    setCompleteMessage('');
    setLookupResults([]);
    if (!statusCheckedRef.current) {
      statusCheckedRef.current = true;
      fetch('/api/metadata/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { configuredKeySources?: string[] } | null) => {
          if (d?.configuredKeySources) setConfiguredKeySources(d.configuredKeySources);
        })
        .catch(() => {});
    }
    try {
      const parsedYear = releaseYear.trim() ? Number(releaseYear.trim()) : undefined;
      const resp = await searchAndEnrichMetadata(q, {
        source: lookupSource,
        knownYear: parsedYear && Number.isFinite(parsedYear) ? parsedYear : undefined,
        suggestions: suggestionsList,
      });
      setLookupResults(resp.results);
      if (resp.results.length === 0) {
        setLookupError(
          resp.warnings.length > 0
            ? `No matches found (${resp.warnings.join(', ')}).`
            : 'No matches found across free public APIs.'
        );
      }
    } catch {
      setLookupError(
        'Offline or lookup service unavailable. You can continue entering details manually.'
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleApplyLookup = async (item: (typeof lookupResults)[number]) => {
    setApplyingId(item.id);
    setLookupError('');
    let chosen = item;
    try {
      if (item.needsSteamEnrich && item.steamAppId) {
        const res = await fetch(`/api/metadata/steam/${encodeURIComponent(item.steamAppId)}`);
        if (res.ok) {
          const data = (await res.json()) as { result?: typeof item };
          if (data.result) {
            chosen = {
              ...item,
              ...data.result,
              developer: data.result.developer || item.developer,
              publisher: data.result.publisher || item.publisher,
              releaseYear: data.result.releaseYear ?? item.releaseYear,
              cover: data.result.cover || item.cover,
              background: data.result.background || item.background,
            };
          }
        }
      }
    } catch {
      // Fall back to base search result silently
    } finally {
      setApplyingId(null);
    }

    const ow = lookupOverwrite;
    if (chosen.title && (ow || !title.trim())) setTitle(chosen.title);
    if (chosen.cover && (ow || !cover)) {
      setCover(chosen.cover);
      setCoverUrlInput(chosen.cover);
    }
    if (chosen.background && (ow || !background)) setBackground(chosen.background);
    if (chosen.releaseYear != null && (ow || !releaseYear.trim())) {
      setReleaseYear(String(chosen.releaseYear));
    }
    if (chosen.developer && (ow || !developer.trim())) setDeveloper(chosen.developer);
    if (chosen.publisher && (ow || !publisher.trim())) setPublisher(chosen.publisher);
    if (chosen.genres.length > 0 && (ow || !genresText.trim())) {
      setGenresText(chosen.genres.join(', '));
    }
    if (chosen.platforms.length > 0 && (ow || platforms.length <= 1)) {
      setPlatforms(chosen.platforms);
    }
    if (chosen.language && (ow || !language.trim())) setLanguage(chosen.language);
    if (chosen.storefront && (ow || !storefront.trim())) setStorefront(chosen.storefront);
    if (chosen.summary && (ow || !notes.trim())) setNotes(chosen.summary);

    if (chosen.linkUrl && chosen.linkLabel) {
      const safe = sanitizeUrl(chosen.linkUrl);
      if (safe) {
        setLinks((prev) =>
          prev.some((l) => l.url === safe) ? prev : [...prev, { label: chosen.linkLabel, url: safe }]
        );
      }
    }

    setLookupOpen(false);
    setLookupResults([]);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const dataUrl = await compressImageFile(file, 'cover');
      setCover(dataUrl);
      setCoverUrlInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cover image.');
    } finally {
      setBusy(false);
      if (coverFileRef.current) coverFileRef.current.value = '';
    }
  };

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const dataUrl = await compressImageFile(file, 'background');
      setBackground(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load background image.');
    } finally {
      setBusy(false);
      if (bgFileRef.current) bgFileRef.current.value = '';
    }
  };

  const handleSaveCoverOffline = async () => {
    if (!cover.startsWith('http://') && !cover.startsWith('https://')) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(cover, { mode: 'cors' });
      if (!res.ok) throw new Error('Image server rejected download.');
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) throw new Error('URL did not return an image.');
      const file = new File([blob], 'cover.jpg', { type: blob.type });
      const dataUrl = await compressImageFile(file, 'cover');
      setCover(dataUrl);
      setCoverUrlInput('');
    } catch {
      setError(
        'Could not embed this remote image (CORS blocked by host). Save it to your device and click Upload for full offline portability.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddLink = () => {
    const safe = sanitizeUrl(newLinkUrl);
    if (!safe) {
      setError('Enter a valid URL (http/https) for the reference link.');
      return;
    }
    const label = newLinkLabel.trim() || new URL(safe).hostname.replace(/^www\./, '');
    setLinks((prev) => [...prev, { label, url: safe }]);
    setNewLinkLabel('');
    setNewLinkUrl('');
    setError('');
  };

  const handleAddDlc = () => {
    const trimmed = newDlcTitle.trim();
    if (!trimmed) return;
    const yearNum = newDlcYear.trim() ? Math.round(Number(newDlcYear)) : null;
    const hoursNum = newDlcHours.trim() ? Number(newDlcHours) : null;
    setDlcs((prev) => [
      ...prev,
      {
        id: uid(),
        title: trimmed,
        type: newDlcType,
        status: newDlcStatus,
        releaseYear: yearNum != null && Number.isFinite(yearNum) ? yearNum : null,
        hours: hoursNum != null && Number.isFinite(hoursNum) && hoursNum >= 0 ? hoursNum : null,
        score: null,
        notes: '',
      },
    ]);
    setNewDlcTitle('');
    setNewDlcYear('');
    setNewDlcHours('');
    setError('');
  };

  const handleAddAchievement = () => {
    const trimmed = newAchTitle.trim();
    if (!trimmed) return;
    setAchievements((prev) => [
      ...prev,
      {
        id: uid(),
        title: trimmed,
        description: newAchDesc.trim(),
        unlocked: newAchUnlocked,
        unlockedAt: newAchUnlocked ? newAchDate || localTodayIso() : null,
      },
    ]);
    setNewAchTitle('');
    setNewAchDesc('');
    setNewAchUnlocked(true);
    setNewAchDate(localTodayIso());
    setError('');
  };

  const submit = async (keepOpen: boolean) => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setSection('basic');
      setError('Game title is required.');
      window.setTimeout(() => titleRef.current?.focus(), 20);
      return;
    }

    const now = new Date().toISOString();
    let createdIp: IpRecord | null = null;
    let resolvedIpId: string | null = ipId || null;

    if (creatingNewIp && newIpName.trim()) {
      createdIp = {
        id: uid(),
        name: newIpName.trim(),
        cover: '',
        background: '',
        description: '',
        createdAt: now,
        updatedAt: now,
      };
      resolvedIpId = createdIp.id;
    }

    const scoreVal =
      personalScore.trim() === ''
        ? null
        : Math.max(0, Math.min(10, Number(personalScore)));
    const yearVal =
      releaseYear.trim() === ''
        ? null
        : Math.max(1950, Math.min(2099, Math.round(Number(releaseYear))));
    const priceVal =
      pricePaid.trim() === '' ? null : Math.max(0, Number(pricePaid));

    const splitList = (raw: string) =>
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    const parseEst = (raw: string): number | null => {
      if (raw.trim() === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
    };
    const nextMain = timeEstimatesEnabled ? parseEst(estMainHours) : game?.timeEstimate?.mainHours ?? null;
    const nextExtras = timeEstimatesEnabled
      ? parseEst(estExtrasHours)
      : game?.timeEstimate?.extrasHours ?? null;
    const nextComp = timeEstimatesEnabled
      ? parseEst(estCompHours)
      : game?.timeEstimate?.completionistHours ?? null;
    const hasAnyEstimate = nextMain != null || nextExtras != null || nextComp != null;

    const record: GameRecord = {
      id: isEdit && game ? game.id : uid(),
      title: trimmedTitle,
      cover,
      background,
      platforms,
      edition: edition.trim(),
      genres: splitList(genresText),
      status,
      personalScore: scoreVal != null && Number.isFinite(scoreVal) ? scoreVal : null,
      notes: notes.trim(),
      ipId: resolvedIpId,
      createdAt: isEdit && game ? game.createdAt : now,
      updatedAt: now,
      releaseYear: yearVal != null && Number.isFinite(yearVal) ? yearVal : null,
      developer: developer.trim(),
      publisher: publisher.trim(),
      format,
      storefront: storefront.trim(),
      completionType,
      tags: splitList(tagsText),
      isFavorite,
      acquiredAt: acquiredAt || null,
      pricePaid: priceVal != null && Number.isFinite(priceVal) ? priceVal : null,
      region: region.trim(),
      language: language.trim(),
      links,
      dlcs,
      achievements,
      diary: isEdit && game?.diary ? game.diary : [],
      preservation: {
        storageLocation: storageLocation.trim(),
        condition,
        archiveVersion: archiveVersion.trim(),
        serialCode: serialCode.trim(),
        verifiedBackup,
      },
      timeEstimate: hasAnyEstimate
        ? {
            mainHours: nextMain,
            extrasHours: nextExtras,
            completionistHours: nextComp,
          }
        : undefined,
    };

    setBusy(true);
    try {
      await onSave(record, createdIp, keepOpen);
      if (keepOpen && !isEdit) {
        setTitle('');
        setCover('');
        setCoverUrlInput('');
        setBackground('');
        setPersonalScore('');
        setIsFavorite(false);
        setEdition('');
        setGenresText('');
        setTagsText('');
        setNotes('');
        setReleaseYear('');
        setDeveloper('');
        setPublisher('');
        setFormat('');
        setStorefront('');
        setCompletionType('');
        setAcquiredAt('');
        setPricePaid('');
        setRegion('');
        setLanguage('');
        setLinks([]);
        setDlcs([]);
        setAchievements([]);
        setNewDlcTitle('');
        setNewDlcYear('');
        setNewDlcHours('');
        setNewAchTitle('');
        setNewAchDesc('');
        setNewAchUnlocked(true);
        setNewAchDate(localTodayIso());
        setStorageLocation('');
        setCondition('');
        setArchiveVersion('');
        setSerialCode('');
        setVerifiedBackup(false);
        setEstMainHours('');
        setEstExtrasHours('');
        setEstCompHours('');
        setCreatingNewIp(false);
        setNewIpName('');
        setCompleteMessage('');
        setSuggestionsOpen(false);
        setDebouncedTitle('');
        setSection('basic');
        window.setTimeout(() => titleRef.current?.focus(), 40);
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full h-8 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors';
  const labelCls = 'block text-[10.5px] font-medium text-[var(--text-secondary)] mb-1';
  const unlockedAchCount = achievements.filter((a) => a.unlocked).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-[780px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-modal-in">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border-subtle)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
              {isEdit ? 'Edit Game' : 'Add Game'}
            </h2>
            <button
              type="button"
              onClick={() => setIsFavorite((prev) => !prev)}
              aria-pressed={isFavorite}
              title={isFavorite ? 'Remove from Favorites' : 'Mark as Favorite'}
              aria-label={isFavorite ? 'Remove from Favorites' : 'Mark as Favorite'}
              className={`h-7 w-7 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                isFavorite
                  ? 'text-[#E3B864] bg-[#E3B864]/12'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-[#E3B864]' : ''}`} />
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-4 px-5 border-b border-[var(--border-subtle)] shrink-0 overflow-x-auto">
          {(
            [
              { id: 'basic', label: 'General', Icon: SlidersHorizontal, count: 0 },
              { id: 'metadata', label: 'Details', Icon: Info, count: 0 },
              { id: 'dlcs', label: 'DLCs', Icon: Puzzle, count: dlcs.length },
              { id: 'achievements', label: 'Achievements', Icon: Trophy, count: achievements.length },
              { id: 'preservation', label: 'Backup', Icon: HardDrive, count: 0 },
              { id: 'links', label: 'Links', Icon: Link2, count: links.length },
            ] as const
          ).map(({ id, label, Icon, count }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`relative py-2 inline-flex items-center gap-1.5 text-[11.5px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
                {count > 0 && (
                  <span className="font-num text-[10px] text-[var(--text-muted)]">
                    {count}
                  </span>
                )}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[var(--accent)]" />
                )}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(false);
          }}
          className="flex flex-col flex-1 min-h-0"
        >
          <div className="px-5 py-3.5 space-y-3 flex-1">
            {error && (
              <div className="px-3 py-1.5 rounded-lg bg-[#D96B6B]/15 border border-[#D96B6B]/40 text-[11.5px] text-[#D96B6B] flex items-center justify-between gap-2">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError('')}
                  className="text-[#D96B6B] hover:opacity-75 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {section === 'basic' && (
              <div className="space-y-3">
                {/* Split Hero Row: Poster left, core fields right */}
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  {/* Left: Poster Cover */}
                  <div className="w-full sm:w-[116px] shrink-0 space-y-1.5">
                    <input
                      ref={coverFileRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleCoverUpload(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => coverFileRef.current?.click()}
                      title="Upload cover art"
                      className={`group relative w-[104px] sm:w-full aspect-[2/3] card-corner bg-[var(--bg-elevated)] border overflow-hidden flex flex-col items-center justify-center gap-1 text-[10.5px] text-[var(--text-muted)] transition-colors cursor-pointer ${
                        cover
                          ? 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                          : 'border-dashed border-[var(--border-strong)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {cover ? (
                        <>
                          <img
                            src={cover}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <Upload className="w-4 h-4" />
                          </span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          <span>2:3</span>
                        </>
                      )}
                    </button>

                    <div className="flex flex-col gap-1 max-w-[220px] sm:max-w-none">
                      <input
                        type="text"
                        value={coverUrlInput}
                        onChange={(e) => {
                          const v = e.target.value;
                          setCoverUrlInput(v);
                          setCover(v.trim());
                        }}
                        placeholder="Cover URL..."
                        className="w-full h-6.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2 text-[10.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      {cover ? (
                        <div className="flex items-center justify-end gap-1">
                          {(cover.startsWith('http://') || cover.startsWith('https://')) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSaveCoverOffline()}
                              title="Save cover offline"
                              aria-label="Save cover offline"
                              className="h-6 w-6 inline-flex items-center justify-center rounded-md text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer disabled:opacity-50"
                            >
                              <Download className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setCover('');
                              setCoverUrlInput('');
                            }}
                            title="Remove cover"
                            aria-label="Remove cover"
                            className="h-6 w-6 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        PRESET_COVERS.length > 0 && (
                          <div className="flex items-center gap-1 pt-0.5">
                            {PRESET_COVERS.slice(0, 4).map((p) => (
                              <button
                                key={p.url}
                                type="button"
                                title={p.label}
                                aria-label={`Use ${p.label} cover`}
                                onClick={() => {
                                  setCover(p.url);
                                  setCoverUrlInput('');
                                }}
                                className="w-5 h-6.5 card-corner-sm overflow-hidden border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors cursor-pointer shrink-0"
                              >
                                <img src={p.url} alt="" className="w-full h-full object-cover" />
                              </button>
                            ))}
                          </div>
                        )
                      )}
                    </div>
                  </div>

                  {/* Right: Title + Core Fields */}
                  <div className="flex-1 min-w-0 w-full space-y-2.5">
                    <div ref={titleWrapRef} className="relative">
                      <label className={labelCls}>Title *</label>
                      <input
                        ref={titleRef}
                        type="text"
                        required
                        value={title}
                        autoComplete="off"
                        onChange={(e) => {
                          const v = e.target.value;
                          setTitle(v);
                          if (!isEdit) {
                            setSuggestionsOpen(v.trim().length > 0);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape' && suggestionsOpen) {
                            e.stopPropagation();
                            setSuggestionsOpen(false);
                          }
                        }}
                        placeholder="Game title..."
                        className="w-full h-9 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg px-3 text-[13.5px] font-medium text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
                      />

                      {/* Floating suggestions dropdown (never opens on empty input, debounced) */}
                      {!isEdit &&
                        suggestionsOpen &&
                        !lookupOpen &&
                        debouncedTitle.trim().length > 0 &&
                        titleSuggestions.length > 0 && (
                          <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden shadow-2xl">
                            <div className="px-3 py-1 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                              <span className="text-[10px] font-medium text-[var(--text-muted)]">
                                Suggestions
                              </span>
                              <button
                                type="button"
                                onClick={() => setSuggestionsOpen(false)}
                                aria-label="Hide suggestions"
                                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="divide-y divide-[var(--border-subtle)]">
                              {titleSuggestions.map((entry) => {
                                const alreadyAdded = existingTitles?.has(
                                  entry.title.trim().toLowerCase()
                                );
                                return (
                                  <button
                                    key={`${entry.title}-${entry.releaseYear}`}
                                    type="button"
                                    onClick={() => handleApplySuggestion(entry)}
                                    className="w-full text-left px-3 py-1.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                                        {entry.title}
                                      </div>
                                      <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                                        {entry.developer}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      {alreadyAdded && (
                                        <span className="text-[10px] text-[var(--text-muted)]">
                                          Added
                                        </span>
                                      )}
                                      <span className="text-[10.5px] font-num text-[var(--text-secondary)]">
                                        {entry.releaseYear}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className={labelCls}>Status</label>
                        <select
                          value={status}
                          onChange={(e) => setStatus(e.target.value as GameStatus)}
                          className={inputCls}
                        >
                          {STATUS_ORDER.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_META[s].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelCls}>Score</label>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.5}
                          value={personalScore}
                          onChange={(e) => setPersonalScore(e.target.value)}
                          placeholder="0–10"
                          className={`${inputCls} font-num`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Completion</label>
                        <select
                          value={completionType}
                          onChange={(e) => setCompletionType(e.target.value as CompletionType)}
                          className={inputCls}
                        >
                          <option value="">—</option>
                          {COMPLETION_TYPES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                      <div>
                        <label className={labelCls}>Franchise</label>
                        {creatingNewIp ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={newIpName}
                              onChange={(e) => setNewIpName(e.target.value)}
                              placeholder="New franchise name..."
                              className="flex-1 h-8 bg-[var(--bg-elevated)] border border-[var(--accent)] rounded-lg px-2.5 text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setCreatingNewIp(false);
                                setNewIpName('');
                              }}
                              aria-label="Cancel new franchise"
                              title="Cancel"
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <select
                            value={ipId}
                            onChange={(e) => {
                              if (e.target.value === '__new__') {
                                setCreatingNewIp(true);
                                setIpId('');
                              } else {
                                setIpId(e.target.value);
                              }
                            }}
                            className={inputCls}
                          >
                            <option value="">None</option>
                            {sortedIps.map((ip) => (
                              <option key={ip.id} value={ip.id}>
                                {ip.name}
                              </option>
                            ))}
                            <option value="__new__">+ New franchise...</option>
                          </select>
                        )}
                      </div>

                      {/* Compact Backdrop control */}
                      <div className="flex items-center gap-2.5 h-8">
                        <input
                          ref={bgFileRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleBgUpload(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => bgFileRef.current?.click()}
                          title={background ? 'Replace backdrop' : 'Upload 16:9 backdrop'}
                          className={`w-[58px] h-8 card-corner-sm bg-[var(--bg-elevated)] border overflow-hidden shrink-0 flex items-center justify-center text-[10px] text-[var(--text-muted)] cursor-pointer transition-colors ${
                            background
                              ? 'border-[var(--border-subtle)]'
                              : 'border-dashed border-[var(--border-strong)] hover:border-[var(--accent)]'
                          }`}
                        >
                          {background ? (
                            <img
                              src={background}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            '16:9'
                          )}
                        </button>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                            Backdrop
                          </span>
                          <button
                            type="button"
                            onClick={() => bgFileRef.current?.click()}
                            title={background ? 'Replace backdrop' : 'Upload backdrop'}
                            aria-label={background ? 'Replace backdrop' : 'Upload backdrop'}
                            className="h-6 w-6 inline-flex items-center justify-center rounded-md text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
                          >
                            <Upload className="w-3 h-3" />
                          </button>
                          {background && (
                            <button
                              type="button"
                              onClick={() => setBackground('')}
                              title="Remove backdrop"
                              aria-label="Remove backdrop"
                              className="h-6 w-6 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Platforms */}
                <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center gap-2">
                  <span className="text-[10.5px] font-medium text-[var(--text-secondary)] shrink-0 sm:w-16">
                    Platforms
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_PLATFORMS.map((p) => {
                      const selected = platforms.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => togglePlatform(p)}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[var(--accent-soft)] border-[var(--accent)]/60 text-[var(--accent)]'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className={labelCls}>Notes</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Personal thoughts or archival notes..."
                    className="w-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] resize-none transition-colors"
                  />
                </div>
              </div>
            )}

            {section === 'metadata' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className={labelCls}>Release Year</label>
                    <input
                      type="number"
                      min={1950}
                      max={2099}
                      value={releaseYear}
                      onChange={(e) => setReleaseYear(e.target.value)}
                      placeholder="2024"
                      className={`${inputCls} font-num`}
                    />
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Edition</label>
                    <input
                      type="text"
                      value={edition}
                      onChange={(e) => setEdition(e.target.value)}
                      placeholder="Deluxe, Remastered..."
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Format</label>
                    <select
                      value={format}
                      onChange={(e) => setFormat(e.target.value as OwnershipFormat)}
                      className={inputCls}
                    >
                      <option value="">—</option>
                      {OWNERSHIP_FORMATS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className={labelCls}>Developer</label>
                    <input
                      type="text"
                      value={developer}
                      onChange={(e) => setDeveloper(e.target.value)}
                      placeholder="FromSoftware"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Publisher</label>
                    <input
                      type="text"
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                      placeholder="Bandai Namco"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Storefront</label>
                    <input
                      type="text"
                      list="storefront-suggestions"
                      value={storefront}
                      onChange={(e) => setStorefront(e.target.value)}
                      placeholder="Steam, GOG..."
                      className={inputCls}
                    />
                    <datalist id="storefront-suggestions">
                      {COMMON_STOREFRONTS.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className={labelCls}>Acquired</label>
                    <input
                      type="date"
                      value={acquiredAt}
                      onChange={(e) => setAcquiredAt(e.target.value)}
                      className={`${inputCls} font-num`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Price (USD)</label>
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      value={pricePaid}
                      onChange={(e) => setPricePaid(e.target.value)}
                      placeholder="0.00"
                      className={`${inputCls} font-num`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Region</label>
                    <input
                      type="text"
                      list="region-suggestions"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      placeholder="Worldwide..."
                      className={inputCls}
                    />
                    <datalist id="region-suggestions">
                      {COMMON_REGIONS.map((r) => (
                        <option key={r} value={r} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className={labelCls}>Language</label>
                    <input
                      type="text"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      placeholder="English, Multi..."
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className={labelCls}>Genres</label>
                    <input
                      type="text"
                      value={genresText}
                      onChange={(e) => setGenresText(e.target.value)}
                      placeholder="Action, RPG, Indie"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Tags</label>
                    <input
                      type="text"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="Co-op, Short, Soulslike"
                      className={inputCls}
                    />
                  </div>
                </div>

                {timeEstimatesEnabled && (
                  <div className="pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-2.5">
                    <div>
                      <label className={labelCls}>Main Story (h)</label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={estMainHours}
                        onChange={(e) => setEstMainHours(e.target.value)}
                        placeholder="20"
                        className={`${inputCls} font-num`}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Main + Extras (h)</label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={estExtrasHours}
                        onChange={(e) => setEstExtrasHours(e.target.value)}
                        placeholder="32"
                        className={`${inputCls} font-num`}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>100% (h)</label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={estCompHours}
                        onChange={(e) => setEstCompHours(e.target.value)}
                        placeholder="50"
                        className={`${inputCls} font-num`}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {section === 'dlcs' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={newDlcTitle}
                    onChange={(e) => setNewDlcTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDlc();
                      }
                    }}
                    placeholder="DLC or expansion title..."
                    className={`sm:col-span-4 ${inputCls}`}
                  />
                  <select
                    value={newDlcType}
                    onChange={(e) => setNewDlcType(e.target.value as DlcType)}
                    className={`sm:col-span-2 ${inputCls}`}
                  >
                    {DLC_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newDlcStatus}
                    onChange={(e) => setNewDlcStatus(e.target.value as GameStatus)}
                    className={`sm:col-span-2 ${inputCls}`}
                  >
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_META[s].label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1950}
                    max={2099}
                    value={newDlcYear}
                    onChange={(e) => setNewDlcYear(e.target.value)}
                    placeholder="Year"
                    className={`sm:col-span-2 ${inputCls} font-num`}
                  />
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={newDlcHours}
                    onChange={(e) => setNewDlcHours(e.target.value)}
                    placeholder="Hrs"
                    className={`sm:col-span-1 ${inputCls} font-num px-2`}
                  />
                  <button
                    type="button"
                    onClick={handleAddDlc}
                    disabled={!newDlcTitle.trim()}
                    title="Add DLC"
                    aria-label="Add DLC"
                    className="sm:col-span-1 h-8 inline-flex items-center justify-center rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {dlcs.length === 0 ? (
                  <div className="h-[220px] border border-dashed border-[var(--border-subtle)] rounded-xl flex flex-col items-center justify-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <Puzzle className="w-5 h-5 opacity-45" />
                    <span>No DLCs or expansions added.</span>
                  </div>
                ) : (
                  <div className="max-h-[220px] overflow-y-auto border border-[var(--border-subtle)] rounded-xl divide-y divide-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                    {dlcs.map((dlc) => (
                      <div
                        key={dlc.id}
                        className="flex items-center justify-between gap-2.5 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[var(--text-primary)] font-medium truncate">
                            {dlc.title}
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)] font-num">
                            {[
                              dlc.type,
                              dlc.releaseYear,
                              dlc.hours != null ? `${dlc.hours}h` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <select
                          value={dlc.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as GameStatus;
                            setDlcs((prev) =>
                              prev.map((item) =>
                                item.id === dlc.id ? { ...item, status: nextStatus } : item
                              )
                            );
                          }}
                          className="h-7 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-md px-2 text-[11px] text-[var(--text-primary)] shrink-0"
                        >
                          {STATUS_ORDER.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_META[s].label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setDlcs((prev) => prev.filter((item) => item.id !== dlc.id))}
                          aria-label="Remove DLC"
                          title="Remove DLC"
                          className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {section === 'achievements' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={newAchTitle}
                    onChange={(e) => setNewAchTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddAchievement();
                      }
                    }}
                    placeholder="Achievement title..."
                    className={`sm:col-span-4 ${inputCls}`}
                  />
                  <input
                    type="text"
                    value={newAchDesc}
                    onChange={(e) => setNewAchDesc(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddAchievement();
                      }
                    }}
                    placeholder="Description (optional)"
                    className={`sm:col-span-4 ${inputCls}`}
                  />
                  <input
                    type="date"
                    value={newAchDate}
                    disabled={!newAchUnlocked}
                    onChange={(e) => setNewAchDate(e.target.value)}
                    className={`sm:col-span-2 ${inputCls} font-num disabled:opacity-40`}
                  />
                  <label
                    title={newAchUnlocked ? 'Unlocked' : 'Locked'}
                    className="sm:col-span-1 h-8 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={newAchUnlocked}
                      onChange={(e) => setNewAchUnlocked(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleAddAchievement}
                    disabled={!newAchTitle.trim()}
                    title="Add achievement"
                    aria-label="Add achievement"
                    className="sm:col-span-1 h-8 inline-flex items-center justify-center rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {achievements.length > 0 && (
                  <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                    <span className="font-num shrink-0">
                      {unlockedAchCount}/{achievements.length} unlocked
                    </span>
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] transition-all"
                        style={{
                          width: `${Math.round((unlockedAchCount / achievements.length) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {achievements.length === 0 ? (
                  <div className="h-[220px] border border-dashed border-[var(--border-subtle)] rounded-xl flex flex-col items-center justify-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <Trophy className="w-5 h-5 opacity-45" />
                    <span>No achievements added.</span>
                  </div>
                ) : (
                  <div className="max-h-[195px] overflow-y-auto border border-[var(--border-subtle)] rounded-xl divide-y divide-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                    {achievements.map((ach) => (
                      <div
                        key={ach.id}
                        className="flex items-center justify-between gap-2.5 px-3 py-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setAchievements((prev) =>
                              prev.map((item) =>
                                item.id === ach.id
                                  ? {
                                      ...item,
                                      unlocked: !item.unlocked,
                                      unlockedAt: !item.unlocked
                                        ? item.unlockedAt || localTodayIso()
                                        : null,
                                    }
                                  : item
                              )
                            )
                          }
                          aria-label={ach.unlocked ? 'Mark locked' : 'Mark unlocked'}
                          className={`h-5 w-5 rounded-md border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                            ach.unlocked
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                              : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent hover:border-[var(--accent)]'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`font-medium truncate ${
                              ach.unlocked
                                ? 'text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {ach.title}
                          </div>
                          {ach.description && (
                            <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                              {ach.description}
                            </div>
                          )}
                        </div>
                        {ach.unlocked && ach.unlockedAt && (
                          <span className="text-[10.5px] font-num text-[var(--text-muted)] shrink-0">
                            {ach.unlockedAt}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setAchievements((prev) => prev.filter((item) => item.id !== ach.id))
                          }
                          aria-label="Remove achievement"
                          title="Remove achievement"
                          className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {section === 'preservation' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Storage Location</label>
                    <input
                      type="text"
                      value={storageLocation}
                      onChange={(e) => setStorageLocation(e.target.value)}
                      placeholder="HDD-02 / Shelf A-3"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Condition / Media</label>
                    <select
                      value={condition}
                      onChange={(e) => setCondition(e.target.value as PhysicalCondition)}
                      className={inputCls}
                    >
                      <option value="">Unspecified</option>
                      {PHYSICAL_CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Archive Version</label>
                    <input
                      type="text"
                      value={archiveVersion}
                      onChange={(e) => setArchiveVersion(e.target.value)}
                      placeholder="v1.12.3 (GOG)"
                      className={`${inputCls} font-num`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Serial / Catalog ID</label>
                    <input
                      type="text"
                      value={serialCode}
                      onChange={(e) => setSerialCode(e.target.value)}
                      placeholder="SLUS-20946"
                      className={`${inputCls} font-num`}
                    />
                  </div>
                </div>

                <label className="flex items-center gap-3 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                  <input
                    type="checkbox"
                    checked={verifiedBackup}
                    onChange={(e) => setVerifiedBackup(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <div>
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      Backup verified
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Confirmed intact on disk or physical shelf.
                    </div>
                  </div>
                </label>
              </div>
            )}

            {section === 'links' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder="Label"
                    className={`sm:col-span-4 ${inputCls}`}
                  />
                  <input
                    type="text"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddLink();
                      }
                    }}
                    placeholder="https://..."
                    className={`sm:col-span-7 ${inputCls}`}
                  />
                  <button
                    type="button"
                    onClick={handleAddLink}
                    title="Add link"
                    aria-label="Add link"
                    className="sm:col-span-1 h-8 inline-flex items-center justify-center rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {links.length === 0 ? (
                  <div className="h-[220px] border border-dashed border-[var(--border-subtle)] rounded-xl flex flex-col items-center justify-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <Link2 className="w-5 h-5 opacity-45" />
                    <span>No links added yet.</span>
                  </div>
                ) : (
                  <div className="max-h-[220px] overflow-y-auto border border-[var(--border-subtle)] rounded-xl divide-y divide-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                    {links.map((lk, idx) => (
                      <div
                        key={`${lk.url}-${idx}`}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-[var(--text-primary)] font-medium truncate">
                            {lk.label}
                          </div>
                          <div className="text-[var(--text-muted)] truncate font-num text-[10.5px]">
                            {lk.url}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove link"
                          title="Remove link"
                          className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pinned Footer: Cancel + subtle Auto-fill/Lookup icons on left, primary actions on right */}
          <div className="flex items-center justify-between gap-3 px-5 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
              >
                Cancel
              </button>
              <span className="h-4 w-px bg-[var(--border-subtle)] mx-0.5 shrink-0" />
              <button
                type="button"
                onClick={() => void handleCompleteInfo()}
                disabled={completingInfo || lookupLoading}
                title={completingInfo ? 'Auto-filling...' : 'Auto-fill missing info'}
                aria-label="Auto-fill missing info"
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-45 shrink-0"
              >
                {completingInfo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (lookupOpen) {
                    setLookupOpen(false);
                  } else {
                    void handleLookup();
                  }
                }}
                disabled={lookupLoading || completingInfo}
                title="Lookup metadata online"
                aria-label="Lookup metadata online"
                className={`h-7 w-7 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer disabled:opacity-45 shrink-0 ${
                  lookupOpen
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {lookupLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
              </button>
              {completeMessage && (
                <span
                  className="hidden sm:inline text-[10.5px] text-[var(--text-muted)] truncate max-w-[200px] ml-1"
                  title={completeMessage}
                >
                  {completeMessage}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isEdit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void submit(true)}
                  title="Save & Add Another"
                  aria-label="Save & Add Another"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="h-8 px-4 rounded-lg text-xs font-semibold btn-primary inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isEdit ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>{busy ? 'Saving...' : isEdit ? 'Save' : 'Add Game'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Floating Metadata Lookup Overlay (keeps modal height fixed with zero scroll) */}
        {lookupOpen && (
          <div className="absolute inset-0 z-40 bg-[var(--bg-surface)]/95 backdrop-blur-sm flex flex-col">
            <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-[var(--border-subtle)] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Online Metadata Lookup
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLookupOpen(false)}
                aria-label="Close lookup"
                className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[var(--bg-elevated)]/60">
              <div className="flex items-center gap-2">
                <select
                  value={lookupSource}
                  onChange={(e) => setLookupSource(e.target.value)}
                  className="h-7 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-md px-2 text-[11px] text-[var(--text-primary)]"
                >
                  <option value="all">All sources</option>
                  <option value="steam">Steam / CheapShark</option>
                  <option value="gog">GOG Catalog</option>
                  <option value="pcgamingwiki">PCGamingWiki</option>
                  <option value="wikidata">Wikidata / Wikipedia</option>
                  <option value="freetogame">FreeToGame</option>
                  {configuredKeySources.includes('rawg') && <option value="rawg">RAWG</option>}
                  {configuredKeySources.includes('igdb') && <option value="igdb">IGDB</option>}
                  {configuredKeySources.includes('steamgriddb') && (
                    <option value="steamgriddb">SteamGridDB</option>
                  )}
                  {configuredKeySources.includes('thegamesdb') && (
                    <option value="thegamesdb">TheGamesDB</option>
                  )}
                  {configuredKeySources.includes('mobygames') && (
                    <option value="mobygames">MobyGames</option>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void handleLookup()}
                  disabled={lookupLoading}
                  className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {lookupLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Search className="w-3 h-3" />
                  )}
                  <span>{lookupLoading ? 'Searching...' : 'Search'}</span>
                </button>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={lookupOverwrite}
                  onChange={(e) => setLookupOverwrite(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Overwrite existing</span>
              </label>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {lookupError && (
                <p className="text-xs text-[var(--text-secondary)] mb-2">{lookupError}</p>
              )}

              {lookupResults.length === 0 && !lookupLoading && !lookupError && (
                <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                  Click Search to query public metadata sources for &ldquo;{title.trim() || '...'}&rdquo;.
                </div>
              )}

              {lookupResults.length > 0 && (
                <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl bg-[var(--bg-elevated)] overflow-hidden">
                  {lookupResults.map((resItem) => (
                    <div
                      key={resItem.id}
                      className="p-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {resItem.cover ? (
                          <img
                            src={resItem.cover}
                            alt=""
                            className="w-8 h-11 card-corner-sm object-cover bg-[var(--bg-surface)] shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-11 card-corner-sm bg-[var(--bg-surface)] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {resItem.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {[resItem.source, resItem.releaseYear, resItem.developer]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={applyingId !== null}
                        onClick={() => void handleApplyLookup(resItem)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {applyingId === resItem.id ? '...' : 'Apply'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
