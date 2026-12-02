'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { MapPin, Search } from 'lucide-react';
import ClientNav from '@/components/client/client-nav';
import { Initials } from '@/components/vendor/ui';
import { tintFor } from '@/components/vendor/orders';

type Shop = { name: string; slug: string; city: string; live: boolean; productCount: number };
type Tab = 'all' | 'live' | 'followed';

// Boutiques suivies : gardees seulement sur ce telephone (aucun compte).
const storageKey = 'liveshop.suivies';

function readFollowed(): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function writeFollowed(slugs: string[]) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(slugs));
  } catch {
    // Stockage indisponible (navigation privee) : sans gravite.
  }
}

export default function DiscoverPage() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [followed, setFollowed] = useState<string[]>([]);

  // Aucun setState avant le premier await : lancee par un effet.
  const fetchShops = useCallback(async () => {
    try {
      const response = await fetch('/api/shops', { cache: 'no-store' });
      const result = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(result?.data)) throw new Error('Liste indisponible.');
      setShops(result.data as Shop[]);
      setFollowed(readFollowed());
      setError('');
    } catch {
      setError('Impossible de charger les boutiques. Réessaie dans un instant.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Faux positif : fetchShops ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchShops();
  }, [fetchShops]);

  function toggleFollow(slug: string) {
    const next = followed.includes(slug) ? followed.filter((item) => item !== slug) : [...followed, slug];
    setFollowed(next);
    writeFollowed(next);
  }

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    return shops.filter((shop) => {
      if (query && !`${shop.name} ${shop.city}`.toLowerCase().includes(query)) return false;
      if (tab === 'live') return shop.live;
      if (tab === 'followed') return followed.includes(shop.slug);
      return true;
    });
  }, [shops, search, tab, followed]);

  const tabs: Array<[Tab, string]> = [['all', 'Toutes'], ['live', 'En live'], ['followed', 'Suivies']];

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-bg">
      <header className="flex flex-col gap-3.5 px-5 pb-3 pt-5">
        <div>
          <h1 className="font-display text-[26px] font-bold">Découvrir</h1>
          <p className="mt-0.5 text-sm text-ls-muted">Les boutiques qui vendent en live</p>
        </div>
        <label className="flex h-12 items-center gap-2.5 rounded-[14px] border border-ls-field bg-white px-3.5">
          <Search size={18} className="text-ls-muted" aria-hidden="true" />
          <span className="sr-only">Chercher une boutique</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Boutique, quartier…"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#8A8492]" />
        </label>
        <div role="group" aria-label="Filtrer" className="flex gap-0.5 rounded-full bg-ls-chip p-1">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
              className={`h-10 flex-1 rounded-full text-[13px] ${tab === key
                ? 'bg-white font-semibold text-ls-ink shadow-[0_1px_2px_rgba(23,20,28,0.12)]' : 'font-medium text-ls-muted'}`}>
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-2.5 px-5 pb-6 pt-1">
        {error && <p role="alert" className="ls-alert">{error}</p>}
        {loading ? (
          <p role="status" className="py-10 text-center text-sm text-ls-muted">Chargement…</p>
        ) : shown.length === 0 ? (
          <div className="flex flex-col gap-1.5 rounded-[18px] border border-dashed border-[#D8D1DC] p-7 text-center">
            <span className="font-semibold">
              {tab === 'followed' ? 'Tu ne suis aucune boutique' : tab === 'live' ? 'Aucune boutique en live' : 'Aucune boutique trouvée'}
            </span>
            <span className="text-[13px] leading-relaxed text-ls-muted">
              {tab === 'followed' ? 'Touche « Suivre » pour la retrouver ici, sur ce téléphone.'
                : tab === 'live' ? 'Reviens pendant un live, ou regarde toutes les boutiques.'
                : 'Essaie un autre mot ou un autre quartier.'}
            </span>
          </div>
        ) : (
          shown.map((shop) => {
            const isFollowed = followed.includes(shop.slug);
            return (
              <article key={shop.slug}
                className={`flex flex-col gap-3 rounded-[20px] p-3.5 ${shop.live ? 'bg-ls-ink text-white' : 'ls-card'}`}>
                <div className="flex items-center gap-3">
                  <Initials name={shop.name} style={{ background: tintFor(shop.slug) }}
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-base font-bold text-ls-ink" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-[17px] font-bold">{shop.name}</p>
                    <p className={`flex items-center gap-1 text-[13px] ${shop.live ? 'text-[#CFC9D6]' : 'text-ls-muted'}`}>
                      <MapPin size={13} aria-hidden="true" /> {shop.city} · {shop.productCount} article{shop.productCount > 1 ? 's' : ''}
                    </p>
                  </div>
                  {shop.live && (
                    <span className="flex items-center gap-1.5 rounded-full bg-ls-coral px-2.5 py-1 text-xs font-bold">
                      <span className="h-1.5 w-1.5 animate-ls-pulse rounded-full bg-white" aria-hidden="true" /> LIVE
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Link href={`/s/${shop.slug}`}
                    className={`flex h-11 items-center justify-center rounded-xl text-sm font-bold ${shop.live ? 'bg-white text-ls-ink' : 'bg-ls-ink text-white'}`}>
                    Voir les articles
                  </Link>
                  <button type="button" aria-pressed={isFollowed} onClick={() => toggleFollow(shop.slug)}
                    className={`h-11 rounded-xl text-sm font-bold ${isFollowed
                      ? 'border border-[#CDE8D9] bg-ls-green-bg text-ls-green-fg'
                      : shop.live ? 'bg-ls-night text-white' : 'border border-ls-field bg-white text-ls-ink'}`}>
                    {isFollowed ? 'Suivie' : 'Suivre'}
                  </button>
                </div>
              </article>
            );
          })
        )}
        <p className="pt-2 text-center text-xs text-ls-muted">Les boutiques suivies sont gardées sur ce téléphone.</p>
      </main>

      <ClientNav active="decouvrir" />
    </div>
  );
}
