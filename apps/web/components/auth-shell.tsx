import type { ReactNode } from 'react';

// The pages before login: the Cosmo mark above one card
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <div className="mb-7 text-center">
        <svg aria-hidden viewBox="0 0 100 100" className="mx-auto h-20 w-20 rounded-[1.6rem] bg-gradient-to-br from-[#243a63] to-[#4d6a97]">
          <path d="M60 36a21 21 0 1 0 0 30" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" />
          <path d="M75 23v18M66 32h18" stroke="#f8c49b" strokeWidth="6" strokeLinecap="round" />
        </svg>
        <div className="mt-3 text-2xl font-bold" dir="ltr">
          Cosmo
        </div>
      </div>
      {children}
    </main>
  );
}
