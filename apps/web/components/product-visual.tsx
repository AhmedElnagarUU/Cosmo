import { Icon } from './icon';

// Products have no photos yet, so each type has its own icon and color
export function ProductVisual({ type, className = '', size = 30 }: { type?: 'medicine' | 'cosmetic'; className?: string; size?: number }) {
  const look = type === 'cosmetic' ? 'bg-[var(--soft-peach)] text-[#a8653a] dark:text-[#f8c49b]' : 'bg-[var(--soft-blue)] text-[#38527f] dark:text-[#b9cbee]';
  return (
    <div className={`grid shrink-0 place-items-center ${look} ${className}`}>
      <Icon name={type === 'cosmetic' ? 'bottle' : type === 'medicine' ? 'pill' : 'box'} size={size} />
    </div>
  );
}
