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
  'bg-gradient-to-br from-[#20252D] to-[#13161B]',
  'bg-gradient-to-br from-[#22242B] to-[#14161A]',
  'bg-gradient-to-br from-[#1C232B] to-[#12161B]',
  'bg-gradient-to-br from-[#232220] to-[#141413]',
  'bg-gradient-to-br from-[#1E2228] to-[#121418]',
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
      <div className={`relative overflow-hidden bg-[#111419] ${className}`}>
        <img
          src={src}
          alt={title}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="poster-img w-full h-full object-cover"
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
