/**
 * @file src/components/CustomListModal.tsx
 * Create/edit modal for user-curated custom collections (`CustomListRecord`, ranked or unranked).
 */
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { uid } from '../constants';
import { CustomListRecord } from '../types';

interface CustomListModalProps {
  isOpen: boolean;
  list: CustomListRecord | null;
  onClose: () => void;
  onSave: (list: CustomListRecord) => Promise<void>;
}

export function CustomListModal({
  isOpen,
  list,
  onClose,
  onSave,
}: CustomListModalProps) {
  const isEdit = Boolean(list);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isRanked, setIsRanked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (list) {
      setName(list.name);
      setDescription(list.description || '');
      setIsRanked(Boolean(list.isRanked));
    } else {
      setName('');
      setDescription('');
      setIsRanked(false);
    }
    window.setTimeout(() => nameRef.current?.focus(), 50);
  }, [isOpen, list]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('List name is required.');
      nameRef.current?.focus();
      return;
    }
    const now = new Date().toISOString();
    const record: CustomListRecord = {
      id: isEdit && list ? list.id : uid(),
      name: trimmed,
      description: description.trim(),
      isRanked,
      gameIds: isEdit && list ? [...list.gameIds] : [],
      createdAt: isEdit && list ? list.createdAt : now,
      updatedAt: now,
    };
    setBusy(true);
    try {
      await onSave(record);
      onClose();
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
      <div className="w-full max-w-[460px] bg-[#1D2023] border border-white/[0.1] rounded-lg shadow-2xl overflow-hidden animate-modal-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 className="text-sm font-semibold text-[#F0F2F4]">
            {isEdit ? 'Edit List' : 'New Custom List'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-md bg-[#D96B6B]/15 border border-[#D96B6B]/40 text-xs text-[#E89B9B]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
              List Name *
            </label>
            <input
              ref={nameRef}
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Top 10 RPGs, Weekend Picks"
              className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#9CA3AC] mb-1.5">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note about what belongs in this list..."
              className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0] resize-y"
            />
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-md border border-white/[0.08] bg-[#16181A] cursor-pointer hover:border-white/[0.15] transition-colors">
            <input
              type="checkbox"
              checked={isRanked}
              onChange={(e) => setIsRanked(e.target.checked)}
              className="mt-0.5 accent-[#5B9BF0]"
            />
            <div>
              <div className="text-xs font-medium text-[#F0F2F4]">Ranked list</div>
              <div className="text-[11px] text-[#6E7681] mt-0.5">
                Show numbered positions (#1, #2, ...) and allow reordering entries up or down.
              </div>
            </div>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saving...' : isEdit ? 'Save Changes' : 'Create List'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
