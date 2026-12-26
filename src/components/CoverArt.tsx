import { memo, useEffect, useState } from 'react';
import { getInitials } from '../constants';

interface CoverArtProps {
  title: string;
  src?: string;
  className?: string;
  placeholderTextClass?: string;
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

  return (
    <div
      className={`relative overflow-hidden bg-[#24282C] flex items-center justify-center select-none ${className}`}
    >
      <span className={`font-semibold tracking-wider text-[#6E7681] ${placeholderTextClass}`}>
        {getInitials(title)}
      </span>
    </div>
  );
});
