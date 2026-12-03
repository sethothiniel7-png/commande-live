'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Search, X } from 'lucide-react';
import { formatFCFA } from '@/lib/format';
import VendorGate from '@/components/vendor/vendor-gate';
import { getFreshToken } from '@/components/vendor/use-vendor';
import { BottomNav, Screen } from '@/components/vendor/ui';
import { tintFor } from '@/components/vendor/orders';
import ProductPhotosManager from '@/components/product-photos-manager';
import ProductVariantsManager from '@/components/product-variants-manager';

type Product = {
  id: string;
  code: string;
  name: string;
  price_fcfa: number;
  stock: number;
  category: string;
  is_active: boolean;
  published_at: string | null;
  has_photo: boolean;
};

type Form = {
  code: string;
  name: string;
  description: string;
  price: string;
  stock: string;
  category: string;
  condition: string;
  perishable: boolean;
  expiresAt: string;
};

const initialForm: Form = {
  code: '',
  name: '',
  description: '',
  price: '',
  stock: '',
  category: 'autre',
  condition: '',
  perishable: false,
  expiresAt: '',
};

const categoryLabels: Record<string, string> = {
  autre: 'Autre',
  vetements: 'Vêtements',
  friperie: 'Friperie',
  cosmetiques: 'Cosmétiques',
  nourriture: 'Nourriture',
  accessoires: 'Accessoires',
  objets: 'Objets',
};

export default function ProductsPage() {
  return (
    <VendorGate>
      {(_vendor, token) => <Catalogue token={token} />}
    </VendorGate>
  );
}

