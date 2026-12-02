'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { Copy, MessageCircle, Phone, RefreshCw, Truck } from 'lucide-react';
import { formatFCFA } from '@/lib/format';
import VendorGate from '@/components/vendor/vendor-gate';
import { getFreshToken, type Vendor } from '@/components/vendor/use-vendor';
import { BackHeader, Initials, Screen } from '@/components/vendor/ui';
import {
  displayPhone, normalizePhone, stageOf, stages, statusLabels, tintFor, variantLabel, type Order,
} from '@/components/vendor/orders';

type Payment = {
  id: string; kind: 'acompte' | 'solde'; amount_fcfa: number; method: string;
  txn_reference: string | null; declared_by: string; declared_at: string; confirmed_at: string | null;
};
type OrderEvent = {
  id: number; actor: string; event_type: string; metadata: Record<string, unknown>; created_at: string;
};
type Courier = { id: string; name: string; phone_e164: string };
type Detail = {
  order: Order & {
    public_token: string; delivered_at: string | null; shipped_at: string | null;
    cancellation_reason: string | null;
  };
  payments: Payment[];
  events: OrderEvent[];
  couriers: Courier[];
  deliveryLink: { createdAt: string; expiresAt: string; usedAt: string | null; revokedAt: string | null } | null;
};

const methods: Array<[string, string]> = [
  ['wave', 'Wave'], ['orange_money', 'Orange Money'], ['mtn_momo', 'MTN MoMo'],
  ['moov_money', 'Moov Money'], ['especes_vendeuse', 'Espèces'], ['virement', 'Virement'],
];
const methodLabel = (m: string) => methods.find(([key]) => key === m)?.[1] ?? m;

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function isPast(value: string) {
  return new Date(value).getTime() <= Date.now();
}

function describeEvent(event: OrderEvent): { title: string; meta: string; tone: string } {
  const m = event.metadata ?? {};
  const amount = typeof m.montant_recu_fcfa === 'number' ? formatFCFA(m.montant_recu_fcfa) : '';
  const method = typeof m.methode === 'string' ? methodLabel(m.methode) : '';
  const ref = typeof m.reference_transaction === 'string' ? ` · réf. ${m.reference_transaction}` : '';
  switch (event.event_type) {
    case 'commande_creee':
      return { title: 'Commande enregistrée', meta: 'Toi (vendeuse) · stock mis à jour', tone: '#17141C' };
    case 'acompte_confirme_vendeuse':
      return { title: `Acompte de ${amount} reçu (${method})`, meta: `Déclaré par toi${ref}`, tone: '#0B7A50' };
    case 'solde_confirme_vendeuse':
      return { title: `Solde de ${amount} reçu (${method})`, meta: `Déclaré par toi${ref}`, tone: '#0B7A50' };
    case 'colis_expedie':
      return { title: `Colis remis à ${String(m.livreur ?? 'le livreur')}`, meta: 'Toi (vendeuse) · lien de réception créé (24 h)', tone: '#6A2FC0' };
    case 'lien_reception_renouvele':
      return { title: 'Nouveau lien de réception', meta: 'Toi (vendeuse) · l’ancien lien est désactivé', tone: '#6A2FC0' };
    case 'reception_confirmee_lien':
      return { title: 'Réception confirmée par la cliente', meta: 'Via son lien personnel', tone: '#0B7A50' };
    case 'reception_confirmee_appel':
      return { title: 'Réception confirmée par appel', meta: 'Déclaré par toi, après appel à la cliente', tone: '#9A4A00' };
    case 'probleme_signale_lien':
      return { title: `Problème signalé : ${String(m.motif ?? '')}`, meta: 'Par la cliente, via son lien', tone: '#B0173A' };
    case 'commande_annulee':
      return { title: `Commande annulée : ${String(m.motif ?? '')}`, meta: 'Toi (vendeuse) · stock rendu', tone: '#B0173A' };
    default:
      return { title: event.event_type, meta: event.actor, tone: '#6B6573' };
  }
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <VendorGate>
      {(vendor, token) => <OrderDetail vendor={vendor} token={token} id={id} />}
    </VendorGate>
  );
}

