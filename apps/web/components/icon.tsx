import type { ReactNode } from 'react';

// Line icons for the menu, the bottom bar, and the cards. Drawn for left to right;
// "arrow" and "chevron" turn around in Arabic.
const PATHS = {
  home: <path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  grid: <path d="M5 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM16 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM5 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM16 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z" />,
  bag: <path d="M5 8h14l1 13H4zM8.500 8V6a3.500 3.500 0 0 1 7 0v2" />,
  list: <path d="M8 3h8a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM9 8h6M9 12h6M9 16h3" />,
  user: <path d="M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21c0-4.500 3.500-7 8-7s8 2.500 8 7" />,
  users: <path d="M12.500 8a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0zM2 20c0-4 3-6 7-6s7 2 7 6M16 4.700a3.500 3.500 0 0 1 0 6.600M18.500 14.500c2.200.800 3.500 2.700 3.500 5.500" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  search: <path d="M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0zM16.500 16.500l4 4" />,
  pill: <path d="M4.900 19.100a4.500 4.500 0 0 1 0-6.400l7.800-7.800a4.500 4.500 0 0 1 6.400 6.400l-7.800 7.800a4.500 4.500 0 0 1-6.400 0zM8.800 8.800l6.400 6.400" />,
  bottle: <path d="M9 3h6v4H9zM8 7h8l2 4v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-8zM6 13h12" />,
  truck: <path d="M2 6h12v11H2zM14 10h4l4 4v3h-8zM9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM20 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />,
  money: <path d="M5 6h14a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM15 12.500a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />,
  box: <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10" />,
  inbox: <path d="M12 3v11m-4-4 4 4 4-4M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />,
  undo: <path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3" />,
  clock: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2" />,
  invoice: <path d="M6 2h12v20l-3-2-3 2-3-2-3 2zM10 8h4M10 12h4" />,
  scale: <path d="M12 3v18M7 21h10M5 6h14M5 6l-3 7h6zM19 6l-3 7h6z" />,
  tag: <path d="M3 3h8l10 10-8 8L3 11zM8 8h.01" />,
  sliders: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />,
  shop: <path d="M4 10v11h16V10M3 10l2-7h14l2 7zM10 21v-6h4v6" />,
  key: <path d="M12 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM11 12l9-9M16 7l3 3" />,
  pulse: <path d="M2 12h5l3-8 4 16 3-8h5" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  gear: <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.800 2.800M16.200 16.200 19 19M19 5l-2.800 2.800M7.800 16.200 5 19" />,
  exit: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M4 12h10M10 8l4 4-4 4" />,
  alert: <path d="M12 3 2 20h20zM12 10v4M12 17v.01" />,
  print: <path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z" />,
  sheet: <path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 9h16M4 15h16M10 9v12" />,
  camera: <path d="M4 7h3.500L9 4h6l1.500 3H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0z" />,
  mic: <path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M9 21h6" />,
  paste: <path d="M9 3h6v4H9zM15 5h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3M8 12h8M8 16h5" />,
  phone: <path d="M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2" />,
  lock: <path d="M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V7a4 4 0 0 1 8 0v4" />,
  mail: <path d="M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3.500 7.500 12 13l8.500-5.500" />,
  check: <path d="m5 12 5 5 9-10" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  panel: <path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16" />,
  chevron: <path d="m15 5-7 7 7 7" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, className = '' }: { name: IconName; size?: number; className?: string }) {
  const turns = name === 'arrow' || name === 'chevron' || name === 'panel' || name === 'exit';
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${turns ? 'rtl:-scale-x-100' : ''} ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}
