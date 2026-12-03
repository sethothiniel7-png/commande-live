import Link from 'next/link';
import { Compass, Package } from 'lucide-react';

// Barre du bas de l'espace cliente.
export default function ClientNav({ active }: { active: 'decouvrir' | 'commandes' }) {
  const item = (key: 'decouvrir' | 'commandes') =>
    `flex flex-col items-center gap-1 text-[11px] ${active === key ? 'font-semibold text-ls-ink' : 'font-medium text-ls-muted'}`;
  return (
    <nav aria-label="Navigation cliente"
      className="sticky bottom-0 z-10 grid h-[72px] shrink-0 grid-cols-2 items-center border-t border-ls-line bg-white pb-[env(safe-area-inset-bottom)]">
      <Link href="/decouvrir" aria-current={active === 'decouvrir' ? 'page' : undefined} className={item('decouvrir')}>
        <Compass size={22} strokeWidth={active === 'decouvrir' ? 2.2 : 2} aria-hidden="true" />
        Découvrir
      </Link>
      <Link href="/mes-commandes" aria-current={active === 'commandes' ? 'page' : undefined} className={item('commandes')}>
        <Package size={22} strokeWidth={active === 'commandes' ? 2.2 : 2} aria-hidden="true" />
        Mes commandes
      </Link>
    </nav>
  );
}
