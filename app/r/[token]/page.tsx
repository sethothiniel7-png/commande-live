'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { formatFCFA } from '@/lib/format';
import { tintFor, variantLabel } from '@/components/vendor/orders';

type Receipt = {
  state: 'valide' | 'utilise' | 'revoque' | 'expire';
  reference: string;
  shopName: string;
  customerFirstName: string;
  items: Array<{ code: string; name: string; options: Record<string, unknown> | null; quantity: number; unitPriceFcfa: number }>;
  itemsTotalFcfa: number;
  paidFcfa: number;
  expiresAt: string;
};

// Meme liste que app/api/reception/[token]/route.ts.
const reasons = ['Je n’ai rien reçu', 'L’article est abîmé', 'Ce n’est pas le bon article'] as const;

// Lien PRIVE de reception. Ouvrir la page ne confirme rien :
// seule l'action explicite de la cliente (bouton) est envoyee au serveur.
export default function ReceiptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<Receipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [step, setStep] = useState<'ask' | 'problem' | 'done' | 'reported'>('ask');
  const [reason, setReason] = useState<(typeof reasons)[number] | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchReceipt = useCallback(async () => {
    try {
      const response = await fetch(`/api/reception/${encodeURIComponent(token)}`, { cache: 'no-store' });
      const result = await response.json().catch(() => null);
      if (response.status === 404) throw new Error('Ce lien n’est pas valide. Vérifie le message reçu.');
      if (!response.ok || !result?.data) throw new Error('Service temporairement indisponible. Réessaie.');
      setData(result.data as Receipt);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Service indisponible.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // Faux positif : fetchReceipt ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchReceipt();
  }, [fetchReceipt]);

  async function send(body: unknown, next: 'done' | 'reported') {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/reception/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error?.message || 'Action impossible. Réessaie.');
      setStep(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connexion interrompue. Recharge la page avant de réessayer.');
    } finally {
      setBusy(false);
    }
  }

  const shell = 'mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-bg';

  if (!data) {
    return (
      <div className={`${shell} items-center justify-center gap-4 px-6 text-center`}>
        {loading ? <p role="status" className="text-sm text-ls-muted">Chargement…</p> : <p role="alert" className="ls-alert">{error}</p>}
      </div>
    );
  }

  if (step === 'done') {
    return (
      <div className={`${shell} items-center justify-center gap-4 px-6 pb-10 text-center`}>
        <span className="flex h-24 w-24 animate-scale-in items-center justify-center rounded-full bg-ls-green">
          <Check size={48} strokeWidth={2.6} className="text-white" aria-hidden="true" />
        </span>
        <h1 className="font-display text-[28px] font-bold">Merci {data.customerFirstName} !</h1>
        <p className="max-w-[280px] text-[15px] leading-relaxed text-ls-soft">
          Ta réception est enregistrée. {data.shopName} est prévenue. À bientôt dans son live.
        </p>
        <p className="text-xs text-ls-muted">Ce lien est maintenant désactivé.</p>
      </div>
    );
  }

  const closed = data.state !== 'valide';
  const rest = Math.max(0, data.itemsTotalFcfa - data.paidFcfa);

  return (
    <div className={shell}>
      <header className="px-5 pb-2 pt-5">
        <p className="font-bold">{data.shopName}</p>
        <p className="text-xs text-ls-muted">Commande {data.reference}</p>
      </header>

      <main className="flex flex-1 flex-col gap-3.5 px-5 pb-4">
        {closed ? (
          <div className="mt-6 flex flex-col gap-3 text-center">
            <h1 className="font-display text-2xl font-bold">
              {data.state === 'utilise' ? 'Réception déjà confirmée' : data.state === 'expire' ? 'Ce lien a expiré' : 'Ce lien a été remplacé'}
            </h1>
            <p className="text-sm text-ls-soft">
              {data.state === 'utilise' ? 'Merci, il n’y a plus rien à faire.' : 'Demande un nouveau lien à la vendeuse.'}
            </p>
          </div>
        ) : step === 'reported' ? (
          <p role="status" className="mt-6 rounded-[14px] bg-ls-orange-bg p-4 text-sm font-semibold text-ls-orange-fg">
            Signalement envoyé à {data.shopName}. Elle va t’appeler. Rien n’est confirmé.
          </p>
        ) : step === 'problem' ? (
          <>
            <h1 className="mt-2 font-display text-[28px] font-bold leading-tight">Que s’est-il passé ?</h1>
            <p className="text-sm text-ls-soft">{data.shopName} sera prévenue et te rappellera. Rien n’est confirmé.</p>
            <div className="flex flex-col gap-2">
              {reasons.map((label) => (
                <button key={label} type="button" aria-pressed={reason === label} onClick={() => setReason(label)}
                  className={`h-[52px] rounded-2xl px-4 text-left text-[15px] font-semibold ${reason === label
                    ? 'border-2 border-ls-orange bg-ls-orange-bg text-ls-orange-fg' : 'border border-ls-field bg-white'}`}>
                  {label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">
              Bonjour {data.customerFirstName},<br />as-tu reçu ton colis ?
            </h1>
            <ul className="flex flex-col gap-2.5">
              {data.items.map((item, index) => (
                <li key={`${item.code}-${index}`} className="ls-card flex items-center gap-3 p-3.5">
                  <span style={{ background: tintFor(item.code) }}
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl px-1 text-center font-display text-xs font-bold">
                    {item.code}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{item.name}</span>
                    <span className="block text-[13px] text-ls-muted">
                      {item.options ? `${variantLabel(item.options)} · ` : ''}{item.quantity} pièce{item.quantity > 1 ? 's' : ''} · {formatFCFA(item.unitPriceFcfa * item.quantity)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <section className="ls-card grid grid-cols-2 gap-2 p-3.5">
              <div><p className="text-xs text-ls-muted">Déjà payé</p><p className="mt-0.5 font-bold text-ls-green">{formatFCFA(data.paidFcfa)}</p></div>
              <div><p className="text-xs text-ls-muted">Reste à payer à {data.shopName}</p><p className="mt-0.5 font-bold">{formatFCFA(rest)}</p></div>
            </section>
            <p className="text-[13px] leading-relaxed text-ls-soft">
              Ne confirme que si tu as le colis entre les mains. Le paiement du reste se fait directement avec la vendeuse.
            </p>
          </>
        )}
        {error && <p role="alert" className="ls-alert">{error}</p>}
      </main>

      {!closed && step !== 'reported' && (
        <footer className="flex flex-col gap-2.5 px-5 pb-6 pt-3">
          {step === 'ask' ? (
            <>
              <button type="button" disabled={busy} onClick={() => void send({ action: 'confirm' }, 'done')}
                className="ls-btn h-[58px] bg-ls-green text-[17px] text-white">
                {busy ? 'Envoi…' : 'Oui, j’ai reçu mon colis'}
              </button>
              <button type="button" disabled={busy} onClick={() => setStep('problem')} className="ls-btn-outline">
                Non, il y a un problème
              </button>
              <p className="text-center text-xs text-ls-muted">Lien personnel · une seule utilisation</p>
            </>
          ) : (
            <>
              <button type="button" disabled={busy || !reason} onClick={() => void send({ action: 'problem', reason }, 'reported')}
                className="ls-btn-dark">{busy ? 'Envoi…' : 'Envoyer à la vendeuse'}</button>
              <button type="button" disabled={busy} onClick={() => setStep('ask')} className="min-h-11 text-sm font-semibold text-ls-muted underline">
                Retour
              </button>
            </>
          )}
        </footer>
      )}
    </div>
  );
}
