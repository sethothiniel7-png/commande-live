import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { ChevronLeft, House, ListOrdered, Radio, Tag } from 'lucide-react';

export function LiveShopMark({ dark = false }: { dark?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ls-coral">
        <Radio size={20} strokeWidth={2.2} className="text-white" aria-hidden="true" />
      </span>
      <span className={`font-display text-xl font-bold ${dark ? 'text-white' : 'text-ls-ink'}`}>LiveShop</span>
    </span>
  );
}

// Conteneur facon telephone : pleine largeur sur mobile, centre sur ordinateur.
export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-bg ${className}`}>
      {children}
    </div>
  );
}

export function BackHeader({
  href,
  label,
  title,
  subtitle,
  right,
}: {
  href: string;
  label: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <header className="flex items-center gap-3 px-5 pb-3 pt-4">
      <Link href={href} aria-label={label} className="ls-icon-btn">
        <ChevronLeft size={20} aria-hidden="true" />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-display text-xl font-bold">{title}</h1>
        {subtitle && <p className="truncate text-xs text-ls-muted">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}

type NavKey = 'accueil' | 'live' | 'commandes' | 'produits';

export function BottomNav({ active, badge }: { active: NavKey; badge?: number }) {
  const item = (key: NavKey) =>
    `relative flex flex-col items-center gap-1 text-[11px] ${active === key ? 'font-semibold text-ls-ink' : 'font-medium text-ls-muted'}`;

  return (
    <nav
      aria-label="Navigation principale"
      className="sticky bottom-0 z-10 grid h-[78px] shrink-0 grid-cols-4 items-center border-t border-ls-line bg-white px-2 pb-[env(safe-area-inset-bottom)]"
    >
      <Link href="/dashboard" aria-current={active === 'accueil' ? 'page' : undefined} className={item('accueil')}>
        <House size={22} strokeWidth={active === 'accueil' ? 2.2 : 2} aria-hidden="true" />
        Accueil
      </Link>
      <Link href="/dashboard/live" aria-current={active === 'live' ? 'page' : undefined}
        className="flex flex-col items-center gap-1 text-[11px] font-semibold text-ls-coral">
        <span className="-mt-1.5 flex h-10 w-10 items-center justify-center rounded-[14px] bg-ls-coral">
          <Radio size={20} strokeWidth={2.2} className="text-white" aria-hidden="true" />
        </span>
        Live
      </Link>
      <Link href="/dashboard/commandes" aria-current={active === 'commandes' ? 'page' : undefined} className={item('commandes')}>
        <ListOrdered size={22} strokeWidth={active === 'commandes' ? 2.2 : 2} aria-hidden="true" />
        Commandes
        {badge ? (
          <span className="absolute -top-1.5 left-[calc(50%+6px)] flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ls-coral px-1.5 text-[11px] font-bold text-white">
            {badge}
          </span>
        ) : null}
      </Link>
      <Link href="/dashboard/produits" aria-current={active === 'produits' ? 'page' : undefined} className={item('produits')}>
        <Tag size={22} strokeWidth={active === 'produits' ? 2.2 : 2} aria-hidden="true" />
        Produits
      </Link>
    </nav>
  );
}

export function Initials({ name, className = '', style }: {
  name: string;
  className?: string;
  style?: CSSProperties;
}) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const text = words.length ? (words[0][0] + (words[1]?.[0] ?? '')).toUpperCase() : '?';
  return <span className={className} style={style} aria-hidden="true">{text}</span>;
}
