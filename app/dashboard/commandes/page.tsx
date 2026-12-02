'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { Plus, RefreshCw } from 'lucide-react';
import { formatFCFA, formatRelativeTime } from '@/lib/format';
import VendorGate from '@/components/vendor/vendor-gate';
import { BottomNav, Initials, Screen } from '@/components/vendor/ui';
import { useOrders } from '@/components/vendor/use-orders';
import { stageOf, stageOrder, stages, tintFor, variantLabel, type StageKey } from '@/components/vendor/orders';

function isStage(value: unknown): value is StageKey {
  return typeof value === 'string' && (stageOrder as string[]).includes(value);
}

export default function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const requested = use(searchParams).etape;
  const initial: StageKey = isStage(requested) ? requested : 'acompte';

  return (
    <VendorGate>
      {(_vendor, token) => <OrdersList token={token} initial={initial} />}
    </VendorGate>
  );
}

function OrdersList({ token, initial }: { token: string; initial: StageKey }) {
  const { orders, loading, error, reload } = useOrders(token);
  const [tab, setTab] = useState<StageKey>(initial);

  const counts = Object.fromEntries(stageOrder.map((key) => [key, 0])) as Record<StageKey, number>;
  for (const order of orders) counts[stageOf(order.status)] += 1;
  const visibleTabs = stageOrder.filter((key) => key !== 'autres' || counts.autres > 0);
  const shown = orders.filter((order) => stageOf(order.status) === tab);
  const badge = counts.acompte + counts.expedier;

  return (
    <Screen>
      <header className="flex flex-col gap-3.5 px-5 pb-3 pt-5">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-[28px] font-bold tracking-tight">Commandes</h1>
          <div className="flex gap-2">
            <button type="button" onClick={() => void reload()} aria-label="Actualiser la liste" className="ls-icon-btn">
              <RefreshCw size={18} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </button>
            <Link href="/dashboard/live" aria-label="Nouvelle commande" className="ls-icon-btn border-0 bg-ls-coral text-white">
              <Plus size={20} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div role="tablist" aria-label="Filtrer par étape" className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5">
          {visibleTabs.map((key) => {
            const on = tab === key;
            return (
              <button key={key} type="button" role="tab" aria-selected={on} onClick={() => setTab(key)}
                className={`flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold ${
                  on ? 'border-ls-ink bg-ls-ink text-white' : 'border-ls-field bg-white text-ls-ink'}`}>
                {stages[key].label}
                <span className={`inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-xs font-bold ${
                  on ? 'bg-white text-ls-ink' : `${stages[key].bg} ${stages[key].fg}`}`}>
                  {counts[key]}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-2.5 px-5 pb-6 pt-1">
        <p className="text-[13px] text-ls-muted">{stages[tab].hint}</p>
        {error && <p role="alert" className="ls-alert">{error}</p>}
        {loading && orders.length === 0 ? (
          <p role="status" className="py-10 text-center text-sm text-ls-muted">Chargement…</p>
        ) : shown.length === 0 ? (
          <p className="rounded-[18px] border border-dashed border-[#D8D1DC] p-6 text-center text-sm text-ls-muted">
            Aucune commande à cette étape.
          </p>
        ) : (
          shown.map((order) => {
            const info = stages[stageOf(order.status)];
            const items = order.order_items
              .map((item) => `${item.product_code}${item.variant_options ? ` (${variantLabel(item.variant_options)})` : ''} × ${item.quantity}`)
              .join(' · ');
            return (
              <Link key={order.id} href={`/dashboard/commandes/${order.id}`} className="ls-card flex flex-col gap-3 p-3.5">
                <span className="flex items-center gap-3">
                  <Initials name={order.customer_name} style={{ background: tintFor(order.customer_phone_e164) }}
                    className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[14px] font-display text-[15px] font-bold"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{order.customer_name}</span>
                    <span className="block text-xs text-ls-muted">{order.reference} · {formatRelativeTime(order.created_at)}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${info.bg} ${info.fg}`}>{info.chip}</span>
                </span>
                <span className="block text-sm text-ls-soft">{items}</span>
                <span className="flex justify-between text-[13px]">
                  <span className="text-ls-muted">
                    Acompte {formatFCFA(order.deposit_fcfa)} · solde {formatFCFA(order.balance_due_fcfa)}
                  </span>
                  <span className="font-bold">{formatFCFA(order.items_total_fcfa)}</span>
                </span>
              </Link>
            );
          })
        )}
        {orders.length >= 50 && (
          <p className="text-center text-xs text-ls-muted">Seules les 50 dernières commandes sont affichées.</p>
        )}
      </main>

      <BottomNav active="commandes" badge={badge || undefined} />
    </Screen>
  );
}
