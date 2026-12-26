'use client';

// A product picture in a fixed square box, or a placeholder when there is none
export function ProductImage({
  image,
  alt,
  size = 'small',
}: {
  image: { large: string; small: string } | null | undefined;
  alt: string;
  size?: 'small' | 'large';
}) {
  const box = size === 'large' ? 'h-48 w-48' : 'h-16 w-16';
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--line)] bg-black/5 ${box}`}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image[size]} alt={alt} loading="lazy" className="h-full w-full object-contain" />
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="muted h-1/2 w-1/2" role="img" aria-label={alt}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="m21 16-5-5-9 9" />
        </svg>
      )}
    </div>
  );
}
