import Link from 'next/link';
import { Radio, ShoppingBag } from 'lucide-react';
import { LiveShopMark } from '@/components/vendor/ui';

// Page d'ouverture statique : aucune donnee chargee, aucune promesse
// sur des fonctions qui n'existent pas encore.
export default function LandingPage() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-ink text-white">
      <header className="px-6 pt-7">
        <LiveShopMark dark />
      </header>

      {/* Illustration (exemple), ignoree par les lecteurs d'ecran */}
      <section aria-hidden="true" className="relative mx-6 mt-7 h-[300px]">
        <div className="absolute left-0 top-[18px] flex h-[190px] w-[150px] -rotate-6 flex-col justify-end rounded-[22px] bg-[#F4D9C6] p-3.5 text-ls-ink">
          <span className="font-display text-xl font-bold">ROBE-12</span>
          <span className="text-[13px] font-semibold">15 000 F</span>
        </div>
        <div className="absolute right-0 top-0 flex h-[190px] w-[150px] rotate-[5deg] flex-col justify-end rounded-[22px] bg-ls-violet-bg p-3.5 text-ls-ink">
          <span className="font-display text-xl font-bold">PERR-4</span>
          <span className="text-[13px] font-semibold">25 000 F</span>
        </div>
        <div className="absolute left-[70px] top-[120px] flex w-[202px] flex-col gap-2 rounded-[20px] bg-white p-3.5 text-ls-ink shadow-[0_12px_30px_rgba(0,0,0,0.35)]">
          <span className="flex items-center gap-2 text-xs font-bold text-ls-coral-dark">
            <span className="h-2 w-2 animate-ls-pulse rounded-full bg-[#FF4D6D]" />
            EN LIVE · exemple
          </span>
          <span className="text-sm font-semibold">Fatou a réservé ROBE-12</span>
          <span className="self-start rounded-full bg-ls-green-bg px-2 py-1 text-xs font-bold text-ls-green-fg">Commande notée</span>
        </div>
      </section>

      <section className="flex flex-col gap-2.5 px-6">
        <h1 className="font-display text-[32px] font-bold leading-tight">Vends en live,<br />sans rien perdre.</h1>
        <p className="text-[15px] leading-relaxed text-[#CFC9D6]">
          Les commandes notées en direct, le stock à jour, le suivi jusqu’à la livraison.
        </p>
      </section>

      <div className="flex-1" />

      <footer className="flex flex-col gap-2.5 px-6 pb-7 pt-6">
        <Link href="/decouvrir" className="ls-btn-coral">
          <ShoppingBag size={20} aria-hidden="true" /> Je veux acheter
        </Link>
        <Link href="/auth" className="ls-btn bg-white text-ls-ink">
          <Radio size={20} aria-hidden="true" /> Je vends en live
        </Link>
        <Link href="/mes-commandes" className="flex min-h-11 items-center justify-center text-sm font-semibold text-[#CFC9D6] underline">
          Retrouver mes commandes
        </Link>
      </footer>
    </div>
  );
}