type Sheet =
  | { kind: 'payment'; paymentKind: 'acompte' | 'solde' }
  | { kind: 'ship' }
  | { kind: 'message'; title: string; text: string; note: string }
  | { kind: 'call' }
  | { kind: 'cancel' }
  | null;

function OrderDetail({ vendor, token, id }: { vendor: Vendor; token: string; id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Formulaires des fiches
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('wave');
  const [txn, setTxn] = useState('');
  const [courierId, setCourierId] = useState('');
  const [newCourierName, setNewCourierName] = useState('');
  const [newCourierPhone, setNewCourierPhone] = useState('');
  const [reason, setReason] = useState('');

  // Aucun setState avant le premier await : lancee par un effet.
  const fetchDetail = useCallback(async () => {
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.data?.order) {
        throw new Error(result?.error?.message || 'Impossible de charger la commande.');
      }
      setDetail(result.data as Detail);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Impossible de charger la commande.');
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    // Faux positif : fetchDetail ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchDetail();
  }, [fetchDetail]);

  async function reload() {
    setLoading(true);
    await fetchDetail();
  }

  async function post(url: string, body: unknown): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false }> {
    const fresh = await getFreshToken();
    if (!fresh) {
      setError('Reconnecte-toi avant de continuer.');
      return { ok: false };
    }
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${fresh}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      setError('Connexion interrompue : l’action a peut-être été enregistrée. Actualise avant de réessayer.');
      return { ok: false };
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      setError(typeof result?.error?.message === 'string' ? result.error.message : 'Action impossible. Actualise la commande.');
      return { ok: false };
    }
    return { ok: true, data: (result?.data ?? {}) as Record<string, unknown> };
  }

  if (!detail) {
    return (
      <Screen>
        <BackHeader href="/dashboard/commandes" label="Retour aux commandes" title="Commande" />
        <main className="flex flex-1 flex-col gap-3 px-5 pt-4">
          {loading ? (
            <p role="status" className="py-10 text-center text-sm text-ls-muted">Chargement…</p>
          ) : (
            <>
              <p role="alert" className="ls-alert">{loadError || 'Commande introuvable.'}</p>
              <button type="button" onClick={() => void reload()} className="ls-btn-outline">Réessayer</button>
            </>
          )}
        </main>
      </Screen>
    );
  }

  const { order, payments, events, couriers, deliveryLink } = detail;
  const stage = stages[stageOf(order.status)];
  const digits = order.customer_phone_e164.replace('+', '');
  const firstName = order.customer_name.trim().split(/\s+/)[0];
  const paid = payments.filter((p) => p.confirmed_at).reduce((sum, p) => sum + p.amount_fcfa, 0);
  const remaining = order.items_total_fcfa - paid;
  const pct = Math.min(100, Math.round((paid / order.items_total_fcfa) * 100));
  const waitingDeposit = order.status === 'en_attente_acompte' || order.status === 'acompte_declare';
  const canShip = order.status === 'acompte_confirme' || (order.status === 'en_attente_acompte' && order.deposit_fcfa === 0);
  const onTheRoad = order.status === 'en_livraison' && !order.delivered_at;
  const soldeDone = payments.some((p) => p.kind === 'solde' && p.confirmed_at);
  const canPayBalance = (order.status === 'acompte_confirme' || order.status === 'en_livraison') && remaining > 0 && !soldeDone;
  const canCancel = waitingDeposit || order.status === 'acompte_confirme';
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const trackingUrl = `${origin}/c/${order.public_token}`;

  function openPayment(kind: 'acompte' | 'solde') {
    setError('');
    setAmount(String(kind === 'acompte' ? Math.min(order.deposit_fcfa || remaining, remaining) : remaining));
    setMethod('wave');
    setTxn('');
    setSheet({ kind: 'payment', paymentKind: kind });
  }

  function receiptMessage(linkToken: string) {
    const rest = remaining > 0 ? ` Reste à payer : ${formatFCFA(remaining)} à ${vendor.shop_name}, jamais en espèces au livreur.` : '';
    return `Bonjour ${firstName}, ta commande ${order.reference} est partie avec le livreur.${rest}\n\nQuand tu as ton colis entre les mains, confirme ici : ${origin}/r/${linkToken}\n(lien personnel, valable 24 h)`;
  }

  async function submitPayment(kind: 'acompte' | 'solde') {
    const value = Number(amount);
    if (!Number.isInteger(value) || value < 1 || value > remaining) {
      setError(`Le montant doit être entre 1 et ${formatFCFA(remaining)}.`);
      return;
    }
    setBusy(true);
    setError('');
    const result = await post(`/api/orders/${id}`, {
      action: 'payment', kind, amountFcfa: value, method, txnReference: txn.trim() || null,
    });
    setBusy(false);
    if (result.ok) {
      setSheet(null);
      setNotice(kind === 'acompte' ? 'Acompte enregistré.' : 'Solde enregistré.');
    }
    await reload();
  }

  async function submitShip() {
    setBusy(true);
    setError('');
    let chosen = courierId;
    if (!chosen) {
      const phone = normalizePhone(newCourierPhone);
      if (newCourierName.trim().length < 2 || !phone) {
        setBusy(false);
        setError('Choisis un livreur ou saisis son nom et son numéro.');
        return;
      }
      const created = await post('/api/couriers', { name: newCourierName.trim(), phone });
      if (!created.ok || typeof created.data.id !== 'string') {
        setBusy(false);
        return;
      }
      chosen = created.data.id;
    }
    const result = await post(`/api/orders/${id}`, { action: 'ship', courierId: chosen });
    setBusy(false);
    if (result.ok && typeof result.data.linkToken === 'string') {
      setSheet({
        kind: 'message',
        title: 'Le colis part',
        text: receiptMessage(result.data.linkToken),
        note: 'Ce lien ne sera plus affiché ensuite. Si besoin, tu pourras en créer un nouveau.',
      });
    }
    await reload();
  }

  async function renewLink() {
    setBusy(true);
    setError('');
    const result = await post(`/api/orders/${id}`, { action: 'renew_link' });
    setBusy(false);
    if (result.ok && typeof result.data.linkToken === 'string') {
      setSheet({
        kind: 'message',
        title: 'Nouveau lien de réception',
        text: receiptMessage(result.data.linkToken),
        note: 'L’ancien lien ne fonctionne plus.',
      });
    }
    await reload();
  }

  async function simpleAction(body: unknown, success: string) {
    setBusy(true);
    setError('');
    const result = await post(`/api/orders/${id}`, body);
    setBusy(false);
    if (result.ok) {
      setSheet(null);
      setNotice(success);
    }
    await reload();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Copié.');
    } catch {
      setNotice('Copie impossible : sélectionne le texte à la main.');
    }
  }

  const sheetTitle = sheet?.kind === 'payment'
    ? (sheet.paymentKind === 'acompte' ? 'J’ai reçu l’acompte' : 'J’ai reçu le solde')
    : sheet?.kind === 'ship' ? 'Envoyer au livreur'
    : sheet?.kind === 'message' ? sheet.title
    : sheet?.kind === 'call' ? 'Réception confirmée par appel'
    : sheet?.kind === 'cancel' ? 'Annuler la commande' : '';

  const chip = (on: boolean) => `min-h-11 rounded-[14px] px-3 text-sm font-semibold ${on
    ? 'border-2 border-ls-ink bg-ls-ink text-white' : 'border border-ls-field bg-white text-ls-ink'}`;

  return (
    <Screen>
      <BackHeader
        href="/dashboard/commandes"
        label="Retour aux commandes"
        title={order.reference}
        subtitle={`Notée le ${formatDateTime(order.created_at)}`}
        right={<span className={`shrink-0 rounded-full px-2.5 py-1.5 text-xs font-semibold ${stage.bg} ${stage.fg}`}>
          {statusLabels[order.status] ?? stage.chip}
        </span>}
      />

      <main className="flex flex-1 flex-col gap-3 px-5 pb-6 pt-1">
        {notice && <p role="status" className="ls-success">{notice}</p>}
        {error && !sheet && <p role="alert" className="ls-alert">{error}</p>}
        {order.status === 'litige' && (
          <p role="alert" className="ls-alert">La cliente a signalé un problème avec son lien. Appelle-la pour vérifier.</p>
        )}
        {order.status === 'annulee' && order.cancellation_reason && (
          <p className="ls-alert">Commande annulée : {order.cancellation_reason}</p>
        )}

        <section className="ls-card flex items-center gap-3 p-3.5">
          <Initials name={order.customer_name} style={{ background: tintFor(order.customer_phone_e164) }}
            className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[14px] font-display font-bold" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">{order.customer_name}</p>
            <p className="truncate text-[13px] text-ls-muted">{displayPhone(order.customer_phone_e164)} · {order.delivery_area}</p>
          </div>
          <a href={`tel:${order.customer_phone_e164}`} aria-label={`Appeler ${order.customer_name}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-ls-field bg-white">
            <Phone size={18} aria-hidden="true" />
          </a>
          <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer"
            aria-label={`Écrire à ${order.customer_name} sur WhatsApp`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-ls-green-bg text-ls-green">
            <MessageCircle size={18} aria-hidden="true" />
          </a>
        </section>

        {order.delivery_note && (
          <p className="ls-card p-3.5 text-sm text-ls-soft"><span className="font-semibold text-ls-ink">Note : </span>{order.delivery_note}</p>
        )}

        <section className="ls-card flex flex-col gap-3 p-3.5">
          <ul className="flex flex-col gap-3">
            {order.order_items.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <span style={{ background: tintFor(item.product_code) }}
                  className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[14px] px-1 text-center font-display text-[11px] font-bold">
                  {item.product_code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{item.product_name}</span>
                  <span className="block text-[13px] text-ls-muted">
                    {item.variant_options ? `${variantLabel(item.variant_options)} · ` : ''}{item.quantity} × {formatFCFA(item.unit_price_fcfa)}
                  </span>
                </span>
                <span className="font-bold">{formatFCFA(item.unit_price_fcfa * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-3 gap-2 border-t border-[#EFEBE6] pt-3">
            <div>
              <p className="text-xs text-ls-muted">Acompte convenu</p>
              <p className="mt-0.5 font-bold">{formatFCFA(order.deposit_fcfa)}</p>
            </div>
            <div>
              <p className="text-xs text-ls-muted">Reçu</p>
              <p className="mt-0.5 font-bold text-ls-green">{formatFCFA(paid)}</p>
            </div>
            <div>
              <p className="text-xs text-ls-muted">Reste à payer</p>
              <p className="mt-0.5 font-bold text-ls-orange">{formatFCFA(Math.max(0, remaining))}</p>
            </div>
          </div>
          <span className="block h-2 overflow-hidden rounded-full bg-[#EFEBE6]" aria-hidden="true">
            <span className="block h-full rounded-full bg-ls-green transition-all" style={{ width: `${pct}%` }} />
          </span>
          {payments.length > 0 && (
            <ul className="flex flex-col gap-1 text-[13px] text-ls-soft">
              {payments.map((p) => (
                <li key={p.id}>
                  {p.kind === 'acompte' ? 'Acompte' : 'Solde'} : {formatFCFA(p.amount_fcfa)} · {methodLabel(p.method)}
                  {p.txn_reference ? ` · réf. ${p.txn_reference}` : ''} · déclaré par {p.declared_by === 'vendeuse' ? 'toi' : p.declared_by}
                </li>
              ))}
            </ul>
          )}
        </section>

        {(order.shipped_at || order.delivered_at) && (
          <section className="grid grid-cols-2 gap-2.5">
            <div className={`rounded-2xl p-3 ${remaining <= 0 ? 'bg-ls-green-bg text-ls-green-fg' : 'border border-dashed border-[#D9D3DC] bg-white text-ls-soft'}`}>
              <p className="text-xs font-semibold">Paiement</p>
              <p className="mt-1 text-[13px]">{remaining <= 0 ? 'Tout est payé' : `Reste ${formatFCFA(remaining)}`}</p>
            </div>
            <div className={`rounded-2xl p-3 ${order.delivered_at ? 'bg-ls-green-bg text-ls-green-fg' : 'border border-dashed border-[#D9D3DC] bg-white text-ls-soft'}`}>
              <p className="text-xs font-semibold">Réception du colis</p>
              <p className="mt-1 text-[13px]">
                {order.delivered_at
                  ? (events.some((e) => e.event_type === 'reception_confirmee_appel') ? 'Confirmée par appel (déclaré par toi)' : 'Confirmée par la cliente')
                  : `En attente de ${firstName}`}
              </p>
            </div>
          </section>
        )}

        {onTheRoad && deliveryLink && (
          <section className="ls-card flex flex-col gap-2 p-3.5 text-[13px] text-ls-soft">
            <p className="flex items-center gap-2 font-semibold text-ls-ink"><Truck size={16} aria-hidden="true" /> Lien de réception</p>
            <p>
              {deliveryLink.revokedAt ? 'Le dernier lien a été désactivé.'
                : isPast(deliveryLink.expiresAt) ? 'Le lien a expiré.'
                : `Valable jusqu’au ${formatDateTime(deliveryLink.expiresAt)}, une seule utilisation.`}
            </p>
          </section>
        )}

        <section className="ls-card px-3.5 pb-1 pt-3.5">
          <h2 className="mb-2.5 font-display text-base font-bold">Historique</h2>
          <ol className="flex flex-col">
            {[...events].reverse().map((event) => {
              const info = describeEvent(event);
              return (
                <li key={event.id} className="flex gap-3 pb-3">
                  <span className="mt-1 h-3 w-3 shrink-0 rounded-full border-[3px] border-white" aria-hidden="true"
                    style={{ background: info.tone, boxShadow: `0 0 0 2px ${info.tone}` }} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{info.title}</span>
                    <span className="block text-xs text-ls-muted">{info.meta} · {formatDateTime(event.created_at)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="pb-3 text-xs text-ls-muted">L’historique ne se modifie pas : chaque action s’ajoute.</p>
        </section>
      </main>

      <footer className="sticky bottom-0 flex flex-col gap-2 border-t border-ls-line bg-white px-5 pb-5 pt-3">
        {waitingDeposit && order.deposit_fcfa > 0 && (
          <button type="button" onClick={() => openPayment('acompte')} className="ls-btn-dark">J’ai reçu l’acompte</button>
        )}
        {canShip && (
          <button type="button" onClick={() => { setError(''); setCourierId(couriers[0]?.id ?? ''); setSheet({ kind: 'ship' }); }}
            className="ls-btn-dark">Envoyer au livreur</button>
        )}
        {canPayBalance && !waitingDeposit && (
          <button type="button" onClick={() => openPayment('solde')} className={order.delivered_at ? 'ls-btn-dark' : 'ls-btn-outline'}>
            J’ai reçu le solde ({formatFCFA(remaining)})
          </button>
        )}
        {onTheRoad && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => void renewLink()} className="ls-btn-outline px-2 text-sm">
              Nouveau lien
            </button>
            <button type="button" onClick={() => { setError(''); setSheet({ kind: 'call' }); }} className="ls-btn-outline px-2 text-sm">
              Confirmée par appel
            </button>
          </div>
        )}
        {order.status === 'livree_payee' && (
          <p className="rounded-[14px] bg-ls-green-bg p-3.5 text-center font-semibold text-ls-green-fg">Vente terminée : payée et reçue.</p>
        )}
        <div className="flex items-center justify-center gap-4">
          {order.status !== 'annulee' && (
            <button type="button" className="min-h-11 text-[13px] font-semibold text-ls-muted underline"
              onClick={() => setSheet({
                kind: 'message', title: 'Lien de suivi',
                text: `Bonjour ${firstName}, merci pour ta commande ${order.reference} chez ${vendor.shop_name}. Tu peux la suivre ici : ${trackingUrl}`,
                note: 'Ce lien permet seulement de voir la commande. Il ne confirme rien.',
              })}>
              Lien de suivi
            </button>
          )}
          {canCancel && (
            <button type="button" className="min-h-11 text-[13px] font-semibold text-ls-coral-dark underline"
              onClick={() => { setError(''); setReason(''); setSheet({ kind: 'cancel' }); }}>
              Annuler la commande
            </button>
          )}
          <button type="button" onClick={() => void reload()} aria-label="Actualiser la commande"
            className="flex min-h-11 items-center gap-1 text-[13px] font-semibold text-ls-muted">
            <RefreshCw size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
        </div>
      </footer>

      {sheet && (
        <div className="fixed inset-0 z-20 flex flex-col justify-end bg-[rgba(15,12,18,0.55)]">
          <button type="button" onClick={() => !busy && setSheet(null)} aria-label="Fermer" className="flex-1" />
          <section aria-label={sheetTitle}
            className="mx-auto flex max-h-[90vh] w-full max-w-md animate-ls-up flex-col gap-3.5 overflow-y-auto rounded-t-[28px] bg-white px-5 pb-5 pt-2.5">
            <span className="h-[5px] w-10 self-center rounded-full bg-[#DDD7E0]" aria-hidden="true" />
            <h2 className="font-display text-[22px] font-bold">{sheetTitle}</h2>

            {sheet.kind === 'payment' && (
              <>
                <p className="rounded-[14px] bg-ls-orange-bg p-3 text-[13px] leading-relaxed text-ls-orange-fg">
                  Ouvre d’abord ton application Wave (ou Orange Money…) et vérifie que l’argent est bien arrivé.
                  Une capture d’écran n’est pas une preuve. Cette déclaration sera visible dans l’historique.
                </p>
                <label className="block">
                  <span className="ls-label">Montant reçu (FCFA)</span>
                  <input className="ls-field font-display text-xl font-bold" inputMode="numeric" value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
                  <span className="ls-hint">
                    {sheet.paymentKind === 'acompte' ? `Acompte convenu : ${formatFCFA(order.deposit_fcfa)}. ` : ''}
                    Reste à payer : {formatFCFA(remaining)}.
                  </span>
                </label>
                <div>
                  <p className="ls-label">Reçu par</p>
                  <div className="grid grid-cols-3 gap-2">
                    {methods.map(([key, label]) => (
                      <button key={key} type="button" onClick={() => setMethod(key)} className={chip(method === key)}>{label}</button>
                    ))}
                  </div>
                </div>
                <label className="block">
                  <span className="ls-label">Référence de la transaction <span className="font-normal text-ls-muted">(facultative)</span></span>
                  <input className="ls-field" maxLength={64} value={txn} onChange={(e) => setTxn(e.target.value)} placeholder="Ex. T-8XK2Q" />
                </label>
                {error && <p role="alert" className="ls-alert">{error}</p>}
                <button type="button" disabled={busy} onClick={() => void submitPayment(sheet.paymentKind)} className="ls-btn-green">
                  {busy ? 'Enregistrement…' : `Je confirme avoir reçu ${formatFCFA(Number(amount) || 0)}`}
                </button>
              </>
            )}

            {sheet.kind === 'ship' && (
              <>
                {couriers.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="ls-label">Livreur</p>
                    {couriers.map((courier) => (
                      <button key={courier.id} type="button" onClick={() => setCourierId(courier.id)}
                        className={`flex items-center justify-between text-left ${chip(courierId === courier.id)} px-3.5 py-2.5`}>
                        <span>{courier.name}</span>
                        <span className="text-xs font-medium opacity-80">{displayPhone(courier.phone_e164)}</span>
                      </button>
                    ))}
                    <button type="button" onClick={() => setCourierId('')} className={chip(courierId === '')}>Nouveau livreur</button>
                  </div>
                )}
                {courierId === '' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="ls-label">Nom du livreur</span>
                      <input className="ls-field" maxLength={60} value={newCourierName} onChange={(e) => setNewCourierName(e.target.value)} placeholder="Koffi" />
                    </label>
                    <label className="block">
                      <span className="ls-label">Téléphone</span>
                      <input className="ls-field" type="tel" inputMode="tel" value={newCourierPhone}
                        onChange={(e) => setNewCourierPhone(e.target.value)} placeholder="05 01 02 03 04" />
                    </label>
                  </div>
                )}
                <p className="text-[13px] leading-relaxed text-ls-muted">
                  Un lien personnel de réception sera créé pour {firstName} (24 h, une seule utilisation).
                  Le livreur ne doit pas encaisser d’argent.
                </p>
                {error && <p role="alert" className="ls-alert">{error}</p>}
                <button type="button" disabled={busy} onClick={() => void submitShip()} className="ls-btn-dark">
                  {busy ? 'Enregistrement…' : 'Le colis part'}
                </button>
              </>
            )}

            {sheet.kind === 'message' && (
              <>
                <p className="text-sm text-ls-soft">Message prêt à envoyer à {firstName} :</p>
                <p className="self-end whitespace-pre-line rounded-[16px_16px_4px_16px] bg-[#DCF8C6] px-3.5 py-3 text-sm leading-relaxed">
                  {sheet.text}
                </p>
                <p className="text-xs text-ls-muted">{sheet.note}</p>
                <a href={`https://wa.me/${digits}?text=${encodeURIComponent(sheet.text)}`} target="_blank" rel="noopener noreferrer"
                  className="ls-btn-green"><MessageCircle size={20} aria-hidden="true" /> Ouvrir WhatsApp et envoyer</a>
                <button type="button" onClick={() => void copy(sheet.text)} className="ls-btn-outline">
                  <Copy size={18} aria-hidden="true" /> Copier le message
                </button>
              </>
            )}

            {sheet.kind === 'call' && (
              <>
                <p className="rounded-[14px] bg-ls-orange-bg p-3 text-[13px] leading-relaxed text-ls-orange-fg">
                  Seulement si tu as appelé {firstName} et qu’elle t’a confirmé avoir son colis entre les mains.
                  Ce sera noté « Livraison confirmée manuellement par la vendeuse, après appel », jamais comme un clic de la cliente.
                </p>
                {error && <p role="alert" className="ls-alert">{error}</p>}
                <button type="button" disabled={busy} onClick={() => void simpleAction({ action: 'receipt_call' }, 'Réception enregistrée (après appel).')}
                  className="ls-btn-dark">{busy ? 'Enregistrement…' : 'Je confirme : elle a son colis'}</button>
              </>
            )}

            {sheet.kind === 'cancel' && (
              <>
                <p className="text-[13px] leading-relaxed text-ls-soft">
                  Le stock sera rendu. {paid > 0 ? `Tu as déjà reçu ${formatFCFA(paid)} : pense à rembourser ${firstName}.` : ''}
                </p>
                <label className="block">
                  <span className="ls-label">Motif</span>
                  <input className="ls-field" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)}
                    placeholder="Ex. Cliente injoignable" />
                </label>
                {error && <p role="alert" className="ls-alert">{error}</p>}
                <button type="button" disabled={busy || reason.trim().length < 3}
                  onClick={() => void simpleAction({ action: 'cancel', reason: reason.trim() }, 'Commande annulée, stock rendu.')}
                  className="ls-btn bg-ls-coral-dark text-white">{busy ? 'Annulation…' : 'Annuler la commande'}</button>
              </>
            )}
          </section>
        </div>
      )}
    </Screen>
  );
}
