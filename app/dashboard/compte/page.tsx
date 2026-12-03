'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, LogOut, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase-client';
import VendorGate from '@/components/vendor/vendor-gate';
import { getFreshToken, type Vendor } from '@/components/vendor/use-vendor';
import { BackHeader, Initials, Screen } from '@/components/vendor/ui';
import { displayPhone, normalizePhone } from '@/components/vendor/orders';

type Courier = { id: string; name: string; phone_e164: string };

export default function AccountPage() {
  return (
    <VendorGate>
      {(vendor, token) => <Account vendor={vendor} token={token} />}
    </VendorGate>
  );
}

function Account({ vendor, token }: { vendor: Vendor; token: string }) {
  const router = useRouter();
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Aucun setState avant le premier await : lancee par un effet.
  const fetchCouriers = useCallback(async () => {
    try {
      const response = await fetch('/api/couriers', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const result = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(result?.data)) throw new Error(result?.error?.message || 'Impossible de charger les livreurs.');
      setCouriers(result.data as Courier[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les livreurs.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // Faux positif : fetchCouriers ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchCouriers();
  }, [fetchCouriers]);

  async function addCourier(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const normalized = normalizePhone(phone);
    if (name.trim().length < 2 || !normalized) {
      setError('Saisis le nom et un numéro valide (ex. 05 01 02 03 04).');
      return;
    }
    setSaving(true);
    try {
      const fresh = await getFreshToken();
      if (!fresh) throw new Error('Reconnecte-toi avant de continuer.');
      const response = await fetch('/api/couriers', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fresh}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone: normalized }),
      });
      const result = await response.json().catch(() => null);
      if (response.status !== 201) throw new Error(result?.error?.message || 'Enregistrement impossible.');
      setName('');
      setPhone('');
      setNotice('Livreur ajouté.');
    } catch (err) {
      setError(`${err instanceof Error ? err.message : 'Enregistrement impossible.'} Vérifie la liste avant de réessayer.`);
    } finally {
      setSaving(false);
      setLoading(true);
      await fetchCouriers();
    }
  }

  async function signOut() {
    setError('');
    try {
      const { error: authError } = await supabase.auth.signOut();
      if (authError) {
        setError('Déconnexion impossible. Réessaie.');
        return;
      }
      router.replace('/auth');
    } catch {
      setError('Déconnexion impossible. Réessaie.');
    }
  }

  const section = 'text-[13px] font-bold uppercase tracking-[0.06em] text-ls-muted';

  return (
    <Screen>
      <BackHeader href="/dashboard" label="Retour à l’accueil" title="Mon compte" />
      <main className="flex flex-1 flex-col gap-[18px] px-5 pb-8 pt-1">
        {notice && <p role="status" className="ls-success">{notice}</p>}
        {error && <p role="alert" className="ls-alert">{error}</p>}

        <section className="flex items-center gap-3.5 rounded-[22px] bg-ls-ink p-4 text-white">
          <Initials name={vendor.shop_name}
            className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[20px] bg-white font-display text-[22px] font-bold text-ls-ink" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-xl font-bold">{vendor.shop_name}</p>
            <p className="truncate text-[13px] text-[#CFC9D6]">{displayPhone(vendor.whatsapp_e164)} · {vendor.city}</p>
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className={section}>Paiement des clientes</h2>
          <div className="ls-card flex flex-col gap-2 rounded-[18px] p-4">
            <p className="flex items-center gap-2 text-[15px] font-semibold"><Wallet size={18} aria-hidden="true" /> Confirmation par toi</p>
            <p className="text-[13px] leading-relaxed text-ls-soft">
              Les clientes paient directement sur ton Wave ou ton Orange Money. LiveShop ne touche jamais l’argent.
              Après avoir vérifié dans ton application, tu confirmes le paiement dans la commande.
            </p>
            <p className="rounded-xl bg-ls-chip px-3 py-2 text-xs font-semibold text-ls-soft">
              Paiement Wave automatique : bientôt (en attente de l’accès Wave Business).
            </p>
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className={section}>Ma boutique</h2>
          <div className="ls-card overflow-hidden rounded-[18px]">
            <Link href={`/s/${vendor.slug}`} className="flex min-h-14 items-center gap-3 border-b border-[#F1EDE8] px-3.5 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">Lien de la boutique</span>
                <span className="block truncate text-[13px] text-ls-muted">/s/{vendor.slug}</span>
              </span>
              <ChevronRight size={18} className="text-ls-muted" aria-hidden="true" />
            </Link>
            <Link href="/dashboard/produits" className="flex min-h-14 items-center gap-3 px-3.5 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">Catalogue</span>
                <span className="block text-[13px] text-ls-muted">Produits, codes, photos et stock</span>
              </span>
              <ChevronRight size={18} className="text-ls-muted" aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className={section}>Mes livreurs</h2>
          <div className="ls-card flex flex-col gap-3 rounded-[18px] p-3.5">
            {loading ? (
              <p role="status" className="text-sm text-ls-muted">Chargement…</p>
            ) : couriers.length === 0 ? (
              <p className="text-sm text-ls-muted">Aucun livreur. Ajoute celui avec qui tu travailles.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-[#F1EDE8]">
                {couriers.map((courier) => (
                  <li key={courier.id} className="flex items-center justify-between py-2.5 text-[15px]">
                    <span className="font-semibold">{courier.name}</span>
                    <a href={`tel:${courier.phone_e164}`} className="text-[13px] font-semibold text-ls-blue underline">
                      {displayPhone(courier.phone_e164)}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={addCourier} className="flex flex-col gap-2 border-t border-[#F1EDE8] pt-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="ls-label">Nom</span>
                  <input className="ls-field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Koffi" />
                </label>
                <label className="block">
                  <span className="ls-label">Téléphone</span>
                  <input className="ls-field" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05 01 02 03 04" />
                </label>
              </div>
              <button type="submit" disabled={saving} className="ls-btn-outline">{saving ? 'Enregistrement…' : 'Ajouter ce livreur'}</button>
            </form>
          </div>
        </section>

        <button type="button" onClick={() => void signOut()}
          className="ls-btn h-[52px] border border-[#F2B8C4] bg-ls-coral-soft text-[15px] text-ls-coral-dark">
          <LogOut size={18} aria-hidden="true" /> Se déconnecter
        </button>
      </main>
    </Screen>
  );
}
