/* eslint-disable @next/next/no-img-element */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { MapPin, Share2, X } from 'lucide-react';
import { formatFCFA } from '@/lib/format';
import { Initials } from '@/components/vendor/ui';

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

function ProductImage({ src, name, className }: { src: string; name: string; className: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className={`flex items-center justify-center bg-ls-chip p-4 text-center text-sm text-ls-muted ${className}`}>
        Photo momentanément indisponible
      </div>
    );
  }

  return (
    <img src={src} alt={`Photo de ${name}`} onError={() => setFailed(true)} className={`object-cover ${className}`} />
  );
}

function ProductSheet({ product, onClose }: { product: Product; onClose: () => void }) {
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, product.photos.length - 1);
  const image = product.photos[index];

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-end bg-[rgba(15,12,18,0.55)]">
      <button type="button" onClick={onClose} aria-label="Fermer" className="flex-1" />
      <section aria-label={`Détail : ${product.name}`}
        className="mx-auto flex max-h-[92vh] w-full max-w-md animate-ls-up flex-col overflow-y-auto rounded-t-[28px] bg-white">
        <div className="relative">
          <ProductImage key={image} src={image} name={product.name} className="h-[300px] w-full" />
          <button type="button" onClick={onClose} aria-label="Fermer"
            className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-ls-ink">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {product.photos.length > 1 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-5 pt-3">
            {product.photos.map((photo, photoIndex) => (
              <button key={photo} type="button" onClick={() => setSelected(photoIndex)}
                aria-label={`Voir la photo ${photoIndex + 1} de ${product.name}`} aria-pressed={photoIndex === index}
                className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 ${
                  photoIndex === index ? 'border-ls-ink' : 'border-transparent'}`}>
                <img src={photo} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-3.5 px-5 pb-6 pt-4">
          <div>
            <p className="text-xs font-bold tracking-[0.06em] text-ls-coral">CODE {product.code}</p>
            <h2 className="mt-1 break-words font-display text-[22px] font-bold">{product.name}</h2>
            <p className="mt-1 text-xl font-bold">{formatFCFA(product.priceFcfa)}</p>
            <p className="mt-1 text-[13px] text-ls-muted">
              {categoryLabels[product.category] ?? product.category}
              {product.condition ? ` · ${conditionLabels[product.condition] ?? product.condition}` : ''}
            </p>
          </div>
          {product.description && (
            <p className="whitespace-pre-line break-words text-sm leading-relaxed text-ls-soft">{product.description}</p>
          )}
          <p className="rounded-[14px] bg-ls-bg p-3.5 text-[13px] leading-relaxed text-ls-soft">
            Pour commander : donne le code <strong className="text-ls-ink">{product.code}</strong> pendant le live,
            ou écris à la vendeuse.
          </p>
        </div>
      </section>
    </div>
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
  const [category, setCategory] = useState('tout');
  const [openId, setOpenId] = useState<string | null>(null);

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

  const categories = data ? Array.from(new Set(data.products.map((product) => product.category))) : [];
  const shown = data?.products.filter((product) => category === 'tout' || product.category === category) ?? [];
  const opened = data?.products.find((product) => product.id === openId) ?? null;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-white">
      {loading ? (
        <p role="status" className="py-20 text-center text-sm text-ls-muted">Chargement de la boutique…</p>
      ) : error ? (
        <div className="m-5 rounded-[20px] border border-ls-line bg-ls-bg p-8 text-center">
          <h1 className="font-display text-xl font-bold">
            {error === 'not-found' ? 'Boutique introuvable' : 'Boutique temporairement indisponible'}
          </h1>
          <p className="mt-2 text-sm text-ls-muted">
            {error === 'not-found' ? 'Vérifie le lien que tu as reçu.' : 'Réessaie dans quelques instants.'}
          </p>
        </div>
      ) : data && (
        <>
          <section className="flex flex-col gap-3.5 bg-ls-bg px-5 pb-[18px] pt-6">
            <div className="flex items-center gap-3.5">
              <Initials name={data.shop.name}
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[20px] bg-ls-ink font-display text-[22px] font-bold text-white" />
              <div className="min-w-0 flex-1">
                <h1 className="break-words font-display text-2xl font-bold">{data.shop.name}</h1>
                <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ls-muted">
                  <MapPin size={14} aria-hidden="true" /> {data.shop.city}
                </p>
              </div>
              <button type="button" onClick={() => void shareShop()} aria-label="Partager la boutique" className="ls-icon-btn">
                <Share2 size={18} aria-hidden="true" />
              </button>
            </div>
            {notice && <p role="status" className="text-sm text-ls-green">{notice}</p>}
            {categories.length > 1 && (
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
                {['tout', ...categories].map((key) => {
                  const on = category === key;
                  return (
                    <button key={key} type="button" aria-pressed={on} onClick={() => setCategory(key)}
                      className={`h-[38px] shrink-0 rounded-full border px-4 text-sm font-semibold ${on
                        ? 'border-ls-ink bg-ls-ink text-white' : 'border-ls-field bg-white text-ls-ink'}`}>
                      {key === 'tout' ? 'Tout' : (categoryLabels[key] ?? key)}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="flex-1 px-5 pb-7 pt-4">
            {shown.length === 0 ? (
              <p className="rounded-[18px] border border-dashed border-[#D8D1DC] p-8 text-center text-sm text-ls-muted">
                {cursor || data.nextCursor
                  ? 'Aucun produit affichable sur cette page.'
                  : 'Aucun produit publié pour le moment.'}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3.5">
                {shown.map((product) => (
                  <button key={product.id} type="button" onClick={() => setOpenId(product.id)} className="text-left">
                    <ProductImage src={product.photos[0]} name={product.name} className="aspect-[4/5] w-full rounded-[18px]" />
                    <span className="mt-2 block truncate text-sm font-semibold">{product.name}</span>
                    <span className="mt-0.5 block text-[15px] font-bold">{formatFCFA(product.priceFcfa)}</span>
                    <span className="block text-xs text-ls-muted">Code {product.code}</span>
                  </button>
                ))}
              </div>
            )}

            {(history.length > 0 || data.nextCursor) && (
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                {history.length > 0 && (
                  <button type="button" className="ls-btn-outline"
                    onClick={() => {
                      setLoading(true);
                      setCursor(history[history.length - 1]);
                      setHistory(history.slice(0, -1));
                    }}>
                    Page précédente
                  </button>
                )}
                {data.nextCursor && (
                  <button type="button" className="ls-btn-dark h-12 text-[15px]"
                    onClick={() => {
                      setLoading(true);
                      setHistory([...history, cursor]);
                      setCursor(data.nextCursor);
                    }}>
                    Produits suivants
                  </button>
                )}
              </div>
            )}

            <p className="mt-6 text-center text-xs text-ls-muted">Boutique propulsée par LiveShop</p>
          </section>

          {opened && <ProductSheet key={opened.id} product={opened} onClose={() => setOpenId(null)} />}
        </>
      )}
    </div>
  );
}
