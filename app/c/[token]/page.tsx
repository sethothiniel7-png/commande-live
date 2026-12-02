'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, RefreshCw, Truck } from 'lucide-react';
import { formatFCFA } from '@/lib/format';
import { tintFor, variantLabel } from '@/components/vendor/orders';

type Tracking = {
  reference: string;
  status: string;
  shop: { name: string; slug: string };
  customerFirstName: string;
  courierFirstName: string | null;
  items: Array<{ code: string; name: string; options: Record<string, unknown> | null; quantity: number; unitPriceFcfa: number }>;
  itemsTotalFcfa: number;
  depositFcfa: number;
  paidFcfa: number;
  createdAt: string;
  depositConfirmedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
};

function when(value: string | null) {
  return value ? new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

// Page PUBLIQUE de suivi (lien envoye par la vendeuse). Lecture seule.
export default function TrackingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<Tracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTracking = useCallback(async () => {
    try {
      const response = await fetch(`/api/suivi/${encodeURIComponent(token)}`, { cache: 'no-store' });
      if (response.status === 404) throw new Error('Commande introuvable. Vérifie le lien reçu.');
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.data) throw new Error('Suivi temporairement indisponible. Réessaie.');
      setData(result.data as Tracking);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suivi indisponible.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // Faux positif : fetchTracking ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchTracking();
  }, [fetchTracking]);

  async function reload() {
    setLoading(true);
    await fetchTracking();
  }

  if (!data) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-4 bg-ls-bg px-6 text-center">
        {loading ? <p role="status" className="text-sm text-ls-muted">Chargement…</p> : (
          <>
            <p role="alert" className="ls-alert">{error}</p>
            <button type="button" onClick={() => void reload()} className="ls-btn-outline w-full">Réessayer</button>
          </>
        )}
      </div>
    );
  }

  const noDeposit = data.depositFcfa === 0;
  const steps = [
    { title: 'Commande notée', hint: `Chez ${data.shop.name}, le ${when(data.createdAt)}`, done: true },
    {
      title: noDeposit ? 'Sans acompte' : data.depositConfirmedAt ? 'Acompte reçu' : 'Acompte à envoyer',
      hint: noDeposit ? 'Aucun acompte demandé'
        : data.depositConfirmedAt ? `Confirmé par la vendeuse le ${when(data.depositConfirmedAt)}`
        : `${formatFCFA(data.depositFcfa)} demandés par la vendeuse`,
      done: noDeposit || Boolean(data.depositConfirmedAt),
    },
    {
      title: 'En livraison',
      hint: data.shippedAt ? `Remis${data.courierFirstName ? ` à ${data.courierFirstName}` : ' au livreur'} le ${when(data.shippedAt)}` : 'Le livreur t’appellera avant de passer',
      done: Boolean(data.shippedAt),
    },
    {
      title: 'Reçue',
      hint: data.deliveredAt ? `Réception enregistrée le ${when(data.deliveredAt)}` : 'Tu confirmeras avec le lien de réception',
      done: Boolean(data.deliveredAt),
    },
  ];
  const current = steps.findIndex((step) => !step.done);
  const rest = Math.max(0, data.itemsTotalFcfa - data.paidFcfa);
  const cancelled = data.status === 'annulee';

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-bg">
      <header className="flex items-center gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{data.shop.name}</p>
          <p className="text-xs text-ls-muted">Commande {data.reference}</p>
        </div>
        <button type="button" onClick={() => void reload()} aria-label="Actualiser" className="ls-icon-btn">
          <RefreshCw size={18} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
        </button>
      </header>

      <main className="flex flex-1 flex-col gap-3.5 px-5 pb-8 pt-1">
        <h1 className="font-display text-[26px] font-bold leading-tight">Bonjour {data.customerFirstName},</h1>
        {error && <p role="alert" className="ls-alert">{error}</p>}
        {cancelled && <p role="alert" className="ls-alert">Cette commande a été annulée par la vendeuse.</p>}
        {data.status === 'litige' && (
          <p role="status" className="rounded-[14px] bg-ls-orange-bg p-3.5 text-sm font-semibold text-ls-orange-fg">
            Tu as signalé un problème. La vendeuse va te contacter. Rien n’est confirmé.
          </p>
        )}

        <section className="ls-card flex flex-col gap-3 p-3.5">
          <ul className="flex flex-col gap-3">
            {data.items.map((item, index) => (
              <li key={`${item.code}-${index}`} className="flex items-center gap-3">
                <span style={{ background: tintFor(item.code) }}
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] px-1 text-center font-display text-[11px] font-bold">
                  {item.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{item.name}</span>
                  <span className="block text-[13px] text-ls-muted">
                    {item.options ? `${variantLabel(item.options)} · ` : ''}{item.quantity} × {formatFCFA(item.unitPriceFcfa)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-3 gap-2 border-t border-[#F1EDE8] pt-3">
            <div><p className="text-xs text-ls-muted">Total</p><p className="mt-0.5 font-bold">{formatFCFA(data.itemsTotalFcfa)}</p></div>
            <div><p className="text-xs text-ls-muted">Déjà reçu</p><p className="mt-0.5 font-bold text-ls-green">{formatFCFA(data.paidFcfa)}</p></div>
            <div><p className="text-xs text-ls-muted">Reste</p><p className="mt-0.5 font-bold">{formatFCFA(rest)}</p></div>
          </div>
          <p className="text-xs text-ls-muted">Les paiements sont confirmés par la vendeuse après vérification.</p>
        </section>

        {!cancelled && (
          <section aria-label="Étapes de la commande" className="ls-card px-3.5 pb-1.5 pt-4">
            <ol>
              {steps.map((step, index) => {
                const isCurrent = index === current;
                return (
                  <li key={step.title} className="flex gap-3">
                    <span className="flex shrink-0 flex-col items-center">
                      <span className={`flex h-6 w-6 items-center justify-center rounded-full ${step.done
                        ? 'bg-ls-green' : isCurrent ? 'border-[6px] border-ls-coral bg-white' : 'border-2 border-[#D8D1DC] bg-white'}`}>
                        {step.done && <Check size={14} strokeWidth={3} className="text-white" aria-hidden="true" />}
                      </span>
                      {index < steps.length - 1 && (
                        <span className={`min-h-4 w-0.5 flex-1 ${step.done ? 'bg-ls-green' : 'bg-ls-field'}`} aria-hidden="true" />
                      )}
                    </span>
                    <span className="flex-1 pb-4">
                      <span className={`block text-[15px] ${isCurrent ? 'font-bold text-ls-coral-dark' : step.done ? 'font-bold' : 'font-medium text-ls-muted'}`}>
                        {step.title}
                      </span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-ls-muted">{step.hint}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {!cancelled && !noDeposit && !data.depositConfirmedAt && (
          <section className="flex flex-col gap-2 rounded-[20px] bg-ls-orange-bg p-4 text-ls-orange-fg">
            <p className="font-bold">Acompte demandé : {formatFCFA(data.depositFcfa)}</p>
            <p className="text-[13px] leading-relaxed">
              Envoie-le à la vendeuse comme convenu pendant le live (Wave ou Orange Money), au numéro qu’elle t’a donné.
              Elle le confirmera ici après vérification.
            </p>
          </section>
        )}

        {data.status === 'en_livraison' && !data.deliveredAt && (
          <section className="ls-card flex items-start gap-3 p-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ls-blue-bg text-ls-blue">
              <Truck size={20} aria-hidden="true" />
            </span>
            <p className="text-[13px] leading-relaxed text-ls-soft">
              Ton colis est en route{data.courierFirstName ? ` avec ${data.courierFirstName}` : ''}.
              {rest > 0 ? ` Le reste (${formatFCFA(rest)}) se paie directement à la vendeuse, jamais en espèces au livreur.` : ''}
              {' '}Quand tu as le colis, confirme avec le lien de réception envoyé par la vendeuse.
            </p>
          </section>
        )}

        <Link href={`/s/${data.shop.slug}`} className="ls-btn-outline">Voir la boutique {data.shop.name}</Link>
        <p className="text-center text-xs text-ls-muted">Cette page permet seulement de suivre la commande. Elle ne confirme rien.</p>
      </main>
    </div>
  );
}
