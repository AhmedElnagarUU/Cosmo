'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Icon, type IconName } from '@/components/icon';

// The frame of every page after login, for the app and for the platform panel.
// Wide screen: a side menu that scrolls by itself and can be hidden, and a thin bar on top.
// Phone: a bar on the bottom edge. The phone's top bar comes from the layout.

const MENU_KEY = 'cosmo.menuHidden';

export const navRow = 'flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-start text-[0.925rem] hover:bg-[var(--hover)] max-md:min-h-11';

export function NavLink({ href, icon, label, active, badge }: { href: string; icon: IconName; label: string; active: boolean; badge?: number }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`${navRow} ${active ? '!bg-[var(--card)] font-bold text-[var(--brand-text)] shadow-[0_0_0_1px_var(--line)]' : ''}`}
    >
      <Icon name={icon} size={19} className={active ? '' : 'muted'} />
      <span className="min-w-0 flex-1">{label}</span>
      {!!badge && <span className="rounded-full bg-accent px-2 text-xs font-bold text-ink">{badge}</span>}
    </Link>
  );
}

export function Shell({
  title,
  person,
  nav,
  crumb,
  actions,
  phoneTop,
  phoneBar,
  children,
}: {
  title: string;
  person: string;
  nav: ReactNode;
  // The section of the open page. href is given on a page inside the section, to go back to it.
  crumb?: { label: string; href?: string };
  actions?: ReactNode;
  phoneTop: ReactNode;
  phoneBar?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('nav');
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(MENU_KEY) === '1');
    } catch {
      // Storage is blocked: the menu is shown
    }
  }, []);
  function toggle() {
    setHidden(!hidden);
    try {
      localStorage.setItem(MENU_KEY, hidden ? '0' : '1');
    } catch {
      // Only this visit remembers it
    }
  }

  return (
    <div className="min-h-dvh md:flex">
      {phoneTop}
      <aside
        id="side-menu"
        className={`sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-[var(--line)] bg-[var(--side)] ${hidden ? '' : 'md:flex'}`}
      >
        <div className="flex h-16 shrink-0 flex-col justify-center border-b border-[var(--line)] px-6">
          <div className="truncate font-bold text-[var(--brand-text)]">{title}</div>
          <div className="muted truncate text-xs">{person}</div>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-3">{nav}</div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 hidden h-16 items-center gap-3 border-b border-[var(--line)] bg-[var(--bg)] px-6 md:flex">
          <button
            type="button"
            className="-ms-2 grid size-10 place-items-center rounded-xl hover:bg-[var(--hover)]"
            aria-label={hidden ? t('showMenu') : t('hideMenu')}
            aria-expanded={!hidden}
            aria-controls="side-menu"
            onClick={toggle}
          >
            <Icon name="panel" size={20} />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            <span className="muted truncate">{title}</span>
            {crumb && (
              <>
                <Icon name="chevron" size={14} className="muted rotate-180" />
                {crumb.href ? (
                  <Link href={crumb.href} className="truncate font-semibold underline-offset-4 hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="truncate font-semibold">{crumb.label}</span>
                )}
              </>
            )}
          </div>
          {actions}
        </header>
        <main className="mx-auto w-full max-w-5xl px-4 pt-1 pb-32 md:p-6 lg:p-8">{children}</main>
      </div>
      {phoneBar && (
        <nav className="fixed inset-x-0 bottom-0 z-30 flex rounded-t-[1.75rem] border-t border-[var(--line)] bg-[var(--card)] px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgb(27_42_71/0.1)] md:hidden">
          {phoneBar}
        </nav>
      )}
    </div>
  );
}

export const barItem = 'flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[0.7rem]';
// These icons are still clear when they are filled. The others have lines inside, so they get a light fill.
const SOLID: IconName[] = ['home', 'grid', 'bag', 'user', 'users'];

export function BarLink({ href, icon, label, active, current = active, badge }: { href: string; icon: IconName; label: string; active: boolean; current?: boolean; badge?: number }) {
  return (
    <Link href={href} aria-current={current ? 'page' : undefined} className={`${barItem} ${active ? 'font-bold text-[var(--brand-text)]' : 'muted'}`}>
      <span className="relative">
        <Icon name={icon} size={24} className={active ? (SOLID.includes(icon) ? 'fill-brand' : 'fill-brand/20') : ''} />
        {!!badge && <span className="count !-end-3">{badge}</span>}
      </span>
      <span className="max-w-full truncate">{label}</span>
    </Link>
  );
}
