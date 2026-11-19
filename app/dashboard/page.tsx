'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase-client';

type Vendor = {
  shop_name: string;
  slug: string;
  city: string;
  is_active: boolean;
};

type Profile =
  | { token: string; status: 'missing' }
  | { token: string; status: 'ready'; vendor: Vendor }
  | { token: string; status: 'error'; message: string };

export default function DashboardPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [revision, setRevision] = useState(0);
  const [signOutError, setSignOutError] = useState('');
  const token = session?.access_token ?? '';
  const current = profile?.token === token ? profile : null;

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        setAuthReady(true);
      },
    );
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    async function loadProfile() {
      try {
        const response = await fetch('/api/vendor', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (response.status === 404) {
          setProfile({ token, status: 'missing' });
          return;
        }

        const data = await response.json();
        if (controller.signal.aborted) return;

        if (!response.ok) {
          setProfile({
            token,
            status: 'error',
            message: data.error || 'Impossible de charger votre boutique.',
          });
          return;
        }

        setProfile({ token, status: 'ready', vendor: data.vendor as Vendor });
      } catch {
        if (!controller.signal.aborted) {
          setProfile({
            token,
            status: 'error',
            message: 'Connexion au serveur impossible. Réessayez.',
          });
        }
      }
    }

    void loadProfile();
    return () => controller.abort();
  }, [token, revision]);

  async function signOut() {
    setSignOutError('');
    try {
      const { error } = await supabase.auth.signOut();
      if (error) setSignOutError('Déconnexion impossible. Réessayez.');
    } catch {
      setSignOutError('Déconnexion impossible. Réessayez.');
    }
  }

  return (
    <main className="min-h-screen bg-[#0a0b10] px-4 py-8 text-white sm:px-6">
      <div className="mx-auto max-w-4xl">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 pb-5">
          <Link href="/" className="text-lg font-bold text-rose-400">LiveShop</Link>
          {session && (
            <button type="button" onClick={signOut} className="text-sm text-gray-400 hover:text-white">
              Se déconnecter
            </button>
          )}
        </header>

        {signOutError && (
          <p role="alert" className="mt-4 text-sm text-rose-300">{signOutError}</p>
        )}

        {!authReady ? (
          <p className="mt-10 text-gray-400">Chargement...</p>
        ) : !session ? (
          <section className="mt-10 rounded-3xl border border-white/10 bg-[#12131c] p-6">
            <h1 className="text-xl font-bold">Espace vendeuse</h1>
            <p className="mt-2 text-sm text-gray-400">Connectez-vous pour accéder à votre boutique.</p>
            <Link href="/auth" className="mt-5 inline-block rounded-xl bg-rose-500 px-5 py-3 text-sm font-semibold">
              Se connecter
            </Link>
          </section>
        ) : !current ? (
          <p className="mt-10 text-gray-400">Chargement de votre boutique...</p>
        ) : current.status === 'error' ? (
          <section className="mt-10 rounded-3xl border border-white/10 bg-[#12131c] p-6">
            <p role="alert" className="text-sm text-rose-300">{current.message}</p>
            <button
              type="button"
              onClick={() => { setProfile(null); setRevision(value => value + 1); }}
              className="mt-4 rounded-xl bg-rose-500 px-5 py-3 text-sm font-semibold"
            >
              Réessayer
            </button>
          </section>
        ) : current.status === 'missing' ? (
          <section className="mt-10 rounded-3xl border border-white/10 bg-[#12131c] p-6">
            <h1 className="text-xl font-bold">Votre boutique vous attend</h1>
            <p className="mt-2 text-sm text-gray-400">Complétez votre profil pour commencer.</p>
            <Link href="/auth" className="mt-5 inline-block rounded-xl bg-rose-500 px-5 py-3 text-sm font-semibold">
              Créer ma boutique
            </Link>
          </section>
        ) : (
          <>
            <section className="mt-10">
              <p className="text-sm font-medium text-rose-400">Espace vendeuse</p>
              <h1 className="mt-2 text-3xl font-bold">
                Bonjour, {current.vendor.shop_name}
              </h1>
              <p className="mt-2 text-sm text-gray-400">{current.vendor.city}</p>
              {!current.vendor.is_active && (
                <p className="mt-4 text-sm text-amber-300">Cette boutique est actuellement inactive.</p>
              )}
            </section>

            <section className="mt-8 rounded-3xl border border-white/10 bg-[#12131c] p-6">
              <h2 className="text-lg font-semibold">Votre boutique</h2>
              <p className="mt-2 text-sm text-gray-400">
                Identifiant réservé : <span className="font-mono text-white">{current.vendor.slug}</span>
              </p>
              <p className="mt-3 text-sm text-gray-400">
                La page publique est encore en cours de raccordement. Ne partagez pas encore son lien.
              </p>
            </section>

            <section className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#12131c] p-5">
                <h2 className="font-semibold">Produits</h2>
                <p className="mt-2 text-sm text-gray-400">Gestion en cours de raccordement.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#12131c] p-5">
                <h2 className="font-semibold">Commandes</h2>
                <p className="mt-2 text-sm text-gray-400">Suivi en cours de raccordement.</p>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}