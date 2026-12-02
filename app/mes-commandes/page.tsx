'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight, ShieldCheck } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase-client';
import { formatFCFA, formatRelativeTime } from '@/lib/format';
import ClientNav from '@/components/client/client-nav';
import { LiveShopMark } from '@/components/vendor/ui';
import { displayPhone, normalizePhone, stageOf, stages, statusLabels, tintFor, variantLabel } from '@/components/vendor/orders';

type ClientOrder = {
  reference: string;
  public_token: string;
  status: string;
  created_at: string;
  items_total_fcfa: number;
  deposit_fcfa: number;
  vendors: { shop_name: string } | null;
  order_items: Array<{ product_code: string; product_name: string; variant_options: Record<string, string> | null; quantity: number }>;
};

export default function MyOrdersPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setAuthReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-bg">
      {!authReady ? (
        <p role="status" className="flex-1 py-20 text-center text-sm text-ls-muted">Chargement…</p>
      ) : session ? (
        <OrdersList token={session.access_token} />
      ) : (
        <PhoneLogin />
      )}
      <ClientNav active="commandes" />
    </div>
  );
}

// Connexion par numero : Supabase envoie un code par SMS
// (fournisseur SMS a configurer dans le tableau de bord Supabase).
function PhoneLogin() {
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setError('');
    const normalized = sentTo || normalizePhone(phone);
    if (!normalized) {
      setError('Numéro non reconnu. Exemple : 07 12 34 56 78.');
      return;
    }
    setBusy(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({ phone: normalized });
      if (otpError) {
        setError('Envoi du code impossible pour le moment. Attends une minute et réessaie.');
        return;
      }
      setSentTo(normalized);
    } catch {
      setError('Service indisponible. Réessaie.');
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!/^[0-9]{6}$/.test(code)) {
      setError('Le code contient 6 chiffres.');
      return;
    }
    setBusy(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({ phone: sentTo, token: code, type: 'sms' });
      if (verifyError) setError('Code incorrect ou expiré. Vérifie le SMS ou demande un nouveau code.');
    } catch {
      setError('Service indisponible. Réessaie.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="flex flex-col gap-5 rounded-b-[32px] border-b border-ls-line bg-white px-6 pb-6 pt-7">
        <div className="flex items-center justify-between">
          <LiveShopMark />
          <Link href="/decouvrir" className="flex min-h-11 items-center text-sm font-semibold text-ls-muted">Plus tard</Link>
        </div>
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight">
            {sentTo ? 'Entre le code reçu par SMS' : 'Retrouve tes commandes.'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ls-muted">
            {sentTo
              ? <>Envoyé au <strong className="text-ls-ink">{displayPhone(sentTo)}</strong>.</>
              : 'Toutes les commandes notées avec ton numéro, chez toutes les boutiques, au même endroit. Pas besoin de mot de passe.'}
          </p>
        </div>
      </section>

      <main className="flex flex-1 flex-col gap-4 px-5 py-6">
        {error && <p role="alert" className="ls-alert">{error}</p>}
        {!sentTo ? (
          <form onSubmit={sendCode} className="flex flex-col gap-4">
            <label className="block">
              <span className="ls-label">Ton numéro WhatsApp</span>
              <input className="ls-field text-[17px]" type="tel" inputMode="tel" autoComplete="tel" required
                placeholder="07 12 34 56 78" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <span className="ls-hint">Le numéro que tu as donné à la vendeuse pendant le live.</span>
            </label>
            <button type="submit" disabled={busy} className="ls-btn-coral">
              {busy ? 'Envoi…' : <>Recevoir mon code <ArrowRight size={18} aria-hidden="true" /></>}
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="flex flex-col gap-4">
            <label className="block">
              <span className="ls-label">Code à 6 chiffres</span>
              <input className="ls-field text-center font-display text-2xl font-bold tracking-[0.4em]" inputMode="numeric"
                autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            </label>
            <button type="submit" disabled={busy || code.length !== 6} className="ls-btn-coral">{busy ? 'Vérification…' : 'Valider'}</button>
            <div className="flex justify-center gap-5">
              <button type="button" disabled={busy} onClick={() => void sendCode()} className="min-h-11 text-sm font-semibold text-ls-muted underline">
                Renvoyer le code
              </button>
              <button type="button" disabled={busy} onClick={() => { setSentTo(''); setCode(''); setError(''); }}
                className="min-h-11 text-sm font-semibold text-ls-coral underline">
                Changer de numéro
              </button>
            </div>
          </form>
        )}
        <div className="ls-card flex items-start gap-2.5 rounded-2xl px-3.5 py-3">
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-ls-green" aria-hidden="true" />
          <span className="text-[13px] leading-relaxed text-ls-soft">Le code vérifie que le numéro est bien le tien. Personne d’autre ne voit tes commandes.</span>
        </div>
        <Link href="/auth" className="text-center text-[13px] text-ls-muted">Tu vends en live ? <strong className="text-ls-coral">Espace vendeuse</strong></Link>
      </main>
    </>
  );
}

function OrdersList({ token }: { token: string }) {
  const [orders, setOrders] = useState<ClientOrder[]>([]);
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [needsPhone, setNeedsPhone] = useState(false);
  const [tab, setTab] = useState<'current' | 'done'>('current');

  const fetchOrders = useCallback(async () => {
    try {
      const response = await fetch('/api/mes-commandes', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const result = await response.json().catch(() => null);
      if (response.status === 403 && result?.error?.code === 'PHONE_REQUIRED') {
        setNeedsPhone(true);
        return;
      }
      if (!response.ok || !Array.isArray(result?.data?.orders)) throw new Error(result?.error?.message || 'Impossible de charger tes commandes.');
      setOrders(result.data.orders as ClientOrder[]);
      setPhone(String(result.data.phone ?? ''));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger tes commandes.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // Faux positif : fetchOrders ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchOrders();
  }, [fetchOrders]);

  async function signOut() {
    const { error: authError } = await supabase.auth.signOut();
    if (authError) setError('Déconnexion impossible. Réessaie.');
  }

  const finished = (status: string) => ['livree_payee', 'annulee'].includes(status);
  const current = orders.filter((order) => !finished(order.status));
  const shown = tab === 'current' ? current : orders.filter((order) => finished(order.status));

  if (needsPhone) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-ls-soft">Tu es connectée avec un compte sans numéro de téléphone (compte vendeuse ?).</p>
        <button type="button" onClick={() => void signOut()} className="ls-btn-dark w-full">Me connecter avec mon numéro</button>
      </main>
    );
  }

  const tabClass = (on: boolean) => `h-10 flex-1 rounded-full text-[13px] ${on
    ? 'bg-white font-semibold text-ls-ink shadow-[0_1px_2px_rgba(23,20,28,0.12)]' : 'font-medium text-ls-muted'}`;

  return (
    <>
      <header className="flex flex-col gap-3.5 px-5 pb-3 pt-5">
        <div>
          <h1 className="font-display text-[26px] font-bold">Mes commandes</h1>
          <p className="mt-0.5 text-[13px] text-ls-muted">
            Avec ton numéro <strong className="text-ls-ink">{phone ? displayPhone(phone) : '…'}</strong> ·{' '}
            <button type="button" onClick={() => void signOut()} className="font-semibold text-ls-coral underline">Changer</button>
          </p>
        </div>
        <div role="group" aria-label="Filtrer" className="flex gap-0.5 rounded-full bg-ls-chip p-1">
          <button type="button" aria-pressed={tab === 'current'} onClick={() => setTab('current')} className={tabClass(tab === 'current')}>
            En cours · {current.length}
          </button>
          <button type="button" aria-pressed={tab === 'done'} onClick={() => setTab('done')} className={tabClass(tab === 'done')}>
            Terminées
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-3 px-5 pb-6 pt-1">
        {error && <p role="alert" className="ls-alert">{error}</p>}
        {loading ? (
          <p role="status" className="py-10 text-center text-sm text-ls-muted">Chargement…</p>
        ) : shown.length === 0 ? (
          <p className="rounded-[18px] border border-dashed border-[#D8D1DC] p-6 text-center text-sm text-ls-muted">
            {tab === 'current' ? 'Aucune commande en cours avec ce numéro.' : 'Aucune commande terminée.'}
          </p>
        ) : (
          shown.map((order) => {
            const info = stages[stageOf(order.status)];
            const first = order.order_items[0];
            return (
              <Link key={order.reference} href={`/c/${order.public_token}`} className="ls-card flex flex-col gap-3 p-3.5">
                <span className="flex items-center gap-3">
                  <span style={{ background: tintFor(first?.product_code ?? order.reference) }}
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] px-1 text-center font-display text-[11px] font-bold">
                    {first?.product_code ?? '—'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-ls-muted">{order.vendors?.shop_name ?? 'Boutique'}</span>
                    <span className="block truncate text-[15px] font-bold">
                      {first ? `${first.product_name}${first.variant_options ? ` · ${variantLabel(first.variant_options)}` : ''}` : order.reference}
                      {order.order_items.length > 1 ? ` + ${order.order_items.length - 1}` : ''}
                    </span>
                    <span className="block text-[13px] text-ls-muted">{formatFCFA(order.items_total_fcfa)} · {formatRelativeTime(order.created_at)}</span>
                  </span>
                  <ChevronRight size={18} className="text-ls-muted" aria-hidden="true" />
                </span>
                <span className={`self-start rounded-full px-2.5 py-1.5 text-xs font-bold ${info.bg} ${info.fg}`}>
                  {statusLabels[order.status] ?? info.chip}
                </span>
              </Link>
            );
          })
        )}
      </main>
    </>
  );
}
