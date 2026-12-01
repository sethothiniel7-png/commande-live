import Link from 'next/link';
import { ArrowRight, Images, Link2, Radio, Store, Truck } from 'lucide-react';

// Page d'accueil statique : aucune donnee chargee, aucune promesse
// sur des fonctions qui n'existent pas encore.
export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#0a0b10] text-white flex flex-col">
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 max-w-md mx-auto w-full">
        <div className="mb-6 w-16 h-16 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-700 flex items-center justify-center shadow-lg shadow-rose-500/30">
          <Radio size={32} aria-hidden="true" />
        </div>

        <h1 className="text-3xl font-black text-center">LiveShop</h1>
        <p className="text-sm text-gray-400 text-center mt-2.5 mb-8 max-w-xs">
          La boutique en ligne des vendeuses qui vendent en live.
        </p>

        <Link
          href="/auth"
          className="group w-full bg-gradient-to-r from-rose-500 to-rose-600 font-bold py-4 rounded-2xl flex items-center justify-between px-5 hover:from-rose-400 hover:to-rose-500 transition-colors"
        >
          <span className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Store size={20} aria-hidden="true" />
            </span>
            <span className="text-left">
              <span className="block text-sm">Espace vendeuse</span>
              <span className="block text-[11px] text-white/70">Se connecter ou créer ma boutique</span>
            </span>
          </span>
          <ArrowRight size={18} aria-hidden="true" className="group-hover:translate-x-1 transition-transform" />
        </Link>

        <p className="mt-4 text-xs text-gray-500 text-center">
          Vous êtes cliente ? Ouvrez le lien de boutique envoyé par votre vendeuse.
        </p>

        <ul className="mt-9 w-full space-y-2.5">
          <Feature icon={Images} title="Catalogue" desc="Produits, photos et variantes" />
          <Feature icon={Link2} title="Lien de boutique" desc="À partager pendant vos lives" />
          <Feature icon={Truck} title="Commandes et livraison" desc="Bientôt disponible" muted />
        </ul>
      </main>

      <footer className="text-center pb-6 text-[11px] text-gray-600">
        LiveShop — Abidjan, Côte d&apos;Ivoire
      </footer>
    </div>
  );
}

function Feature({
  icon: Icon,
  title,
  desc,
  muted = false,
}: {
  icon: typeof Store;
  title: string;
  desc: string;
  muted?: boolean;
}) {
  return (
    <li className={`flex items-center gap-3 px-3 py-3 rounded-xl border border-white/5 bg-white/[0.02] ${muted ? 'opacity-60' : ''}`}>
      <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-rose-400 bg-rose-500/10">
        <Icon size={15} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-bold">{title}</span>
        <span className="block text-[11px] text-gray-500">{desc}</span>
      </span>
    </li>
  );
}
