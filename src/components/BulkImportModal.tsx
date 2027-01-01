/**
 * @file src/components/BulkImportModal.tsx
 * Offline bulk game importer (CSV/plain-text lines) with duplicate detection via `existingTitles`.
 */
import React, { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, ListPlus, Upload, X } from 'lucide-react';
import { COMMON_PLATFORMS, STATUS_META, STATUS_ORDER, uid } from '../constants';
import { GameRecord, GameStatus, IpRecord, OwnershipFormat, PhysicalCondition } from '../types';

interface BulkImportModalProps {
  isOpen: boolean;
  existingTitles: Set<string>;
  ips: IpRecord[];
  onClose: () => void;
  onImport: (games: GameRecord[], skippedDuplicates: number) => Promise<void>;
}

function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function parseStatus(val: string | undefined, fallback: GameStatus): GameStatus {
  const raw = (val || '').trim().toLowerCase();
  if (raw === 'playing') return 'playing';
  if (raw === 'completed' || raw === 'done' || raw === 'finished') return 'completed';
  if (raw === 'backlog' || raw === 'planned') return 'backlog';
  if (raw === 'paused' || raw === 'on hold') return 'paused';
  if (raw === 'dropped' || raw === 'abandoned') return 'dropped';
  return fallback;
}

function parseFormat(val: string | undefined): OwnershipFormat {
  const raw = (val || '').trim().toLowerCase();
  if (raw === 'digital') return 'Digital';
  if (raw === 'physical') return 'Physical';
  if (raw === 'subscription') return 'Subscription';
  if (raw === 'emulated') return 'Emulated';
  if (raw === 'other') return 'Other';
  return '';
}

function parseCondition(val: string | undefined): PhysicalCondition {
  const raw = (val || '').trim().toLowerCase();
  if (raw === 'sealed') return 'Sealed';
  if (raw === 'complete in box' || raw === 'cib') return 'Complete in Box';
  if (raw === 'disc / cart only' || raw === 'loose') return 'Disc / Cart Only';
  if (raw === 'digital backup') return 'Digital Backup';
  if (raw === 'drm-free installer' || raw === 'drm-free') return 'DRM-Free Installer';
  return '';
}

