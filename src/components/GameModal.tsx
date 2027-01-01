/**
 * @file src/components/GameModal.tsx
 * Full create/edit form for `GameRecord` entries. Local image uploads go through `compressImageFile()`.
 * External metadata Lookup calls `/api/metadata/search` ONLY when the `metadataApis` plugin is
 * enabled AND the user explicitly clicks Lookup (never automatically on open or typing).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, RefreshCw, Search, Star, Trash2, X } from 'lucide-react';
import {
  COMMON_PLATFORMS,
  COMMON_REGIONS,
  COMMON_STOREFRONTS,
  COMPLETION_TYPES,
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
  CompletionType,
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

type ModalSection = 'basic' | 'metadata' | 'preservation' | 'links';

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

  // Offline suggestions from the bundled 100 famous games list
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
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
    setLookupOpen(false);
    setSuggestionsOpen(false);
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

  const titleSuggestions = useMemo(() => {
    if (isEdit) return [];
    const source = suggestionsList.length > 0 ? suggestionsList : fallbackCatalog;
    const q = title.trim().toLowerCase();
    if (!q) {
      const notAdded = source.filter(
        (item) => !existingTitles?.has(item.title.trim().toLowerCase())
      );
      return (notAdded.length > 0 ? notAdded : source).slice(0, 8);
    }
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
    return [...prefix, ...contains].slice(0, 8);
  }, [isEdit, title, existingTitles, suggestionsList]);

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
      dlcs: isEdit && game?.dlcs ? game.dlcs : [],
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
        setSection('basic');
        window.setTimeout(() => titleRef.current?.focus(), 40);
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[660px] max-h-[90vh] bg-[#1D2023] border border-white/[0.1] rounded-lg shadow-2xl flex flex-col overflow-hidden animate-modal-in">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-[#F0F2F4]">
              {isEdit ? 'Edit Game' : 'Add Game'}
            </h2>
            <button
              type="button"
              onClick={() => setIsFavorite((prev) => !prev)}
              title={isFavorite ? 'Remove from Favorites' : 'Mark as Favorite'}
              className={`inline-flex items-center gap-1 text-xs cursor-pointer transition-colors ${
                isFavorite ? 'text-[#E3B864]' : 'text-[#6E7681] hover:text-[#9CA3AC]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-[#E3B864]' : ''}`} />
              <span>{isFavorite ? 'Favorite' : 'Star'}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-5 px-5 border-b border-white/[0.08] shrink-0 overflow-x-auto">
          {(
            [
              { id: 'basic', label: 'General' },
              { id: 'metadata', label: 'Catalog Details' },
              { id: 'preservation', label: 'Preservation' },
              { id: 'links', label: `Links (${links.length})` },
            ] as const
          ).map((t) => {
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`relative py-2.5 text-xs font-medium cursor-pointer transition-colors ${
                  active ? 'text-[#F0F2F4]' : 'text-[#6E7681] hover:text-[#9CA3AC]'
                }`}
              >
                {t.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#F0F2F4]" />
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
          className="overflow-y-auto p-5 space-y-4 flex-1"
        >
          {error && (
            <div className="px-3.5 py-2.5 rounded-md bg-[#D96B6B]/15 border border-[#D96B6B]/40 text-xs text-[#E89B9B]">
              {error}
            </div>
          )}

          {section === 'basic' && (
            <>
              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <label className="block text-xs font-medium text-[#9CA3AC]">
                    Title *
                  </label>
                  <div className="flex items-center gap-3">
                    {!isEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setSuggestionsOpen((prev) => !prev);
                          setLookupOpen(false);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                      >
                        <span>
                          {suggestionsOpen
                            ? 'Hide Suggestions'
                            : `Suggestions (${suggestionsList.length})`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCompleteInfo()}
                      disabled={completingInfo || lookupLoading}
                      title="Fetch and fill missing info from free game databases (manual click only)"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7AB0F5] hover:text-[#9AC5F8] cursor-pointer disabled:opacity-50"
                    >
                      {completingInfo ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>{completingInfo ? 'Completing...' : 'Complete Info'}</span>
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
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer disabled:opacity-50"
                    >
                      {lookupLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Search className="w-3 h-3" />
                      )}
                      <span>Lookup</span>
                    </button>
                  </div>
                </div>
                <input
                  ref={titleRef}
                  type="text"
                  required
                  value={title}
                  onFocus={() => {
                    if (!isEdit && !lookupOpen) setSuggestionsOpen(true);
                  }}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (!isEdit) setSuggestionsOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && suggestionsOpen) {
                      e.stopPropagation();
                      setSuggestionsOpen(false);
                    }
                  }}
                  placeholder="e.g. Elden Ring or BG3"
                  className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                />
                {completeMessage && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#9CA3AC]">
                    <span>{completeMessage}</span>
                    {lookupResults.length > 1 && !lookupOpen && (
                      <button
                        type="button"
                        onClick={() => setLookupOpen(true)}
                        className="text-[#7AB0F5] hover:underline shrink-0 cursor-pointer"
                      >
                        Pick another
                      </button>
                    )}
                  </div>
                )}

                {!isEdit && suggestionsOpen && titleSuggestions.length > 0 && (
                  <div className="mt-2 rounded-md bg-[#16181A] border border-white/[0.1] overflow-hidden">
                    <div className="px-3 py-1.5 flex items-center justify-between border-b border-white/[0.06] bg-[#191C1F]">
                      <span className="text-[11px] text-[#6E7681]">
                        Offline suggestions — fills title, developer &amp; year
                      </span>
                      <button
                        type="button"
                        onClick={() => setSuggestionsOpen(false)}
                        className="text-[11px] text-[#6E7681] hover:text-[#F0F2F4] cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06]">
                      {titleSuggestions.map((entry) => {
                        const alreadyAdded = existingTitles?.has(
                          entry.title.trim().toLowerCase()
                        );
                        return (
                          <button
                            key={`${entry.title}-${entry.releaseYear}`}
                            type="button"
                            onClick={() => handleApplySuggestion(entry)}
                            className="w-full text-left px-3 py-2 flex items-center justify-between gap-3 hover:bg-[#1D2023] transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#F0F2F4] truncate">
                                {entry.title}
                                {entry.aliases && entry.aliases.length > 0 && (
                                  <span className="ml-1.5 text-[10px] font-normal text-[#6E7681]">
                                    {entry.aliases.slice(0, 2).join(', ')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#6E7681] truncate">
                                {entry.developer}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {alreadyAdded && (
                                <span className="text-[10px] text-[#6E7681]">Added</span>
                              )}
                              <span className="text-[11px] font-num text-[#9CA3AC]">
                                {entry.releaseYear}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {lookupOpen && (
                  <div className="mt-2.5 p-3 rounded-md bg-[#16181A] border border-white/[0.1] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <select
                          value={lookupSource}
                          onChange={(e) => setLookupSource(e.target.value)}
                          className="bg-[#1D2023] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-[#F0F2F4]"
                        >
                          <option value="all">All connected sources</option>
                          <option value="steam">Steam / CheapShark</option>
                          <option value="gog">GOG Catalog</option>
                          <option value="pcgamingwiki">PCGamingWiki</option>
                          <option value="wikidata">Wikidata / Wikipedia</option>
                          <option value="freetogame">FreeToGame</option>
                          {configuredKeySources.includes('rawg') && (
                            <option value="rawg">RAWG (server key)</option>
                          )}
                          {configuredKeySources.includes('igdb') && (
                            <option value="igdb">IGDB (server key)</option>
                          )}
                          {configuredKeySources.includes('steamgriddb') && (
                            <option value="steamgriddb">SteamGridDB (server key)</option>
                          )}
                          {configuredKeySources.includes('thegamesdb') && (
                            <option value="thegamesdb">TheGamesDB (server key)</option>
                          )}
                          {configuredKeySources.includes('mobygames') && (
                            <option value="mobygames">MobyGames (server key)</option>
                          )}
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleLookup()}
                          disabled={lookupLoading}
                          className="px-2.5 py-1 rounded bg-[#24282C] hover:bg-[#2C3036] text-[11px] text-[#F0F2F4] cursor-pointer disabled:opacity-50"
                        >
                          {lookupLoading ? 'Searching...' : 'Search'}
                        </button>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#9CA3AC] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={lookupOverwrite}
                            onChange={(e) => setLookupOverwrite(e.target.checked)}
                            className="accent-[#F0F2F4]"
                          />
                          <span>Overwrite filled</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setLookupOpen(false)}
                          className="text-[11px] text-[#6E7681] hover:text-[#F0F2F4] cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>

                    {lookupError && (
                      <p className="text-[11px] text-[#9CA3AC]">{lookupError}</p>
                    )}

                    {lookupResults.length > 0 && (
                      <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.06] border border-white/[0.06] rounded">
                        {lookupResults.map((resItem) => (
                          <div
                            key={resItem.id}
                            className="p-2.5 flex items-center justify-between gap-3 hover:bg-[#1D2023]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {resItem.cover ? (
                                <img
                                  src={resItem.cover}
                                  alt=""
                                  className="w-8 h-11 rounded object-cover bg-[#1D2023] shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-11 rounded bg-[#24282C] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-[#F0F2F4] truncate">
                                  {resItem.title}
                                </div>
                                <div className="text-[11px] text-[#6E7681] truncate">
                                  {[
                                    resItem.source,
                                    resItem.releaseYear,
                                    resItem.developer,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={applyingId !== null}
                              onClick={() => void handleApplyLookup(resItem)}
                              className="px-2.5 py-1 rounded text-[11px] font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              {applyingId === resItem.id ? 'Loading...' : 'Apply'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Cover Art (2:3)
                  </label>
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-[52px] h-[74px] rounded-md bg-[#16181A] border overflow-hidden shrink-0 flex items-center justify-center text-[10px] text-[#6E7681] ${
                        cover ? 'border-white/15 border-solid' : 'border-dashed border-white/15'
                      }`}
                    >
                      {cover ? (
                        <img
                          src={cover}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        '2:3'
                      )}
                    </div>
                    <div className="flex-1 space-y-2 min-w-0">
                      <div className="flex items-center gap-2">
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
                          className="px-3 py-1.5 rounded-md bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          Upload
                        </button>
                        {cover && (cover.startsWith('http://') || cover.startsWith('https://')) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveCoverOffline()}
                            title="Embed this image locally inside your portable archive"
                            className="text-xs text-[#7AB0F5] hover:underline cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            Save Offline
                          </button>
                        )}
                        {cover && (
                          <button
                            type="button"
                            onClick={() => {
                              setCover('');
                              setCoverUrlInput('');
                            }}
                            className="text-xs text-[#D96B6B] hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={coverUrlInput}
                        onChange={(e) => {
                          const v = e.target.value;
                          setCoverUrlInput(v);
                          setCover(v.trim());
                        }}
                        placeholder="Or paste image URL"
                        className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
                    {PRESET_COVERS.map((p) => (
                      <button
                        key={p.url}
                        type="button"
                        onClick={() => {
                          setCover(p.url);
                          setCoverUrlInput('');
                        }}
                        className={`text-[11px] cursor-pointer transition-colors ${
                          cover === p.url
                            ? 'text-[#F0F2F4] underline underline-offset-4'
                            : 'text-[#6E7681] hover:text-[#9CA3AC]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Backdrop (16:9)
                  </label>
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-[104px] h-[58px] rounded-md bg-[#16181A] border overflow-hidden shrink-0 flex items-center justify-center text-[10px] text-[#6E7681] ${
                        background ? 'border-white/15 border-solid' : 'border-dashed border-white/15'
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
                    </div>
                    <div className="flex flex-col items-start gap-1.5">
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
                        className="px-3 py-1.5 rounded-md bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        Upload
                      </button>
                      {background && (
                        <button
                          type="button"
                          onClick={() => setBackground('')}
                          className="text-xs text-[#D96B6B] hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as GameStatus)}
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
                  >
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_META[s].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Completion
                  </label>
                  <select
                    value={completionType}
                    onChange={(e) => setCompletionType(e.target.value as CompletionType)}
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
                  >
                    <option value="">Unspecified</option>
                    {COMPLETION_TYPES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Score (0–10)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={personalScore}
                    onChange={(e) => setPersonalScore(e.target.value)}
                    placeholder="—"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                  Franchise
                </label>
                {creatingNewIp ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newIpName}
                      onChange={(e) => setNewIpName(e.target.value)}
                      placeholder="New franchise name..."
                      className="flex-1 bg-[#16181A] border border-[#5B9BF0] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingNewIp(false);
                        setNewIpName('');
                      }}
                      className="px-3 py-2 text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                    >
                      Cancel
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
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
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

              <div>
                <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                  Platforms
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_PLATFORMS.map((p) => {
                    const selected = platforms.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => togglePlatform(p)}
                        className={`px-3 py-1 rounded-md text-xs border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#2C3036] border-white/25 text-[#F0F2F4]'
                            : 'bg-[#16181A] border-white/[0.08] text-[#9CA3AC] hover:text-[#F0F2F4]'
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                  Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Personal thoughts, memories, or archival notes..."
                  className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0] resize-y"
                />
              </div>
            </>
          )}

          {section === 'metadata' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Release Year
                  </label>
                  <input
                    type="number"
                    min={1950}
                    max={2099}
                    value={releaseYear}
                    onChange={(e) => setReleaseYear(e.target.value)}
                    placeholder="e.g. 2022"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Edition
                  </label>
                  <input
                    type="text"
                    value={edition}
                    onChange={(e) => setEdition(e.target.value)}
                    placeholder="e.g. Deluxe Edition, Remastered"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Developer
                  </label>
                  <input
                    type="text"
                    value={developer}
                    onChange={(e) => setDeveloper(e.target.value)}
                    placeholder="e.g. FromSoftware"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Publisher
                  </label>
                  <input
                    type="text"
                    value={publisher}
                    onChange={(e) => setPublisher(e.target.value)}
                    placeholder="e.g. Bandai Namco"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Ownership Format
                  </label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as OwnershipFormat)}
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
                  >
                    <option value="">Unspecified</option>
                    {OWNERSHIP_FORMATS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Storefront / Source
                  </label>
                  <input
                    type="text"
                    list="storefront-suggestions"
                    value={storefront}
                    onChange={(e) => setStorefront(e.target.value)}
                    placeholder="e.g. Steam, GOG, Physical Shelf"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                  <datalist id="storefront-suggestions">
                    {COMMON_STOREFRONTS.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Acquired Date
                  </label>
                  <input
                    type="date"
                    value={acquiredAt}
                    onChange={(e) => setAcquiredAt(e.target.value)}
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Price Paid (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    value={pricePaid}
                    onChange={(e) => setPricePaid(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Genres (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={genresText}
                    onChange={(e) => setGenresText(e.target.value)}
                    placeholder="Action, RPG, Indie"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Custom Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="Co-op, Short, Soulslike"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Region
                  </label>
                  <input
                    type="text"
                    list="region-suggestions"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="Worldwide, US / NTSC, EU / PAL..."
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                  <datalist id="region-suggestions">
                    {COMMON_REGIONS.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Language
                  </label>
                  <input
                    type="text"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    placeholder="English, Japanese, Multi..."
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
              </div>

              {timeEstimatesEnabled && (
                <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[#F0F2F4]">
                      Time Estimates (Hours)
                    </label>
                    <span className="text-[11px] text-[#6E7681]">Manual · Plugin</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#9CA3AC] mb-1">
                        Main Story
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={estMainHours}
                        onChange={(e) => setEstMainHours(e.target.value)}
                        placeholder="e.g. 20"
                        className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#9CA3AC] mb-1">
                        Main + Extras
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={estExtrasHours}
                        onChange={(e) => setEstExtrasHours(e.target.value)}
                        placeholder="e.g. 32"
                        className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#9CA3AC] mb-1">
                        100%
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={estCompHours}
                        onChange={(e) => setEstCompHours(e.target.value)}
                        placeholder="e.g. 50"
                        className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {section === 'preservation' && (
            <div className="space-y-4">
              <p className="text-xs text-[#9CA3AC] leading-5">
                Track physical condition, backup drive location, installer version, and verification status for offline preservation.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Storage Location
                  </label>
                  <input
                    type="text"
                    value={storageLocation}
                    onChange={(e) => setStorageLocation(e.target.value)}
                    placeholder="e.g. HDD-02 / Shelf A-3"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Condition / Media Type
                  </label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as PhysicalCondition)}
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Archive Version / Build
                  </label>
                  <input
                    type="text"
                    value={archiveVersion}
                    onChange={(e) => setArchiveVersion(e.target.value)}
                    placeholder="e.g. v1.12.3 (GOG)"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                    Serial / Catalog ID
                  </label>
                  <input
                    type="text"
                    value={serialCode}
                    onChange={(e) => setSerialCode(e.target.value)}
                    placeholder="e.g. SLUS-20946"
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-md border border-white/[0.08] bg-[#16181A] cursor-pointer hover:border-white/[0.15] transition-colors">
                <input
                  type="checkbox"
                  checked={verifiedBackup}
                  onChange={(e) => setVerifiedBackup(e.target.checked)}
                  className="mt-0.5 accent-[#5B9BF0]"
                />
                <div>
                  <div className="text-xs font-medium text-[#F0F2F4]">Backup verified</div>
                  <div className="text-[11px] text-[#6E7681] mt-0.5">
                    Confirm that the physical media or offline installer copy has been checked and is intact.
                  </div>
                </div>
              </label>
            </div>
          )}

          {section === 'links' && (
            <div className="space-y-4">
              <p className="text-xs text-[#9CA3AC] leading-5">
                Keep archival reference links such as wikis, guides, soundtrack pages, or preservation notes.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <input
                  type="text"
                  value={newLinkLabel}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                  placeholder="Label (e.g. PCGamingWiki)"
                  className="sm:col-span-2 bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                />
                <input
                  type="text"
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="sm:col-span-2 bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                />
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>

              {links.length === 0 ? (
                <div className="py-8 border border-white/[0.08] rounded-md text-center text-xs text-[#6E7681]">
                  No reference links added yet.
                </div>
              ) : (
                <div className="border border-white/[0.08] rounded-md divide-y divide-white/[0.06] bg-[#16181A]">
                  {links.map((lk, idx) => (
                    <div
                      key={`${lk.url}-${idx}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-[#F0F2F4] font-medium truncate">{lk.label}</div>
                        <div className="text-[#6E7681] truncate font-num text-[11px]">
                          {lk.url}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setLinks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove link"
                        className="p-1 text-[#6E7681] hover:text-[#D96B6B] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#2C3036] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {!isEdit && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void submit(true)}
                className="px-4 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] transition-colors cursor-pointer"
              >
                Save & Add Another
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saving...' : isEdit ? 'Save Changes' : 'Add to Archive'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
