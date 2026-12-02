'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Minus, Plus, Search, X } from 'lucide-react';
import { formatFCFA } from '@/lib/format';
import VendorGate from '@/components/vendor/vendor-gate';
import { getFreshToken, type Vendor } from '@/components/vendor/use-vendor';
import { useOrders } from '@/components/vendor/use-orders';
import { normalizePhone, displayPhone, tintFor, variantLabel } from '@/components/vendor/orders';

type Product = {
  id: string;
  code: string;
  name: string;
  price_fcfa: number;
  stock: number;
  is_active: boolean;
};

type Variant = {
  id: string;
  option_values: Record<string, string>;
  stock: number;
};

type Customer = { name: string; phone: string; area: string };

const depositChoices = [0, 2000, 5000];

export default function LivePage() {
  return (
    <VendorGate>
      {(vendor, token) => <LiveMode vendor={vendor} token={token} />}
    </VendorGate>
  );
}

function LiveMode({ vendor, token }: { vendor: Vendor; token: string }) {
  const { orders, reload: reloadOrders } = useOrders(token);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');

  // Compteurs de la session de live (depuis l'ouverture de l'ecran).
  const [sessionCount, setSessionCount] = useState(0);
  const [sessionAmount, setSessionAmount] = useState(0);
  const [toast, setToast] = useState<{ title: string; text: string } | null>(null);

  // Fiche de commande
  const [selected, setSelected] = useState<Product | null>(null);
  const [variants, setVariants] = useState<Variant[] | null>(null);
  const [variantsError, setVariantsError] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [deposit, setDeposit] = useState(2000);
  const [customDeposit, setCustomDeposit] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Derniere lecture de variantes : une reponse plus ancienne est ignoree.
  const variantsRequest = useRef(0);

  // Aucun setState avant le premier await : lancee par un effet.
  const fetchProducts = useCallback(async () => {
    try {
      const response = await fetch('/api/products', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(result?.data)) {
        throw new Error(result?.error?.message || 'Impossible de charger les produits.');
      }
      setProducts(result.data as Product[]);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Impossible de charger les produits.');
    } finally {
      setLoadingProducts(false);
    }
  }, [token]);

  useEffect(() => {
    // Faux positif : fetchProducts ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchProducts();
  }, [fetchProducts]);

  // Session de live annoncee aux clientes (badge "En live" dans Decouvrir).
  const [liveOn, setLiveOn] = useState<boolean | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState('');

  const fetchLive = useCallback(async () => {
    try {
      const response = await fetch('/api/live', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error?.message || 'État du live inconnu.');
      setLiveOn(Boolean(result?.data));
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'État du live inconnu.');
    }
  }, [token]);

  useEffect(() => {
    // Faux positif : fetchLive ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchLive();
  }, [fetchLive]);

  async function toggleLive(action: 'start' | 'end') {
    setLiveBusy(true);
    setLiveError('');
    try {
      const fresh = await getFreshToken();
      if (!fresh) throw new Error('Reconnecte-toi avant de continuer.');
      const response = await fetch('/api/live', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fresh}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error?.message || 'Action impossible.');
      setLiveOn(action === 'start');
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Action impossible.');
      void fetchLive();
    } finally {
      setLiveBusy(false);
    }
  }

  const shown = useMemo(() => {
    const query = search.trim().toUpperCase();
    if (!query) return products;
    return products.filter((product) =>
      product.code.includes(query) || product.name.toUpperCase().includes(query));
  }, [products, search]);

  // Clientes recentes (dernieres commandes), sans doublon de numero.
  const recents = useMemo(() => {
    const seen = new Set<string>();
    const list: Customer[] = [];
    for (const order of orders) {
      if (seen.has(order.customer_phone_e164)) continue;
      seen.add(order.customer_phone_e164);
      list.push({ name: order.customer_name, phone: order.customer_phone_e164, area: order.delivery_area });
      if (list.length === 6) break;
    }
    return list;
  }, [orders]);

  function openProduct(product: Product) {
    setSelected(product);
    setVariants(null);
    setVariantsError('');
    setVariantId('');
    setQuantity(1);
    setError('');
    void loadVariants(product);
  }

  // Relit le stock des tailles. Garde la taille choisie si elle est encore disponible.
  async function loadVariants(product: Product) {
    const request = ++variantsRequest.current;
    try {
      const fresh = await getFreshToken();
      if (!fresh) throw new Error('Reconnecte-toi avant de continuer.');
      const response = await fetch(`/api/products/${encodeURIComponent(product.id)}/variants`, {
        headers: { Authorization: `Bearer ${fresh}` },
        cache: 'no-store',
      });
      const result = await response.json().catch(() => null);
      if (request !== variantsRequest.current) return;
      if (!response.ok || !Array.isArray(result?.data)) {
        throw new Error(result?.error?.message || 'Lecture des tailles impossible.');
      }
      const list = result.data as Variant[];
      setVariants(list);
      setVariantId((current) => {
        if (list.some((variant) => variant.id === current && variant.stock > 0)) return current;
        return list.find((variant) => variant.stock > 0)?.id ?? '';
      });
    } catch (err) {
      if (request !== variantsRequest.current) return;
      setVariantsError(err instanceof Error ? err.message : 'Lecture des tailles impossible.');
    }
  }

  function closeSheet() {
    if (saving) return;
    variantsRequest.current += 1;
    setSelected(null);
    setError('');
  }

  const selectedVariant = variants?.find((variant) => variant.id === variantId) ?? null;
  const hasVariants = (variants?.length ?? 0) > 0;
  const available = hasVariants ? (selectedVariant?.stock ?? 0) : (selected?.stock ?? 0);
  const total = selected ? selected.price_fcfa * quantity : 0;
  const depositValue = useCustom ? Number(customDeposit || '0') : deposit;
  const balance = total - (Number.isInteger(depositValue) ? depositValue : 0);

  const missingClient = name.trim().length < 2 || !normalizePhone(phone) || area.trim().length < 2;
  const cannotSave = !selected || variants === null || (hasVariants && !selectedVariant)
    || available < quantity || missingClient || saving;
  const saveLabel = saving ? 'Enregistrement…'
    : variants === null ? 'Lecture du stock…'
    : hasVariants && !selectedVariant ? 'Choisis une taille'
    : available < quantity ? 'Stock insuffisant'
    : missingClient ? 'Ajoute le nom, le téléphone et le quartier'
    : `Enregistrer · ${formatFCFA(total)}`;

  async function save() {
    if (cannotSave || !selected) return;
    setError('');

    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      setError('Numéro non reconnu. Exemple : 07 12 34 56 78.');
      return;
    }
    if (!Number.isInteger(depositValue) || depositValue < 0 || depositValue > total) {
      setError('L’acompte doit être un nombre entier entre 0 et le total.');
      return;
    }

    setSaving(true);
    try {
      const fresh = await getFreshToken();
      if (!fresh) {
        setError('Reconnecte-toi avant de continuer.');
        return;
      }

      let response: Response;
      try {
        response = await fetch('/api/orders', {
          method: 'POST',
          headers: { Authorization: `Bearer ${fresh}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerName: name.trim(),
            customerPhone: normalizedPhone,
            deliveryArea: area.trim(),
            deliveryNote: null,
            depositFcfa: depositValue,
            items: [{ productId: selected.id, variantId: selectedVariant?.id ?? null, quantity }],
          }),
        });
      } catch {
        // La requete a pu arriver au serveur avant la coupure.
        setError('Connexion interrompue : la commande a peut-être été enregistrée. Vérifie la liste avant de réessayer.');
        void reloadOrders();
        return;
      }

      const result = await response.json().catch(() => null);
      if (response.status !== 201 || typeof result?.data?.reference !== 'string') {
        setError(typeof result?.error?.message === 'string'
          ? result.error.message
          : 'Enregistrement incertain. Vérifie la liste des commandes avant de réessayer.');
        // Le stock a pu changer (vente simultanee) : on relit.
        void fetchProducts();
        void loadVariants(selected);
        return;
      }

      const created = result.data as { reference: string; itemsTotalFcfa: number };
      setSessionCount((value) => value + 1);
      setSessionAmount((value) => value + created.itemsTotalFcfa);
      setToast({
        title: `${created.reference} enregistrée`,
        text: `${name.trim()} · ${formatFCFA(created.itemsTotalFcfa)} · stock mis à jour`,
      });
      variantsRequest.current += 1;
      setSelected(null);
      setName('');
      setPhone('');
      setArea('');
      setUseCustom(false);
      setCustomDeposit('');
      void fetchProducts();
      void reloadOrders();
    } finally {
      setSaving(false);
    }
  }

  const field = 'h-12 w-full rounded-[14px] border border-ls-field bg-white px-3.5 text-base text-ls-ink outline-none placeholder:text-[#8A8492] focus:border-ls-coral';
  const chip = (on: boolean) => `rounded-[14px] text-sm font-semibold ${on
    ? 'border-2 border-ls-ink bg-ls-ink text-white' : 'border border-ls-field bg-white text-ls-ink'}`;

  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-ink text-white">
      <header className="flex flex-col gap-3.5 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <Link href="/dashboard" aria-label="Quitter le mode live"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-ls-night">
            <X size={20} aria-hidden="true" />
          </Link>
          {liveOn ? (
            <span className="flex items-center gap-2 rounded-full bg-ls-coral px-3.5 py-2">
              <span className="h-2 w-2 animate-ls-pulse rounded-full bg-white" aria-hidden="true" />
              <span className="text-[13px] font-bold tracking-[0.08em]">EN DIRECT</span>
            </span>
          ) : (
            <span className="rounded-full bg-ls-night px-3.5 py-2 text-[13px] font-bold tracking-[0.08em]">MODE LIVE</span>
          )}
          <span className="w-11" />
        </div>
        <div className="flex items-center gap-2.5 rounded-2xl bg-ls-night px-3.5 py-2.5">
          <p className="min-w-0 flex-1 text-[13px] leading-snug text-[#CFC9D6]">
            {liveOn === null ? 'Lecture de l’état du live…'
              : liveOn ? 'Les clientes voient « En live » sur ta boutique.'
              : 'Annonce ton live : ta boutique apparaîtra « En live » pour les clientes.'}
          </p>
          {liveOn !== null && (
            <button type="button" disabled={liveBusy} onClick={() => void toggleLive(liveOn ? 'end' : 'start')}
              className={`h-10 shrink-0 rounded-xl px-3 text-[13px] font-bold disabled:opacity-50 ${liveOn ? 'bg-white text-ls-ink' : 'bg-ls-coral text-white'}`}>
              {liveBusy ? '…' : liveOn ? 'Terminer' : 'Je suis en live'}
            </button>
          )}
        </div>
        {liveError && <p role="alert" className="rounded-xl bg-white/10 p-2.5 text-[13px] text-[#FFB3C1]">{liveError}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-ls-night px-3.5 py-3">
            <p className="text-xs text-[#BDB6C6]">Commandes du live</p>
            <p className="mt-0.5 font-display text-2xl font-bold">{sessionCount}</p>
          </div>
          <div className="rounded-2xl bg-ls-night px-3.5 py-3">
            <p className="text-xs text-[#BDB6C6]">Montant vendu</p>
            <p className="mt-0.5 font-display text-2xl font-bold">{formatFCFA(sessionAmount)}</p>
          </div>
        </div>
        <label className="flex h-12 items-center gap-2.5 rounded-[14px] bg-white px-3.5 text-ls-ink">
          <Search size={18} className="text-ls-muted" aria-hidden="true" />
          <span className="sr-only">Chercher un produit</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)}
            placeholder="Code ou nom : ROBE, MIEL…" autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#8A8492]" />
        </label>
      </header>

      <main className="flex-1 rounded-t-[26px] bg-ls-bg p-4 text-ls-ink">
        {!vendor.is_active && (
          <p role="alert" className="ls-alert mb-3">Ta boutique est inactive : les commandes seront refusées.</p>
        )}
        {loadError && <p role="alert" className="ls-alert mb-3">{loadError}</p>}
        <p className="mb-3 text-[13px] text-ls-muted">Touche un produit annoncé dans le live.</p>

        {loadingProducts ? (
          <p role="status" className="py-10 text-center text-sm text-ls-muted">Chargement des produits…</p>
        ) : shown.length === 0 ? (
          <div className="rounded-[18px] border border-dashed border-[#D8D1DC] p-6 text-center text-sm text-ls-muted">
            {products.length === 0
              ? <>Aucun produit. <Link href="/dashboard/produits" className="font-semibold text-ls-coral underline">Ajoute tes produits</Link> avant le live.</>
              : 'Aucun produit ne correspond.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {shown.map((product) => (
              <button key={product.id} type="button" onClick={() => openProduct(product)}
                className="overflow-hidden rounded-[18px] border border-ls-line bg-white text-left">
                <span style={{ background: tintFor(product.code) }}
                  className="relative flex aspect-[4/3] items-center justify-center px-2">
                  <span className="break-all text-center font-display text-[22px] font-bold tracking-tight">{product.code}</span>
                  {!product.is_active && (
                    <span className="absolute left-2 top-2 rounded-full bg-ls-ink px-2 py-0.5 text-[11px] font-bold text-white">Brouillon</span>
                  )}
                </span>
                <span className="block px-3 pb-3 pt-2.5">
                  <span className="block truncate text-sm font-semibold">{product.name}</span>
                  <span className="mt-0.5 block text-sm font-bold">{formatFCFA(product.price_fcfa)}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </main>

      {toast && (
        <div role="status" className="fixed inset-x-4 top-4 z-30 mx-auto flex max-w-[calc(28rem-2rem)] animate-ls-drop items-center gap-3 rounded-[18px] bg-ls-green px-4 py-3.5 text-white shadow-[0_12px_30px_rgba(0,0,0,0.3)]">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
            <Check size={20} strokeWidth={2.5} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">{toast.title}</span>
            <span className="block truncate text-[13px] text-[#D5F2E4]">{toast.text}</span>
          </span>
          <button type="button" onClick={() => setToast(null)} aria-label="Fermer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
            <X size={16} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-20 flex flex-col justify-end bg-[rgba(15,12,18,0.55)]">
          <button type="button" onClick={closeSheet} aria-label="Fermer la fiche" className="flex-1" />
          <section aria-label="Nouvelle commande"
            className="mx-auto flex max-h-[88vh] w-full max-w-md animate-ls-up flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-white px-[18px] pb-[18px] pt-2.5 text-ls-ink">
            <span className="h-[5px] w-10 self-center rounded-full bg-[#DDD7E0]" aria-hidden="true" />

            <div className="flex items-center gap-3">
              <span style={{ background: tintFor(selected.code) }}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl px-1 text-center font-display text-[11px] font-bold">
                {selected.code}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold">{selected.name}</p>
                <p className="text-sm text-ls-muted">{formatFCFA(selected.price_fcfa)} l’unité</p>
              </div>
            </div>

            {variantsError ? (
              <p role="alert" className="ls-alert">{variantsError}</p>
            ) : variants === null ? (
              <p role="status" className="text-sm text-ls-muted">Lecture du stock…</p>
            ) : hasVariants ? (
              <div className="flex flex-col gap-2">
                <p className="text-[13px] font-semibold text-ls-soft">Taille ou modèle</p>
                <div className="flex flex-wrap gap-2">
                  {variants.map((variant) => {
                    const on = variant.id === variantId;
                    const out = variant.stock === 0;
                    return (
                      <button key={variant.id} type="button" disabled={out} onClick={() => setVariantId(variant.id)}
                        className={`min-w-[64px] rounded-[14px] px-3.5 py-2 text-center ${out
                          ? 'border border-dashed border-[#D9D3DC] bg-[#FAF8F6] text-ls-muted line-through'
                          : on ? 'border-2 border-ls-ink bg-ls-ink text-white' : 'border border-ls-field bg-white'}`}>
                        <span className="block text-base font-bold">{variantLabel(variant.option_values) || '—'}</span>
                        <span className="block text-[11px] font-medium">{out ? 'épuisé' : `${variant.stock} en stock`}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-[13px] text-ls-muted">{selected.stock} en stock</p>
            )}

            <div className="flex items-center justify-between">
              <p className="text-[13px] font-semibold text-ls-soft">Quantité</p>
              <div className="flex items-center gap-1 rounded-[14px] bg-[#F3F0EC] p-1">
                <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  aria-label="Retirer une pièce" className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-white">
                  <Minus size={18} aria-hidden="true" />
                </button>
                <span className="min-w-9 text-center font-display text-xl font-bold" aria-live="polite">{quantity}</span>
                <button type="button" onClick={() => setQuantity((value) => Math.min(999, value + 1))}
                  aria-label="Ajouter une pièce" className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-white">
                  <Plus size={18} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-[13px] font-semibold text-ls-soft">Cliente</p>
              {recents.length > 0 && (
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
                  {recents.map((customer) => {
                    const on = normalizePhone(phone) === customer.phone;
                    return (
                      <button key={customer.phone} type="button"
                        onClick={() => { setName(customer.name); setPhone(displayPhone(customer.phone)); setArea(customer.area); }}
                        className={`h-10 shrink-0 rounded-full px-3.5 text-[13px] font-semibold ${on
                          ? 'border border-ls-ink bg-ls-ink text-white' : 'border border-ls-field bg-white'}`}>
                        {customer.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <label>
                <span className="sr-only">Nom de la cliente</span>
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60}
                  placeholder="Nom (ex. Fatou D.)" autoComplete="off" className={field} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="sr-only">Téléphone</span>
                  <input value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" inputMode="tel"
                    placeholder="07 12 34 56 78" autoComplete="off" className={field} />
                </label>
                <label>
                  <span className="sr-only">Quartier</span>
                  <input value={area} onChange={(event) => setArea(event.target.value)} maxLength={100}
                    placeholder="Quartier" autoComplete="off" className={field} />
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-[13px] font-semibold text-ls-soft">Acompte demandé</p>
              <div className="grid grid-cols-4 gap-2">
                {depositChoices.map((value) => (
                  <button key={value} type="button" onClick={() => { setUseCustom(false); setDeposit(value); }}
                    className={`h-11 ${chip(!useCustom && deposit === value)}`}>
                    {value === 0 ? 'Aucun' : formatFCFA(value)}
                  </button>
                ))}
                <button type="button" onClick={() => setUseCustom(true)} className={`h-11 ${chip(useCustom)}`}>Autre</button>
              </div>
              {useCustom && (
                <label>
                  <span className="sr-only">Montant de l’acompte en FCFA</span>
                  <input value={customDeposit} onChange={(event) => setCustomDeposit(event.target.value.replace(/\D/g, ''))}
                    inputMode="numeric" placeholder="Montant en FCFA" className={field} />
                </label>
              )}
            </div>

            <div className="flex items-baseline justify-between border-t border-[#EEE9F0] pt-1">
              <span className="text-sm text-ls-muted">Reste à payer à la livraison</span>
              <span className="font-display text-lg font-bold">{formatFCFA(Math.max(0, balance))}</span>
            </div>

            {error && <p role="alert" className="ls-alert">{error}</p>}

            <button type="button" onClick={() => void save()} disabled={cannotSave}
              className={`ls-btn ${cannotSave ? 'bg-[#B8B2BE] text-white' : 'bg-ls-coral text-white'}`}>
              {saveLabel}
            </button>
            <p className="text-center text-xs text-ls-muted">Le prix et le stock sont vérifiés par le serveur.</p>
          </section>
        </div>
      )}
    </div>
  );
}
