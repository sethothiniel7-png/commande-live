'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, CircleAlert, Clock, LogOut, Package, Radio, UserRound, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase-client';
import { formatFCFA, isToday } from '@/lib/format';
import VendorGate from '@/components/vendor/vendor-gate';
import { BottomNav, Initials, Screen } from '@/components/vendor/ui';
import { useOrders } from '@/components/vendor/use-orders';
import { stageOf } from '@/components/vendor/orders';
import type { Vendor } from '@/components/vendor/use-vendor';

export default function DashboardPage() {
  return (
    <VendorGate>
      {(vendor, token) => <Home vendor={vendor} token={token} />}
    </VendorGate>
  );
}

function Home({ vendor, token }: { vendor: Vendor; token: string }) {
  const { orders, loading, error, reload } = useOrders(token);
  const [signOutError, setSignOutError] = useState('');
  const [copied, setCopied] = useState('');

  const today = orders.filter((order) => isToday(order.created_at) && order.status !== 'annulee');
  const todayTotal = today.reduce((sum, order) => sum + order.items_total_fcfa, 0);
  const waiting = orders.filter((order) => stageOf(order.status) === 'acompte');
  const waitingDeposits = waiting.reduce((sum, order) => sum + order.deposit_fcfa, 0);
  const toShip = orders.filter((order) => stageOf(order.status) === 'expedier');
  const onTheRoad = orders.filter((order) => stageOf(order.status) === 'livraison');

  const shopPath = `/s/${vendor.slug}`;

  async function signOut() {
    setSignOutError('');
    try {
      const { error: authError } = await supabase.auth.signOut();
      if (authError) setSignOutError('Déconnexion impossible. Réessaie.');
    } catch {
      setSignOutError('Déconnexion impossible. Réessaie.');
    }
  }

  async function copyShopLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${shopPath}`);
      setCopied('Lien copié.');
    } catch {
      setCopied('Copie impossible : ouvre la boutique et copie l’adresse.');
    }
  }

  const kpi = 'ls-card flex flex-col gap-1.5 rounded-[18px] p-3.5';
  const value = 'font-display text-2xl font-bold tracking-tight';

  return (
    <Screen>
      <header className="flex items-center justify-between px-5 pb-3 pt-5">
        <div className="flex min-w-0 items-center gap-3">
          <Initials name={vendor.shop_name}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ls-ink font-display text-base font-bold text-white" />
          <div className="min-w-0">
            <p className="text-[13px] text-ls-muted">Bienvenue,</p>
            <p className="truncate font-display text-xl font-bold">{vendor.shop_name}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/compte" aria-label="Mon compte" className="ls-icon-btn">
            <UserRound size={19} aria-hidden="true" />
          </Link>
          <button type="button" onClick={() => void signOut()} aria-label="Se déconnecter" className="ls-icon-btn">
            <LogOut size={19} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-[18px] px-5 pb-6 pt-1">
        {signOutError && <p role="alert" className="ls-alert">{signOutError}</p>}
        {!vendor.is_active && (
          <p role="alert" className="ls-alert">Ta boutique est inactive : tu ne peux pas enregistrer de commande.</p>
        )}

        <section className="flex flex-col gap-3.5 rounded-3xl bg-ls-ink p-5 text-white">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#FFB3C1]">
            <span className="h-2 w-2 rounded-full bg-[#FF4D6D]" aria-hidden="true" />
            Prête pour ton live ?
          </p>
          <div>
            <h1 className="font-display text-[26px] font-bold leading-tight">Lance ton live,<br />on note les commandes.</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#CFC9D6]">
              Touche un produit, tape la cliente : la commande est enregistrée et le stock mis à jour.
            </p>
          </div>
          <Link href="/dashboard/live" className="ls-btn-coral h-[52px]">
            <Radio size={20} aria-hidden="true" /> Démarrer le mode live
          </Link>
        </section>

        {!loading && !error && orders.length === 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="font-display text-lg font-bold">Pour bien démarrer</h2>
            <TodoLink href="/dashboard/produits" tone="bg-ls-chip text-ls-ink" icon={<span className="font-display font-bold">1</span>}
              title="Ajoute tes produits" hint="Un code (ex. ROBE-12), un prix, le stock" />
            <TodoLink href="/dashboard/produits" tone="bg-ls-chip text-ls-ink" icon={<span className="font-display font-bold">2</span>}
              title="Ajoute une photo et publie" hint="Seuls les produits publiés avec photo sont visibles" />
            <TodoLink href="/dashboard/compte" tone="bg-ls-chip text-ls-ink" icon={<span className="font-display font-bold">3</span>}
              title="Ajoute ton livreur" hint="Pour envoyer les colis et le lien de réception" />
            <TodoLink href="/dashboard/live" tone="bg-ls-coral-soft text-ls-coral" icon={<span className="font-display font-bold">4</span>}
              title="Fais ton premier live" hint="On note les commandes pendant que tu présentes" />
          </section>
        )}

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Aujourd’hui</h2>
            <button type="button" onClick={() => void reload()} className="text-[13px] font-semibold text-ls-muted underline">
              Actualiser
            </button>
          </div>
          {error && <p role="alert" className="ls-alert">{error}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            <div className={kpi}>
              <span className="text-xs font-medium text-ls-muted">Commandes</span>
              <span className={value}>{loading ? '…' : today.length}</span>
              <span className="text-xs text-ls-muted">notées aujourd’hui</span>
            </div>
            <div className={kpi}>
              <span className="text-xs font-medium text-ls-muted">Montant commandé</span>
              <span className={value}>{loading ? '…' : formatFCFA(todayTotal)}</span>
              <span className="text-xs text-ls-muted">hors annulations</span>
            </div>
            <div className={kpi}>
              <span className="text-xs font-medium text-ls-muted">Acomptes attendus</span>
              <span className={`${value} text-ls-orange`}>{loading ? '…' : formatFCFA(waitingDeposits)}</span>
              <span className="text-xs text-ls-muted">{waiting.length} commande{waiting.length > 1 ? 's' : ''}</span>
            </div>
            <div className={kpi}>
              <span className="text-xs font-medium text-ls-muted">En livraison</span>
              <span className={value}>{loading ? '…' : onTheRoad.length}</span>
              <span className="text-xs text-ls-muted">colis en route</span>
            </div>
          </div>
          <p className="text-xs text-ls-muted">Calculé sur tes 50 dernières commandes.</p>
        </section>

        <section className="flex flex-col gap-2.5">
          <h2 className="font-display text-lg font-bold">À faire maintenant</h2>
          {!loading && waiting.length === 0 && toShip.length === 0 && onTheRoad.length === 0 && (
            <p className="rounded-[18px] border border-dashed border-[#D8D1DC] p-5 text-center text-sm text-ls-muted">
              Rien en attente. Les commandes de ton prochain live apparaîtront ici.
            </p>
          )}
          {waiting.length > 0 && (
            <TodoLink href="/dashboard/commandes?etape=acompte" tone="bg-ls-orange-bg text-ls-orange"
              icon={<Wallet size={20} aria-hidden="true" />}
              title={`${waiting.length} acompte${waiting.length > 1 ? 's' : ''} en attente`}
              hint={`${formatFCFA(waitingDeposits)} attendus`} />
          )}
          {toShip.length > 0 && (
            <TodoLink href="/dashboard/commandes?etape=expedier" tone="bg-ls-blue-bg text-ls-blue"
              icon={<Package size={20} aria-hidden="true" />}
              title={`${toShip.length} colis à envoyer`}
              hint="Acompte confirmé, en attente du livreur" />
          )}
          {onTheRoad.length > 0 && (
            <TodoLink href="/dashboard/commandes?etape=livraison" tone="bg-ls-violet-bg text-ls-violet"
              icon={<Clock size={20} aria-hidden="true" />}
              title={`${onTheRoad.length} réception${onTheRoad.length > 1 ? 's' : ''} non confirmée${onTheRoad.length > 1 ? 's' : ''}`}
              hint="Colis partis, la cliente n’a pas encore confirmé" />
          )}
        </section>

        <section className="ls-card flex flex-col gap-2.5 rounded-[18px] p-4">
          <span className="text-[13px] font-semibold text-ls-muted">Ton lien boutique</span>
          <div className="flex items-center gap-2.5">
            <span className="min-w-0 flex-1 truncate font-display text-lg font-bold">{shopPath}</span>
            <button type="button" onClick={() => void copyShopLink()}
              className="h-11 shrink-0 rounded-xl border border-ls-field bg-white px-3.5 text-sm font-semibold">
              Copier
            </button>
          </div>
          {copied && <p role="status" className="text-xs text-ls-muted">{copied}</p>}
          <p className="flex items-start gap-2 text-xs leading-relaxed text-ls-muted">
            <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            Seuls les produits actifs, publiés et avec au moins une photo y sont visibles.
          </p>
          <Link href={shopPath} className="ls-btn-outline">Voir ma boutique</Link>
        </section>
      </main>

      <BottomNav active="accueil" badge={waiting.length + toShip.length || undefined} />
    </Screen>
  );
}

function TodoLink({ href, tone, icon, title, hint }: {
  href: string; tone: string; icon: React.ReactNode; title: string; hint: string;
}) {
  return (
    <Link href={href} className="ls-card flex items-center gap-3 rounded-[18px] p-3.5">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="block text-[13px] text-ls-muted">{hint}</span>
      </span>
      <ChevronRight size={18} className="text-ls-muted" aria-hidden="true" />
    </Link>
  );
}
