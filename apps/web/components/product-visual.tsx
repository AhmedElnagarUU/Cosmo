import { Icon } from './icon';

// A product's photo on a light tile. Without a photo, each type has its own icon and color.
export function ProductVisual({
  type,
  src,
  alt = '',
  className = '',
  size = 30,
}: {
  type?: 'medicine' | 'cosmetic';
  src?: string | null;
  alt?: string;
  className?: string;
  size?: number;
}) {
  if (src) {
    return (
      <div className={`shrink-0 overflow-hidden bg-white ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} loading="lazy" className="h-full w-full object-contain" />
      </div>
    );
  }
  const look = type === 'cosmetic' ? 'bg-[var(--soft-peach)] text-[#a8653a] dark:text-[#f8c49b]' : 'bg-[var(--soft-blue)] text-[#38527f] dark:text-[#b9cbee]';
  return (
    <div className={`grid shrink-0 place-items-center ${look} ${className}`}>
      <Icon name={type === 'cosmetic' ? 'bottle' : type === 'medicine' ? 'pill' : 'box'} size={size} />
    </div>
  );
}