function Catalogue({ token }: { token: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState<Form>(initialForm);
  const [formOpen, setFormOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<{ id: string; message: string } | null>(null);

  // Aucun setState avant le premier await : lancee par un effet au montage.
  const fetchProducts = useCallback(async () => {
    try {
      const response = await fetch('/api/products', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Chargement impossible.');
      const result = await response.json();
      if (!Array.isArray(result.data)) throw new Error('Réponse invalide.');
      setProducts(result.data as Product[]);
      setError('');
    } catch {
      setError('Impossible de charger les produits. Réessaie dans un instant.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  async function reloadProducts() {
    setLoading(true);
    await fetchProducts();
  }

  useEffect(() => {
    // Faux positif : fetchProducts ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchProducts();
  }, [fetchProducts]);

  const shown = useMemo(() => {
    const query = search.trim().toUpperCase();
    if (!query) return products;
    return products.filter((product) =>
      product.code.includes(query) || product.name.toUpperCase().includes(query));
  }, [products, search]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setFormError('');
    setNotice('');

    try {
      const fresh = await getFreshToken();
      if (!fresh) throw new Error('Reconnecte-toi avant de continuer.');

      const response = await fetch('/api/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fresh}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: form.code,
          name: form.name,
          description: form.description || null,
          priceFcfa: Number(form.price),
          stock: Number(form.stock),
          category: form.category,
          condition: form.condition || null,
          perishable: form.perishable,
          expiresAt: form.perishable ? (form.expiresAt || null) : null,
        }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof result?.error?.message === 'string'
          ? result.error.message
          : 'Enregistrement impossible.');
      }

      setForm(initialForm);
      setFormOpen(false);
      setNotice('Produit enregistré en brouillon. Ajoute une photo pour pouvoir le publier.');
      await reloadProducts();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur de connexion.';
      setFormError(`${message} Vérifie la liste avant de réessayer : l’enregistrement a pu réussir.`);
    } finally {
      setSaving(false);
    }
  }

  // Publier ou retirer de la boutique publique. L'ecran n'affiche le
  // nouvel etat qu'apres la reponse du serveur.
  async function togglePublication(product: Product) {
    if (publishingId) return;
    const visible = product.published_at === null;

    setPublishingId(product.id);
    setPublishError(null);

    try {
      const fresh = await getFreshToken();
      if (!fresh) throw new Error('Reconnecte-toi avant de continuer.');

      const response = await fetch(`/api/products/${encodeURIComponent(product.id)}/publication`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${fresh}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ visible }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof result?.error?.message === 'string'
          ? result.error.message
          : 'Changement impossible. Actualise la liste.');
      }

      const data = result?.data;
      if (typeof data?.isActive !== 'boolean'
          || (data.publishedAt !== null && typeof data.publishedAt !== 'string')) {
        throw new Error('Résultat incertain. Actualise la liste.');
      }

      setProducts((list) => list.map((item) => item.id === product.id
        ? { ...item, is_active: data.isActive, published_at: data.publishedAt }
        : item));
    } catch (err) {
      setPublishError({
        id: product.id,
        message: err instanceof Error ? err.message : 'Erreur de connexion. Actualise la liste.',
      });
    } finally {
      setPublishingId(null);
    }
  }

  return (
    <Screen>
      <header className="flex flex-col gap-3.5 px-5 pb-3 pt-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-[28px] font-bold tracking-tight">Catalogue</h1>
            <p className="text-[13px] text-ls-muted">
              {loading ? 'Chargement…' : `${products.length} produit${products.length > 1 ? 's' : ''}`}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void reloadProducts()} aria-label="Actualiser" className="ls-icon-btn">
              <RefreshCw size={18} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </button>
            <button type="button" onClick={() => { setFormOpen(!formOpen); setFormError(''); }}
              aria-label={formOpen ? 'Fermer le formulaire' : 'Ajouter un produit'} aria-expanded={formOpen}
              className="ls-icon-btn border-0 bg-ls-coral text-white">
              {formOpen ? <X size={20} aria-hidden="true" /> : <Plus size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <label className="flex h-12 items-center gap-2.5 rounded-[14px] border border-ls-field bg-white px-3.5">
          <Search size={18} className="text-ls-muted" aria-hidden="true" />
          <span className="sr-only">Chercher un produit</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Code ou nom"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#8A8492]" />
        </label>
      </header>

      <main className="flex flex-1 flex-col gap-3 px-5 pb-6 pt-1">
        {notice && <p role="status" className="ls-success">{notice}</p>}
        {error && <p role="alert" className="ls-alert">{error}</p>}

        {formOpen && (
          <form onSubmit={handleSubmit} className="ls-card flex animate-ls-up flex-col gap-4 p-4">
            <div>
              <h2 className="font-display text-lg font-bold">Nouveau produit</h2>
              <p className="mt-1 text-[13px] text-ls-muted">Enregistré en brouillon. Tu pourras ajouter photos et tailles ensuite.</p>
            </div>

            <label className="block">
              <span className="ls-label">Nom du produit</span>
              <input className="ls-field" required minLength={2} maxLength={100} placeholder="Ex. Robe wax évasée"
                value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="ls-label">Code</span>
                <input className="ls-field font-display font-bold uppercase" required minLength={2} maxLength={12}
                  pattern="[A-Za-z0-9-]{2,12}" placeholder="ROBE-12"
                  value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
              </label>
              <label className="block">
                <span className="ls-label">Catégorie</span>
                <select className="ls-field" value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {Object.entries(categoryLabels).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="-mt-2 text-xs text-ls-muted">Le code est celui que les clientes donnent pendant le live. Unique dans ta boutique.</p>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="ls-label">Prix (FCFA)</span>
                <input className="ls-field" type="number" inputMode="numeric" required min={1} max={2147483647} step={1}
                  value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </label>
              <label className="block">
                <span className="ls-label">Stock</span>
                <input className="ls-field" type="number" inputMode="numeric" required min={0} max={2147483647} step={1}
                  value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
              </label>
            </div>
            <p className="-mt-2 text-xs text-ls-muted">Si le produit a des tailles, c’est le stock de chaque taille qui compte.</p>

            <label className="block">
              <span className="ls-label">Description <span className="font-normal text-ls-muted">(facultative)</span></span>
              <textarea className="ls-field h-auto py-3" rows={3} maxLength={2000}
                value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>

            <label className="block">
              <span className="ls-label">État <span className="font-normal text-ls-muted">(si applicable)</span></span>
              <select className="ls-field" value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                <option value="">Non applicable</option>
                <option value="neuf">Neuf</option>
                <option value="occasion">Occasion</option>
                <option value="reconditionne">Reconditionné</option>
              </select>
            </label>

            <label className="flex min-h-11 items-center gap-3 text-[15px] font-medium">
              <input type="checkbox" className="h-5 w-5 accent-ls-coral" checked={form.perishable}
                onChange={(e) => setForm({ ...form, perishable: e.target.checked })} />
              Produit périssable
            </label>

            {form.perishable && (
              <label className="block">
                <span className="ls-label">Date de péremption <span className="font-normal text-ls-muted">(facultative)</span></span>
                <input className="ls-field" type="date" value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
              </label>
            )}

            {formError && <p role="alert" className="ls-alert">{formError}</p>}

            <button type="submit" disabled={saving} className="ls-btn-coral">
              {saving ? 'Enregistrement…' : 'Enregistrer le brouillon'}
            </button>
          </form>
        )}

        {!loading && shown.length === 0 && (
          <p className="rounded-[18px] border border-dashed border-[#D8D1DC] p-6 text-center text-sm text-ls-muted">
            {products.length === 0 ? 'Aucun produit. Touche + pour ajouter ton premier produit.' : 'Aucun produit ne correspond.'}
          </p>
        )}

        {shown.map((product) => {
          const open = openId === product.id;
          const visible = product.published_at !== null;
          const busy = publishingId === product.id;
          const switchId = `visible-${product.id}`;
          return (
            <article key={product.id} className="ls-card overflow-hidden">
              <button type="button" aria-expanded={open}
                onClick={() => {
                  // En refermant une fiche, on relit la liste : une photo
                  // ajoutee rend l'interrupteur utilisable.
                  if (openId) void fetchProducts();
                  setOpenId(open ? null : product.id);
                }}
                className="flex w-full items-center gap-3 p-3 text-left">
                <span style={{ background: tintFor(product.code) }}
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl px-1 text-center font-display text-xs font-bold">
                  {product.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{product.name}</span>
                  <span className="block text-sm font-bold">{formatFCFA(product.price_fcfa)}</span>
                  <span className="block text-xs text-ls-muted">
                    {categoryLabels[product.category] ?? product.category} · stock sans taille : {product.stock}
                  </span>
                </span>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${visible
                  ? 'bg-ls-green-bg text-ls-green-fg' : 'bg-ls-chip text-ls-soft'}`}>
                  {visible ? 'En ligne' : product.is_active ? 'Masqué' : 'Brouillon'}
                </span>
              </button>
              <div className="border-t border-ls-line px-3.5 py-2">
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <label htmlFor={switchId} className={`text-sm font-semibold ${product.has_photo || visible ? '' : 'text-ls-muted'}`}>
                    Visible dans ma boutique
                  </label>
                  <button id={switchId} type="button" role="switch" aria-checked={visible}
                    aria-describedby={!product.has_photo && !visible ? `${switchId}-aide` : undefined}
                    disabled={busy || (!product.has_photo && !visible)}
                    onClick={() => void togglePublication(product)}
                    className="flex h-11 w-14 shrink-0 items-center justify-center disabled:cursor-not-allowed disabled:opacity-50">
                    <span className={`flex h-7 w-12 items-center rounded-full p-0.5 transition-colors ${visible ? 'bg-ls-green' : 'bg-ls-field'}`}>
                      <span className={`h-6 w-6 rounded-full bg-white shadow transition-transform ${visible ? 'translate-x-5' : ''}`} />
                    </span>
                  </button>
                </div>
                {!product.has_photo && !visible && (
                  <p id={`${switchId}-aide`} className="pb-1 text-xs text-ls-muted">Ajoute une photo pour le rendre visible</p>
                )}
                {busy && <p role="status" className="pb-1 text-xs text-ls-muted">Enregistrement…</p>}
                {publishError?.id === product.id && (
                  <p role="alert" className="ls-alert mb-1 mt-1">{publishError.message}</p>
                )}
              </div>
              {open && (
                <div className="border-t border-ls-line px-3.5 pb-3.5">
                  <ProductPhotosManager productId={product.id} productName={product.name} />
                  <ProductVariantsManager productId={product.id} />
                </div>
              )}
            </article>
          );
        })}

        {products.length >= 100 && (
          <p className="text-center text-xs text-ls-muted">Les 100 produits les plus récents sont affichés.</p>
        )}
      </main>

      <BottomNav active="produits" />
    </Screen>
  );
}