function splitSlashList(val: string | undefined): string[] {
  if (!val) return [];
  return val
    .split(/[\/;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeKey(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function BulkImportModal({
  isOpen,
  existingTitles,
  ips,
  onClose,
  onImport,
}: BulkImportModalProps) {
  const [mode, setMode] = useState<'list' | 'csv'>('list');
  const [titlesText, setTitlesText] = useState('');
  const [defaultStatus, setDefaultStatus] = useState<GameStatus>('backlog');
  const [defaultPlatform, setDefaultPlatform] = useState('PC');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [csvFilename, setCsvFilename] = useState('');
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const ipByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const ip of ips) {
      map.set(ip.name.trim().toLowerCase(), ip.id);
    }
    return map;
  }, [ips]);

  const preview = useMemo(() => {
    const now = new Date().toISOString();
    const seen = new Set<string>(skipDuplicates ? existingTitles : []);
    const ready: GameRecord[] = [];
    let skipped = 0;

    if (mode === 'list') {
      const lines = titlesText
        .split(/\r?\n/)
        .map((l) => l.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, '').trim())
        .filter(Boolean);

      for (const title of lines) {
        const key = normalizeKey(title);
        if (!key) continue;
        if (seen.has(key)) {
          skipped += 1;
          continue;
        }
        seen.add(key);
        ready.push({
          id: uid(),
          title,
          cover: '',
          background: '',
          platforms: defaultPlatform ? [defaultPlatform] : [],
          edition: '',
          genres: [],
          status: defaultStatus,
          personalScore: null,
          notes: '',
          ipId: null,
          createdAt: now,
          updatedAt: now,
          releaseYear: null,
          developer: '',
          publisher: '',
          format: '',
          storefront: '',
          completionType: '',
          tags: [],
          isFavorite: false,
          acquiredAt: null,
          pricePaid: null,
          region: '',
          language: '',
          links: [],
          dlcs: [],
          diary: [],
          preservation: {
            storageLocation: '',
            condition: '',
            archiveVersion: '',
            serialCode: '',
            verifiedBackup: false,
          },
        });
      }
      return { ready, skipped, detectedColumns: [] as string[] };
    }

    if (!csvText.trim()) {
      return { ready, skipped, detectedColumns: [] as string[] };
    }

    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      return { ready, skipped, detectedColumns: rows[0] || [] };
    }

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));

    const titleIdx = idx(['title', 'name', 'game', 'game title']);
    if (titleIdx === -1) {
      return { ready, skipped, detectedColumns: rows[0], missingTitleCol: true };
    }

    const statusIdx = idx(['status']);
    const scoreIdx = idx(['score', 'rating', 'personal score']);
    const favIdx = idx(['favorite', 'starred']);
    const yearIdx = idx(['release year', 'year']);
    const devIdx = idx(['developer', 'dev']);
    const pubIdx = idx(['publisher']);
    const formatIdx = idx(['format', 'ownership']);
    const storeIdx = idx(['storefront', 'store']);
    const platformIdx = idx(['platforms', 'platform']);
    const editionIdx = idx(['edition']);
    const regionIdx = idx(['region']);
    const langIdx = idx(['language', 'lang']);
    const genresIdx = idx(['genres', 'genre']);
    const tagsIdx = idx(['tags', 'tag']);
    const franchiseIdx = idx(['franchise', 'collection', 'ip']);
    const acquiredIdx = idx(['acquired', 'purchase date']);
    const priceIdx = idx(['price paid', 'price']);
    const locIdx = idx(['storage location', 'location']);
    const condIdx = idx(['condition']);
    const verIdx = idx(['archive version', 'version']);
    const serialIdx = idx(['serial code', 'serial']);
    const backupIdx = idx(['backup verified', 'verified']);
    const estMainIdx = idx(['main hours', 'est main', 'est. main']);
    const estExtrasIdx = idx(['extras hours', 'est extras', 'est. extras']);
    const estCompIdx = idx(['100% hours', 'completionist hours', 'est 100%']);
    const notesIdx = idx(['notes', 'note']);

    for (let r = 1; r < rows.length; r += 1) {
      const cols = rows[r];
      const title = (cols[titleIdx] || '').trim();
      if (!title) continue;
      const key = normalizeKey(title);
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }
      seen.add(key);

      const scoreRaw = scoreIdx >= 0 ? Number(cols[scoreIdx]) : NaN;
      const yearRaw = yearIdx >= 0 ? Number(cols[yearIdx]) : NaN;
      const priceRaw = priceIdx >= 0 ? Number(String(cols[priceIdx]).replace(/[^0-9.-]/g, '')) : NaN;
      const platforms =
        platformIdx >= 0 && cols[platformIdx]
          ? splitSlashList(cols[platformIdx])
          : defaultPlatform
            ? [defaultPlatform]
            : [];
      const franchiseName =
        franchiseIdx >= 0 ? (cols[franchiseIdx] || '').trim().toLowerCase() : '';
      const verifiedRaw = backupIdx >= 0 ? (cols[backupIdx] || '').trim().toLowerCase() : '';
      const favRaw = favIdx >= 0 ? (cols[favIdx] || '').trim().toLowerCase() : '';

      const parseOptHours = (colIdx: number) => {
        if (colIdx < 0 || !cols[colIdx]) return null;
        const val = Number(cols[colIdx]);
        return Number.isFinite(val) && val >= 0 ? Math.round(val * 10) / 10 : null;
      };
      const estMain = parseOptHours(estMainIdx);
      const estExtras = parseOptHours(estExtrasIdx);
      const estComp = parseOptHours(estCompIdx);

      ready.push({
        id: uid(),
        title,
        cover: '',
        background: '',
        platforms,
        edition: editionIdx >= 0 ? cols[editionIdx] || '' : '',
        genres: genresIdx >= 0 ? splitSlashList(cols[genresIdx]) : [],
        status: statusIdx >= 0 ? parseStatus(cols[statusIdx], defaultStatus) : defaultStatus,
        personalScore:
          Number.isFinite(scoreRaw) && scoreRaw >= 0 && scoreRaw <= 10 ? scoreRaw : null,
        notes: notesIdx >= 0 ? cols[notesIdx] || '' : '',
        ipId: franchiseName ? ipByName.get(franchiseName) || null : null,
        createdAt: now,
        updatedAt: now,
        releaseYear:
          Number.isFinite(yearRaw) && yearRaw >= 1950 && yearRaw <= 2100
            ? Math.round(yearRaw)
            : null,
        developer: devIdx >= 0 ? cols[devIdx] || '' : '',
        publisher: pubIdx >= 0 ? cols[pubIdx] || '' : '',
        format: formatIdx >= 0 ? parseFormat(cols[formatIdx]) : '',
        storefront: storeIdx >= 0 ? cols[storeIdx] || '' : '',
        completionType: '',
        tags: tagsIdx >= 0 ? splitSlashList(cols[tagsIdx]) : [],
        isFavorite: favRaw === 'yes' || favRaw === 'true' || favRaw === '1',
        acquiredAt: acquiredIdx >= 0 && cols[acquiredIdx] ? cols[acquiredIdx] : null,
        pricePaid: Number.isFinite(priceRaw) && priceRaw >= 0 ? priceRaw : null,
        region: regionIdx >= 0 ? cols[regionIdx] || '' : '',
        language: langIdx >= 0 ? cols[langIdx] || '' : '',
        links: [],
        dlcs: [],
        diary: [],
        preservation: {
          storageLocation: locIdx >= 0 ? cols[locIdx] || '' : '',
          condition: condIdx >= 0 ? parseCondition(cols[condIdx]) : '',
          archiveVersion: verIdx >= 0 ? cols[verIdx] || '' : '',
          serialCode: serialIdx >= 0 ? cols[serialIdx] || '' : '',
          verifiedBackup: verifiedRaw === 'yes' || verifiedRaw === 'true' || verifiedRaw === '1',
        },
        timeEstimate:
          estMain != null || estExtras != null || estComp != null
            ? { mainHours: estMain, extrasHours: estExtras, completionistHours: estComp }
            : undefined,
      });
    }

    return { ready, skipped, detectedColumns: rows[0], missingTitleCol: false };
  }, [
    mode,
    titlesText,
    csvText,
    defaultStatus,
    defaultPlatform,
    skipDuplicates,
    existingTitles,
    ipByName,
  ]);

  if (!isOpen) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const text = await file.text();
      setCsvFilename(file.name);
      setCsvText(text);
    } catch {
      setError('Could not read that CSV file.');
    }
  };

  const handleSubmit = async () => {
    if (preview.ready.length === 0) return;
    setBusy(true);
    setError('');
    try {
      await onImport(preview.ready, preview.skipped);
      setTitlesText('');
      setCsvText('');
      setCsvFilename('');
      onClose();
    } catch {
      setError('Failed to save imported games.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-[#111419] border border-white/[0.1] rounded-lg overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-[#F0F2F4]">Bulk Import Games</h2>
            <p className="text-[11px] text-[#6E7681] mt-0.5">
              Add many games offline from a plain title list or a CSV spreadsheet.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex items-center gap-5 border-b border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              setMode('list');
              setError('');
            }}
            className={`relative pb-2.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              mode === 'list' ? 'text-[#F0F2F4]' : 'text-[#6E7681] hover:text-[#9CA3AC]'
            }`}
          >
            <ListPlus className="w-3.5 h-3.5" />
            Paste Titles
            {mode === 'list' && (
              <span className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#F0F2F4]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('csv');
              setError('');
            }}
            className={`relative pb-2.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              mode === 'csv' ? 'text-[#F0F2F4]' : 'text-[#6E7681] hover:text-[#9CA3AC]'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            CSV File
            {mode === 'csv' && (
              <span className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#F0F2F4]" />
            )}
          </button>
        </div>

        <div className="p-5 space-y-4">
          {mode === 'list' ? (
            <div>
              <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                One game title per line
              </label>
              <textarea
                rows={7}
                value={titlesText}
                onChange={(e) => setTitlesText(e.target.value)}
                placeholder={'Chrono Trigger\nHollow Knight\nDisco Elysium\nOuter Wilds'}
                className="w-full bg-[#090B0E] border border-white/[0.08] rounded-md px-3 py-2.5 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#3B93FF] resize-y leading-6"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void handleFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full py-6 px-4 rounded-md border border-dashed border-white/[0.15] hover:border-white/[0.3] bg-[#090B0E] text-xs text-[#9CA3AC] hover:text-[#F0F2F4] flex flex-col items-center gap-2 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>{csvFilename || 'Choose a CSV file (must include a Title column)'}</span>
              </button>
              {preview.detectedColumns.length > 0 && (
                <p className="text-[11px] text-[#6E7681] leading-5">
                  Detected columns:{' '}
                  <span className="text-[#9CA3AC]">{preview.detectedColumns.join(', ')}</span>
                </p>
              )}
              {'missingTitleCol' in preview && preview.missingTitleCol && (
                <p className="text-xs text-[#E89B9B]">
                  No "Title" column found. Rename your game title column to Title or Name.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                Default Status
              </label>
              <select
                value={defaultStatus}
                onChange={(e) => setDefaultStatus(e.target.value as GameStatus)}
                className="w-full bg-[#090B0E] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4]"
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
                Default Platform
              </label>
              <select
                value={defaultPlatform}
                onChange={(e) => setDefaultPlatform(e.target.value)}
                className="w-full bg-[#090B0E] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4]"
              >
                <option value="">None</option>
                {COMMON_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#9CA3AC] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="accent-[#F0F2F4]"
            />
            <span>Skip duplicate titles already in your archive</span>
          </label>

          {error && <p className="text-xs text-[#E89B9B]">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
            <span className="text-xs text-[#9CA3AC] font-num">
              {preview.ready.length} ready to import
              {preview.skipped > 0 ? ` · ${preview.skipped} duplicates skipped` : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-3.5 py-2 rounded-md text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={busy || preview.ready.length === 0}
                className="px-4 py-2 rounded-md text-xs font-semibold btn-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {busy
                  ? 'Importing...'
                  : `Import ${preview.ready.length > 0 ? preview.ready.length : ''}`.trim()}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
