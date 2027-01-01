/**
 * @file src/components/ExperienceModal.tsx
 * Create/edit modal for play sessions (`ExperienceRecord`).
 * Defaults new session dates via `localTodayIso()` (local timezone), supports additive duration
 * presets, and saves on `Ctrl/Cmd+Enter` from the notes textarea.
 */
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { localTodayIso, uid } from '../constants';
import { ExperienceRecord, GameRecord } from '../types';

interface ExperienceModalProps {
  isOpen: boolean;
  game: GameRecord | null;
  experience?: ExperienceRecord | null;
  onClose: () => void;
  onSave: (exp: ExperienceRecord) => Promise<void>;
}

export function ExperienceModal({
  isOpen,
  game,
  experience = null,
  onClose,
  onSave,
}: ExperienceModalProps) {
  const isEdit = Boolean(experience);
  const [startedAt, setStartedAt] = useState('');
  const [finishedAt, setFinishedAt] = useState('');
  const [hours, setHours] = useState('');
  const [isReplay, setIsReplay] = useState(false);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (experience) {
      setStartedAt(experience.startedAt || '');
      setFinishedAt(experience.finishedAt || '');
      setHours(experience.hours != null ? String(experience.hours) : '');
      setIsReplay(Boolean(experience.isReplay));
      setNotes(experience.notes || '');
    } else {
      setStartedAt(localTodayIso());
      setFinishedAt('');
      setHours('');
      setIsReplay(false);
      setNotes('');
    }
  }, [isOpen, game?.id, experience]);

  if (!isOpen || !game) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        id: experience ? experience.id : uid(),
        gameId: game.id,
        startedAt: startedAt || null,
        finishedAt: finishedAt || null,
        hours: hours.trim() === '' ? null : Math.max(0, Number(hours)),
        isReplay,
        notes: notes.trim(),
        createdAt: experience ? experience.createdAt : new Date().toISOString(),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const addDuration = (delta: number) => {
    setHours((prev) => {
      const current = Number(prev);
      const base = Number.isFinite(current) && current > 0 ? current : 0;
      const next = Math.round((base + delta) * 10) / 10;
      return String(next);
    });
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
      <div className="w-full max-w-[520px] bg-[#111419] border border-white/[0.1] rounded-lg shadow-2xl overflow-hidden animate-modal-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 className="text-sm font-semibold text-[#F0F2F4] truncate mr-4">
            {isEdit ? 'Edit Session' : 'Log Session'} — {game.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                Start Date
              </label>
              <input
                type="date"
                value={startedAt}
                onChange={(e) => setStartedAt(e.target.value)}
                className="w-full bg-[#090B0E] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] focus:outline-none focus:border-[#3B93FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                Finish Date (optional)
              </label>
              <input
                type="date"
                value={finishedAt}
                onChange={(e) => setFinishedAt(e.target.value)}
                className="w-full bg-[#090B0E] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] focus:outline-none focus:border-[#3B93FF]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
                Duration (hours)
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                autoFocus
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                placeholder="0"
                className="w-full bg-[#090B0E] border border-white/[0.08] rounded-md px-3 py-2 text-sm font-num text-[#F0F2F4] focus:outline-none focus:border-[#3B93FF]"
              />
            </div>
            <div>
              <button
                type="button"
                onClick={() => setIsReplay((prev) => !prev)}
                className={`w-full py-2 px-3 rounded-md text-xs border transition-colors cursor-pointer ${
                  isReplay
                    ? 'bg-[#1F252F] border-white/25 text-[#F0F2F4]'
                    : 'bg-[#090B0E] border-white/[0.08] text-[#9CA3AC] hover:text-[#F0F2F4]'
                }`}
              >
                {isReplay ? 'Marked as replay' : 'Mark as replay'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 -mt-2">
            {[0.5, 1, 2, 3].map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => addDuration(step)}
                className="px-2 py-1 rounded text-[11px] font-num bg-[#090B0E] border border-white/[0.08] text-[#9CA3AC] hover:text-[#F0F2F4] hover:border-white/20 transition-colors cursor-pointer"
              >
                +{step}h
              </button>
            ))}
            {hours.trim() !== '' && (
              <button
                type="button"
                onClick={() => setHours('')}
                className="px-2 py-1 rounded text-[11px] text-[#6E7681] hover:text-[#F0F2F4] transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-[#9CA3AC]">
                Session Notes
              </label>
              <span className="text-[10px] text-[#6E7681]">Ctrl+Enter to save</span>
            </div>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !busy) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="Progress, milestones, or thoughts from this session..."
              className="w-full bg-[#090B0E] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#3B93FF]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
            >
              {isEdit ? 'Save Changes' : 'Save Session'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
