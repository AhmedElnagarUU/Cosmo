import type { ReactNode } from 'react';
import type { Metadata } from 'next';

// The panel of the person who runs the platform. Nothing in the normal app links here.
export const metadata: Metadata = {
  title: 'Cosmo Admin',
  robots: { index: false, follow: false },
};

export default function PlatformLayout({ children }: { children: ReactNode }) {
  return children;
}
