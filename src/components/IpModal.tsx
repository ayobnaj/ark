/**
 * @file src/components/IpModal.tsx
 * Create/edit modal for franchises/IPs (`IpRecord`) with local cover/background compression.
 */
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { uid } from '../constants';
import { compressImageFile } from '../lib/localDb';
import { IpRecord } from '../types';

interface IpModalProps {
  isOpen: boolean;
  ip: IpRecord | null;
  onClose: () => void;
  onSave: (ip: IpRecord) => Promise<void>;
}

export function IpModal({ isOpen, ip, onClose, onSave }: IpModalProps) {
  const isEdit = Boolean(ip);
  const [name, setName] = useState('');
  const [cover, setCover] = useState('');
  const [background, setBackground] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const bgFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setName(ip?.name || '');
    setCover(ip?.cover || '');
    setBackground(ip?.background || '');
    setDescription(ip?.description || '');
  }, [isOpen, ip]);

  if (!isOpen) return null;

  const handleUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'cover' | 'background'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const dataUrl = await compressImageFile(file, mode);
      if (mode === 'cover') setCover(dataUrl);
      else setBackground(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load image.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Franchise name is required.');
      return;
    }
    const now = new Date().toISOString();
    setBusy(true);
    try {
      await onSave({
        id: isEdit && ip ? ip.id : uid(),
        name: name.trim(),
        cover,
        background,
        description: description.trim(),
        createdAt: isEdit && ip ? ip.createdAt : now,
        updatedAt: now,
      });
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
      <div className="w-full max-w-[540px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg shadow-2xl overflow-hidden animate-modal-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {isEdit ? 'Edit Franchise' : 'New Franchise'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {error && (
            <div className="px-3.5 py-2 rounded-md bg-[#D96B6B]/15 border border-[#D96B6B]/40 text-xs text-[#D96B6B]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. The Witcher or Final Fantasy"
              className="w-full bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-md px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Cover (2:3)
              </label>
              <div className="flex items-center gap-3">
                <div
                  className={`w-[52px] h-[74px] card-corner-sm bg-[var(--bg-base)] border overflow-hidden flex items-center justify-center text-[10px] text-[var(--text-muted)] shrink-0 ${
                    cover ? 'border-[var(--border-strong)] border-solid' : 'border-dashed border-[var(--border-strong)]'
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
                <input
                  ref={coverFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleUpload(e, 'cover')}
                  className="hidden"
                />
                <div className="flex flex-col items-start gap-1.5">
                  <button
                    type="button"
                    onClick={() => coverFileRef.current?.click()}
                    className="px-3 py-1.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-xs font-medium cursor-pointer"
                  >
                    Upload
                  </button>
                  {cover && (
                    <button
                      type="button"
                      onClick={() => setCover('')}
                      className="text-[11px] text-[#D96B6B] hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Backdrop (16:9)
              </label>
              <div className="flex items-center gap-3">
                <div
                  className={`w-[104px] h-[58px] card-corner-sm bg-[var(--bg-base)] border overflow-hidden flex items-center justify-center text-[10px] text-[var(--text-muted)] shrink-0 ${
                    background ? 'border-[var(--border-strong)] border-solid' : 'border-dashed border-[var(--border-strong)]'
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
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleUpload(e, 'background')}
                  className="hidden"
                />
                <div className="flex flex-col items-start gap-1.5">
                  <button
                    type="button"
                    onClick={() => bgFileRef.current?.click()}
                    className="px-3 py-1.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-xs font-medium cursor-pointer"
                  >
                    Upload
                  </button>
                  {background && (
                    <button
                      type="button"
                      onClick={() => setBackground('')}
                      className="text-[11px] text-[#D96B6B] hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short note about this series or franchise..."
              className="w-full bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-md px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
            >
              {isEdit ? 'Save Changes' : 'Create Franchise'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
