'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase-client';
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

const fieldClass =
  'mt-1 w-full rounded-xl border border-white/15 bg-[#101119] px-3 py-3 text-white outline-none focus:border-rose-400';

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState<Form>(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);

  // Aucun setState avant le premier await : cette fonction est lancee
  // par un effet au montage (l'etat initial est deja "chargement").
  const fetchProducts = useCallback(async () => {
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const token = data.session?.access_token;

      if (sessionError || !token) {
        setNeedsAuth(true);
        return;
      }

      setNeedsAuth(false);
      const response = await fetch('/api/products', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });

      if (response.status === 401) {
        setNeedsAuth(true);
        return;
      }

      if (!response.ok) throw new Error('Chargement impossible.');
      const result = await response.json();
      if (!Array.isArray(result.data)) throw new Error('Réponse invalide.');
      setProducts(result.data as Product[]);
    } catch {
      setError('Impossible de charger les produits. Réessaie dans un instant.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Rechargement demande par la vendeuse (bouton, apres creation).
  async function reloadProducts() {
    setLoading(true);
    setError('');
    await fetchProducts();
  }

  useEffect(() => {
    // Faux positif : fetchProducts ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchProducts();
  }, [fetchProducts]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const token = data.session?.access_token;

      if (sessionError || !token) {
        setNeedsAuth(true);
        setError('Reconnecte-toi avant de continuer.');
        return;
      }

      const response = await fetch('/api/products', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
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
        if (response.status === 401) setNeedsAuth(true);
        const message =
          typeof result?.error?.message === 'string'
            ? result.error.message
            : 'Enregistrement impossible.';
        throw new Error(message);
      }

      setForm(initialForm);
      setNotice('Produit enregistré en brouillon.');
      await reloadProducts();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur de connexion.';
      setError(
        `${message} Vérifie la liste avant de réessayer : l’enregistrement a pu réussir.`
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0a0b10] text-white">
      <header className="border-b border-white/10 bg-[#12131c]">
        <div className="mx-auto max-w-5xl px-4 py-5">
          <Link href="/dashboard" className="text-sm text-rose-300 hover:text-rose-200">
            ← Retour au tableau de bord
          </Link>
          <h1 className="mt-3 text-2xl font-bold">Mes produits</h1>
          <p className="mt-1 text-sm text-gray-400">
            Prépare tes articles avant leur publication.
          </p>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#12131c] p-5">
          <h2 className="text-lg font-semibold">Ajouter un produit simple</h2>
          <p className="mt-2 text-sm leading-6 text-gray-400">
            Le produit sera enregistré en brouillon. L’ajout de vraies photos et
            de variantes sera disponible dans une prochaine étape.
          </p>

          {needsAuth && (
            <p className="mt-4 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-200">
              Une connexion est nécessaire.{' '}
              <Link href="/auth" className="underline">Se connecter</Link>
            </p>
          )}

          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-200">
              {error}
            </p>
          )}

          {notice && (
            <p role="status" className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-200">
              {notice}
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <label className="block text-sm text-gray-300">
              Nom du produit
              <input
                className={fieldClass}
                required minLength={2} maxLength={100}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm text-gray-300">
                Code produit
                <input
                  className={fieldClass}
                  required minLength={2} maxLength={12}
                  pattern="[A-Za-z0-9-]{2,12}"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                />
                <span className="mt-1 block text-xs text-gray-500">
                  Lettres, chiffres ou tirets ; unique dans ta boutique.
                </span>
              </label>

              <label className="block text-sm text-gray-300">
                Catégorie
                <select
                  className={fieldClass}
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  <option value="autre">Autre</option>
                  <option value="vetements">Vêtements</option>
                  <option value="friperie">Friperie</option>
                  <option value="cosmetiques">Cosmétiques</option>
                  <option value="nourriture">Nourriture</option>
                  <option value="accessoires">Accessoires</option>
                  <option value="objets">Objets</option>
                </select>
              </label>
            </div>

            <label className="block text-sm text-gray-300">
              Description <span className="text-gray-500">(facultative)</span>
              <textarea
                className={fieldClass}
                rows={3} maxLength={2000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm text-gray-300">
                Prix en FCFA
                <input
                  className={fieldClass}
                  type="number" inputMode="numeric" required
                  min={1} max={2147483647} step={1}
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </label>

              <label className="block text-sm text-gray-300">
                Stock disponible
                <input
                  className={fieldClass}
                  type="number" inputMode="numeric" required
                  min={0} max={2147483647} step={1}
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </label>
            </div>

            <label className="block text-sm text-gray-300">
              État <span className="text-gray-500">(si applicable)</span>
              <select
                className={fieldClass}
                value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value })}
              >
                <option value="">Non applicable</option>
                <option value="neuf">Neuf</option>
                <option value="occasion">Occasion</option>
                <option value="reconditionne">Reconditionné</option>
              </select>
            </label>

            <label className="flex items-center gap-3 text-sm text-gray-300">
              <input
                type="checkbox"
                checked={form.perishable}
                onChange={(e) => setForm({ ...form, perishable: e.target.checked })}
              />
              Ce produit est périssable
            </label>

            {form.perishable && (
              <label className="block text-sm text-gray-300">
                Date de péremption <span className="text-gray-500">(facultative)</span>
                <input
                  className={fieldClass}
                  type="date"
                  value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                />
              </label>
            )}

            <button
              type="submit"
              disabled={saving || needsAuth}
              className="w-full rounded-xl bg-rose-500 px-4 py-3 font-semibold hover:bg-rose-400 disabled:opacity-50"
            >
              {saving ? 'Enregistrement…' : 'Enregistrer le brouillon'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#12131c] p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Tes produits</h2>
            <button
              type="button"
              onClick={() => void reloadProducts()}
              className="text-sm text-rose-300 hover:text-rose-200"
            >
              Actualiser
            </button>
          </div>

          <p className="mt-2 text-sm text-gray-400">
            Les 100 produits les plus récents sont affichés. La modification et
            la suppression seront ajoutées ensuite.
          </p>

          {loading ? (
            <p className="mt-6 text-sm text-gray-400">Chargement…</p>
          ) : products.length === 0 ? (
            <p className="mt-6 text-sm text-gray-400">
              Aucun produit affiché pour le moment.
            </p>
          ) : (
            <ul className="mt-5 space-y-3">
              {products.map((product) => (
                <li key={product.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{product.name}</p>
                      <p className="mt-1 text-xs text-gray-400">
                        Code : {product.code} · {product.category}
                      </p>
                    </div>
                    <span className="rounded-full bg-white/10 px-2 py-1 text-xs text-gray-300">
                      {product.is_active ? 'Actif' : 'Brouillon / inactif'}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-gray-300">
                    {new Intl.NumberFormat('fr-FR').format(product.price_fcfa)} FCFA
                    {' · '}Stock simple, utilisé sans variantes : {product.stock}
                  </p>
                  <ProductPhotosManager productId={product.id} productName={product.name} />
                  <ProductVariantsManager productId={product.id} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}