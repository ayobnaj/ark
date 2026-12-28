/**
 * @file src/components/CommandPalette.tsx
 * Keyboard-driven quick switcher (`Ctrl/Cmd+K`). Note: the header Command button was intentionally
 * removed to declutter the UI; keep this palette accessible via keyboard shortcut.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CustomListRecord, GameRecord, IpRecord, RouteId } from '../types';

interface CommandItem {
  label: string;
  hint?: string;
  type: string;
  run: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  games: GameRecord[];
  ips: IpRecord[];
  customLists?: CustomListRecord[];
  onClose: () => void;
  onNavigate: (
    route: RouteId,
    opts?: { gameId?: string; ipId?: string; listId?: string }
  ) => void;
  onAddGame: () => void;
  onAddIp: () => void;
  onAddList?: () => void;
  onShowShortcuts?: () => void;
  onPickRandomBacklog: () => void;
}

export function CommandPalette({
  isOpen,
  games,
  ips,
  customLists = [],
  onClose,
  onNavigate,
  onAddGame,
  onAddIp,
  onAddList,
  onShowShortcuts,
  onPickRandomBacklog,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelected(0);
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    itemRefs.current[selected]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, selected]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const out: CommandItem[] = [];
    const pages: { label: string; route: RouteId }[] = [
      { label: 'Home', route: 'dashboard' },
      { label: 'Library', route: 'library' },
      { label: 'Favorites', route: 'favorites' },
      { label: 'Franchises', route: 'ips' },
      { label: 'Lists', route: 'lists' },
      { label: 'History', route: 'history' },
      { label: 'Backlog', route: 'backlog' },
      { label: 'Compare', route: 'compare' },
      { label: 'Statistics', route: 'statistics' },
      { label: 'Suggested Games', route: 'suggestions' },
      { label: 'Settings', route: 'settings' },
    ];
    for (const p of pages) {
      if (!q || p.label.toLowerCase().includes(q)) {
        out.push({ label: p.label, type: 'Page', run: () => onNavigate(p.route) });
      }
    }
    for (const g of games) {
      const hay = [
        g.title,
        g.developer || '',
        g.publisher || '',
        ...(g.tags || []),
        ...(g.genres || []),
      ]
        .join(' ')
        .toLowerCase();
      if (!q || hay.includes(q)) {
        out.push({
          label: g.title,
          hint: g.developer || (g.releaseYear ? String(g.releaseYear) : undefined),
          type: 'Game',
          run: () => onNavigate('game', { gameId: g.id }),
        });
      }
    }
    for (const ip of ips) {
      if (!q || ip.name.toLowerCase().includes(q)) {
        out.push({
          label: ip.name,
          type: 'Franchise',
          run: () => onNavigate('ip', { ipId: ip.id }),
        });
      }
    }
    for (const lst of customLists) {
      if (!q || lst.name.toLowerCase().includes(q)) {
        out.push({
          label: lst.name,
          hint: lst.isRanked ? 'Ranked' : undefined,
          type: 'List',
          run: () => onNavigate('list', { listId: lst.id }),
        });
      }
    }
    if (!q || 'add game new title'.includes(q)) {
      out.push({ label: 'Add new game', type: 'Action', run: onAddGame });
    }
    if (!q || 'add franchise series collection ip new'.includes(q)) {
      out.push({ label: 'Create new franchise', type: 'Action', run: onAddIp });
    }
    if (onAddList && (!q || 'add list custom shelf ranked new'.includes(q))) {
      out.push({ label: 'Create new list', type: 'Action', run: onAddList });
    }
    if (onShowShortcuts && (!q || 'keyboard shortcuts help keys'.includes(q))) {
      out.push({ label: 'Keyboard shortcuts', hint: '?', type: 'Action', run: onShowShortcuts });
    }
    if (
      games.some((g) => g.status === 'backlog') &&
      (!q || 'random pick backlog suggest next'.includes(q))
    ) {
      out.push({
        label: 'Pick random game from backlog',
        type: 'Action',
        run: onPickRandomBacklog,
      });
    }
    return out.slice(0, 14);
  }, [query, games, ips, customLists, onNavigate, onAddGame, onAddIp, onAddList, onShowShortcuts, onPickRandomBacklog]);

  useEffect(() => {
    setSelected(0);
  }, [items.length]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[14vh] bg-black/65 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[520px] bg-[#1D2023] border border-white/[0.1] rounded-lg shadow-2xl overflow-hidden animate-modal-in">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSelected((prev) => Math.min(prev + 1, Math.max(0, items.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelected((prev) => Math.max(prev - 1, 0));
            } else if (e.key === 'Enter' && items[selected]) {
              e.preventDefault();
              onClose();
              items[selected].run();
            } else if (e.key === 'Escape') {
              onClose();
            }
          }}
          placeholder="Jump to game, page, franchise, list, or action..."
          className="w-full bg-transparent px-4 py-3 text-xs sm:text-sm text-[#F0F2F4] placeholder-[#6E7681] border-b border-white/[0.08] focus:outline-none"
        />
        <div role="listbox" className="max-h-[320px] overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#6E7681]">No matching results</div>
          ) : (
            items.map((item, idx) => (
              <button
                key={`${item.type}-${item.label}-${idx}`}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={idx === selected}
                onClick={() => {
                  onClose();
                  item.run();
                }}
                onMouseEnter={() => setSelected(idx)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-1.5 rounded-md text-xs sm:text-[13px] text-left transition-colors cursor-pointer ${
                  idx === selected
                    ? 'bg-[#2C3036] text-[#F0F2F4]'
                    : 'text-[#9CA3AC] hover:text-[#F0F2F4]'
                }`}
              >
                <div className="min-w-0 flex items-baseline gap-2">
                  <span className="truncate">{item.label}</span>
                  {item.hint && (
                    <span className="text-[11px] text-[#6E7681] truncate">{item.hint}</span>
                  )}
                </div>
                <span className="text-[11px] text-[#6E7681] shrink-0">{item.type}</span>
              </button>
            ))
          )}
        </div>
        <div className="px-3.5 py-2 border-t border-white/[0.06] bg-[#191C1F] flex items-center justify-between text-[10px] text-[#6E7681]">
          <span>↑↓ Navigate · Enter Open</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}
