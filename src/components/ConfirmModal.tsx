/**
 * @file src/components/ConfirmModal.tsx
 * Reusable dark-mode confirmation dialog replacing native `window.confirm` (blocked in iframes).
 */
import { useId } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

export function ConfirmModal({
  isOpen,
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  const titleId = useId();
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="w-full max-w-md bg-[#111419] border border-white/[0.1] rounded-lg shadow-2xl overflow-hidden animate-modal-in">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
          <h2 id={titleId} className="text-sm font-semibold text-[#F0F2F4]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="p-1 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 text-xs sm:text-[13px] text-[#9CA3AC] leading-6">{description}</div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-white/[0.08] bg-[#0B0D11]">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-md text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#D96B6B]/15 hover:bg-[#D96B6B]/25 text-[#E89B9B] cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
