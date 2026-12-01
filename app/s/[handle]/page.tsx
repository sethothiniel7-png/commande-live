/* eslint-disable @next/next/no-img-element */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { MapPin, Share2 } from 'lucide-react';

type Product = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  priceFcfa: number;
  category: string;
  condition: string | null;
  photos: string[];
};

type ShopPage = {
  shop: { name: string; slug: string; city: string };
  products: Product[];
  nextCursor: string | null;
};

const categoryLabels: Record<string, string> = {
  vetements: 'Vêtements',
  friperie: 'Friperie',
  cosmetiques: 'Cosmétiques',
  nourriture: 'Nourriture',
  accessoires: 'Accessoires',
  objets: 'Objets',
  autre: 'Autre',
};

const conditionLabels: Record<string, string> = {
  neuf: 'Neuf',
  occasion: 'Occasion',
  reconditionne: 'Reconditionné',
};

function ProductImage({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="flex aspect-square items-center justify-center bg-white/5 p-4 text-center text-sm text-gray-400">
        Photo momentanément indisponible
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`Photo de ${name}`}
      onError={() => setFailed(true)}
      className="aspect-square w-full object-cover"
    />
  );
}

function ProductCard({ product }: { product: Product }) {
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, product.photos.length - 1);
  const image = product.photos[index];

  return (
    <article className="overflow-hidden rounded-2xl border border-white/10 bg-[#151722]">
      <ProductImage key={image} src={image} name={product.name} />

      {product.photos.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4 pt-4">
          {product.photos.map((photo, photoIndex) => (
            <button
              key={photo}
              type="button"
              onClick={() => setSelected(photoIndex)}
              aria-label={`Voir la photo ${photoIndex + 1} de ${product.name}`}
              aria-pressed={photoIndex === index}
              className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 ${
                photoIndex === index ? 'border-rose-400' : 'border-transparent'
              }`}
            >
              <img src={photo} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
          <span>{categoryLabels[product.category] ?? product.category}</span>
          {product.condition && (
            <span>· {conditionLabels[product.condition] ?? product.condition}</span>
          )}
          <span>· Code {product.code}</span>
        </div>
        <h2 className="break-words text-lg font-semibold text-white">{product.name}</h2>
        {product.description && (
          <p className="whitespace-pre-line break-words text-sm leading-6 text-gray-400">
            {product.description}
          </p>
        )}
        <p className="text-lg font-bold text-white">
          {new Intl.NumberFormat('fr-FR').format(product.priceFcfa)} FCFA
        </p>
      </div>
    </article>
  );
}

export default function PublicShopPage() {
  const { handle } = useParams<{ handle: string }>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<string | null>>([]);
  const [data, setData] = useState<ShopPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'not-found' | 'unavailable' | ''>('');
  const [notice, setNotice] = useState('');

  // Aucun setState avant le premier await : la fonction est lancee par un
  // effet. L'etat "chargement" est mis par les boutons de pagination ; le
  // rafraichissement automatique (liens photo) se fait sans tout masquer.
  const loadShop = useCallback(async (signal: AbortSignal) => {
    try {
      const suffix = cursor ? `?after=${encodeURIComponent(cursor)}` : '';
      const response = await fetch(`/api/shop/${encodeURIComponent(handle)}${suffix}`, {
        cache: 'no-store',
        signal,
      });

      if (response.status === 404) {
        setData(null);
        setError('not-found');
        return;
      }
      if (!response.ok) throw new Error('Boutique indisponible.');

      const result = await response.json();
      if (!result?.shop || !Array.isArray(result.products)) {
        throw new Error('Réponse invalide.');
      }

      setData(result as ShopPage);
      setError('');
    } catch {
      if (!signal.aborted) {
        setData(null);
        setError('unavailable');
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [handle, cursor]);

  useEffect(() => {
    const controller = new AbortController();
    // Faux positif : loadShop ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadShop(controller.signal);

    const timer = window.setInterval(() => {
      void loadShop(controller.signal);
    }, 240_000);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [loadShop]);

  async function shareShop() {
    setNotice('');
    try {
      if (navigator.share) {
        await navigator.share({ title: data?.shop.name, url: window.location.href });
      } else {
        await navigator.clipboard.writeText(window.location.href);
        setNotice('Lien copié.');
      }
    } catch {
      setNotice('Tu peux copier le lien directement depuis ton navigateur.');
    }
  }

  return (
    <main className="min-h-screen bg-[#0b0d14] text-white">
      <header className="border-b border-white/10 bg-[#11131d]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <span className="text-sm font-bold tracking-wide text-rose-300">LiveShop</span>
          {data && (
            <button
              type="button"
              onClick={() => void shareShop()}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm text-gray-200 hover:bg-white/5"
            >
              <Share2 size={16} /> Partager
            </button>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {loading ? (
          <p role="status" className="py-12 text-center text-gray-400">Chargement de la boutique…</p>
        ) : error ? (
          <div className="rounded-2xl border border-white/10 bg-[#151722] p-8 text-center">
            <h1 className="text-xl font-semibold">
              {error === 'not-found' ? 'Boutique introuvable' : 'Boutique temporairement indisponible'}
            </h1>
            <p className="mt-2 text-sm text-gray-400">
              {error === 'not-found'
                ? 'Vérifie le lien que tu as reçu.'
                : 'Réessaie dans quelques instants.'}
            </p>
          </div>
        ) : data && (
          <>
            <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#1c1b2a] to-[#12141e] p-6 sm:p-10">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-300">
                Boutique LiveShop
              </p>
              <h1 className="mt-3 break-words text-3xl font-bold sm:text-4xl">
                {data.shop.name}
              </h1>
              <p className="mt-3 inline-flex items-center gap-2 text-sm text-gray-400">
                <MapPin size={15} /> {data.shop.city}
              </p>
              {notice && <p role="status" className="mt-3 text-sm text-emerald-300">{notice}</p>}
            </section>

            <section className="mt-10">
              <div className="mb-5">
                <h2 className="text-xl font-bold">Les produits</h2>
                <p className="mt-1 text-sm text-gray-400">
                  Les commandes ne sont pas encore disponibles.
                </p>
              </div>

              {data.products.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#151722] p-8 text-center text-sm text-gray-400">
                  {cursor || data.nextCursor
                    ? 'Aucun produit affichable sur cette page.'
                    : 'Aucun produit publié avec photo pour le moment.'}
                </div>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {data.products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              )}

              {(history.length > 0 || data.nextCursor) && (
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoading(true);
                        setCursor(history[history.length - 1]);
                        setHistory(history.slice(0, -1));
                      }}
                      className="rounded-xl border border-white/15 px-4 py-2 text-sm hover:bg-white/5"
                    >
                      Page précédente
                    </button>
                  )}
                  {data.nextCursor && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoading(true);
                        setHistory([...history, cursor]);
                        setCursor(data.nextCursor);
                      }}
                      className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-gray-200"
                    >
                      Produits suivants
                    </button>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}