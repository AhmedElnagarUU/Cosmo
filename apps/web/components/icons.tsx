// Small line icons drawn inline, so the app needs no icon package.
type P = { className?: string };
const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  viewBox: '0 0 24 24',
  'aria-hidden': true,
};

export const HomeIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
);
export const BoxIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><path d="m21 8-9-5-9 5 9 5 9-5Z" /><path d="M3 8v8l9 5 9-5V8" /><path d="M12 13v8" /></svg>
);
export const BellIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a2 2 0 0 0 3.4 0" /></svg>
);
export const MenuIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="7" r="3.2" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></svg>
);
export const ClipboardIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4h6v3H9z" /><path d="M9 12h6M9 16h4" /></svg>
);
export const TruckIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><path d="M3 6h11v10H3z" /><path d="M14 9h4l3 3v4h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg>
);
export const WalletIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10h18" /><circle cx="16.5" cy="15" r="1" /></svg>
);
export const AlertIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17h.01" /></svg>
);
export const ClockIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
export const CalendarIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
);
export const ReturnIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
);
export const SearchIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const CheckIcon = ({ className = 'h-4 w-4' }: P) => (
  <svg {...base} className={className}><path d="m5 12 5 5L20 7" /></svg>
);
export const KeyIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className}><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3" /></svg>
);
