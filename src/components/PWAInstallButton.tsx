import { useState } from 'react';
import { MonitorDown, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md bg-[#24282C] hover:bg-[#2C3036] border border-white/[0.08] text-[#F0F2F4] transition-colors cursor-pointer whitespace-nowrap'
            : 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md bg-[#24282C] hover:bg-[#2C3036] border border-white/[0.08] text-[#F0F2F4] transition-colors cursor-pointer whitespace-nowrap'
        }
      >
        <MonitorDown className="w-3.5 h-3.5 text-[#9CA3AC] shrink-0" />
        Install App
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-md bg-[#1D2023] border border-white/[0.1] rounded-lg p-6 shadow-2xl space-y-4 animate-modal-in">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F0F2F4]">
                {isIOS ? 'Install on iOS' : 'Install as Desktop App'}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded text-[#9CA3AC] hover:text-white hover:bg-[#2C3036] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs text-[#9CA3AC] leading-6 space-y-1 list-decimal list-inside">
                <li>Tap the Share button in Safari.</li>
                <li>Choose Add to Home Screen.</li>
              </ol>
            ) : (
              <div className="text-xs text-[#9CA3AC] leading-6 space-y-2.5">
                <p>
                  To run offline as a standalone desktop window in Microsoft Edge or Google Chrome:
                </p>
                <ol className="list-decimal list-inside space-y-1 text-[#D1D5DB]">
                  <li>Open this page in Edge or Chrome on Windows.</li>
                  <li>
                    Click the install icon in the address bar or open the menu and select{' '}
                    <strong className="text-[#F0F2F4]">Apps → Install this site as an app</strong>.
                  </li>
                  <li>The app launches from your Start menu and works completely offline.</li>
                </ol>
                <p className="text-[11px] text-[#6E7681] pt-2 border-t border-white/[0.08]">
                  All entries and uploaded cover artwork remain stored locally on this device.
                </p>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-1.5 text-xs font-medium rounded-md btn-primary cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
