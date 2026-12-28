/**
 * @file src/components/CoverArt.tsx
 * Memoized poster image renderer with `loading="lazy"`, `decoding="async"`, and deterministic
 * monogram fallback when no cover is set or image loading fails offline.
 */
import { memo, useEffect, useState } from 'react';
import { getInitials } from '../constants';

interface CoverArtProps {
  title: string;
  src?: string;
  className?: string;
  placeholderTextClass?: string;
}

const FALLBACK_TONES = [
  'bg-gradient-to-br from-[#23272D] to-[#171A1D]',
  'bg-gradient-to-br from-[#25262B] to-[#18191C]',
  'bg-gradient-to-br from-[#20262C] to-[#16191C]',
  'bg-gradient-to-br from-[#262522] to-[#181817]',
  'bg-gradient-to-br from-[#212529] to-[#15181A]',
];

function getToneIndex(title: string): number {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % FALLBACK_TONES.length;
}

export const CoverArt = memo(function CoverArt({
  title,
  src,
  className = '',
  placeholderTextClass = 'text-xl',
}: CoverArtProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <div className={`relative overflow-hidden bg-[#1D2023] ${className}`}>
        <img
          src={src}
          alt={title}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  const tone = FALLBACK_TONES[getToneIndex(title)];

  return (
    <div
      className={`relative overflow-hidden ${tone} flex flex-col items-center justify-center p-2 text-center select-none ${className}`}
    >
      <span
        className={`font-semibold tracking-[0.08em] text-[#8B939E] ${placeholderTextClass}`}
      >
        {getInitials(title)}
      </span>
    </div>
  );
});
