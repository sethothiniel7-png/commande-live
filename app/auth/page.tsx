'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase-client';

type Vendor = { shop_name: string; slug: string };
type Profile =
  | { token: string; status: 'missing' }
  | { token: string; status: 'ready'; vendor: Vendor }
  | { token: string; status: 'error'; message: string };

function makeSlug(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
}

export default function AuthPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [revision, setRevision] = useState(0);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [whatsapp, setWhatsapp] = useState('');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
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

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);

    try {
      if (mode === 'signup') {
        if (password.length < 8) {
          setError('Choisissez un mot de passe de 8 caractères minimum.');
          return;
        }

        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(), password,
        });

        if (authError) {
          setError('Impossible de créer le compte. Vérifiez vos informations.');
          return;
        }

        setPassword('');
        if (!data.session) {
          setNotice('Si votre inscription est acceptée, confirmez votre e-mail si demandé, puis connectez-vous.');
          setMode('signin');
        }
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(), password,
        });

        if (authError) {
          setError('Connexion impossible. Vérifiez vos identifiants et la confirmation de votre e-mail.');
          return;
        }
        setPassword('');
      }
    } catch {
      setError('Service indisponible. Réessayez.');
    } finally {
      setBusy(false);
    }
  }

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setError('');

    const phone = whatsapp.replace(/[\s()-]/g, '');
    if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) {
      setError('Saisissez le numéro avec son indicatif, par exemple +225.');
      return;
    }

    setBusy(true);
    try {
      const response = await fetch('/api/vendor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ shopName, slug, whatsapp: phone, city }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Impossible de créer votre boutique.');
        return;
      }

      setProfile(null);
      setRevision(value => value + 1);
    } catch {
      setError('Connexion au serveur impossible. Réessayez.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setError('');
    try {
      const { error: authError } = await supabase.auth.signOut();
      if (authError) setError('Déconnexion impossible. Réessayez.');
    } catch {
      setError('Déconnexion impossible. Réessayez.');
    }
  }

  const input = 'w-full rounded-xl border border-white/15 bg-[#0f1015] px-4 py-3 text-white';
  const button = 'w-full rounded-xl bg-rose-500 px-4 py-3 font-semibold text-white disabled:opacity-50';
  const label = 'mb-1.5 block text-sm text-gray-300';

  return (
    <main className="min-h-screen bg-[#0a0b10] px-4 py-10 text-white">
      <div className="mx-auto w-full max-w-md">
        <Link href="/" className="text-sm text-gray-400">← Retour à l’accueil</Link>
        <div className="mt-8 rounded-3xl border border-white/10 bg-[#12131c] p-6 sm:p-8">
          <p className="text-sm font-semibold text-rose-400">LiveShop</p>
          <h1 className="mt-2 text-2xl font-bold">Espace vendeuse</h1>
          <p className="mt-2 text-sm text-gray-400">Votre compte et votre boutique.</p>

          {error && <p role="alert" className="mt-5 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
          {notice && <p role="status" className="mt-5 rounded-xl bg-sky-500/10 p-3 text-sm text-sky-200">{notice}</p>}

          {!authReady ? (
            <p className="mt-6 text-sm text-gray-400">Chargement...</p>
          ) : !session ? (
            <>
              <div className="mt-6 flex gap-2">
                <button type="button" onClick={() => { setMode('signin'); setError(''); setNotice(''); }}
                  className={`flex-1 rounded-xl py-2 text-sm ${mode === 'signin' ? 'bg-white/10' : 'text-gray-400'}`}>
                  Connexion
                </button>
                <button type="button" onClick={() => { setMode('signup'); setError(''); setNotice(''); }}
                  className={`flex-1 rounded-xl py-2 text-sm ${mode === 'signup' ? 'bg-white/10' : 'text-gray-400'}`}>
                  Inscription
                </button>
              </div>

              <form onSubmit={submitAccount} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="email" className={label}>Adresse e-mail</label>
                  <input id="email" type="email" autoComplete="email" required
                    value={email} onChange={event => setEmail(event.target.value)} className={input} />
                </div>
                <div>
                  <label htmlFor="password" className={label}>Mot de passe</label>
                  <input id="password" type="password" required
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password} onChange={event => setPassword(event.target.value)} className={input} />
                </div>
                {mode === 'signup' && (
                  <p className="text-xs text-gray-400">
                    8 caractères minimum. Vous renseignerez votre boutique après la connexion.
                  </p>
                )}
                <button type="submit" disabled={busy} className={button}>
                  {busy ? 'Veuillez patienter...' : mode === 'signup' ? 'Créer mon compte' : 'Se connecter'}
                </button>
              </form>
            </>
          ) : !current ? (
            <p className="mt-6 text-sm text-gray-400">Chargement de votre boutique...</p>
          ) : current.status === 'error' ? (
            <div className="mt-6 space-y-4">
              <p role="alert" className="text-sm text-rose-200">{current.message}</p>
              <button type="button" className={button}
                onClick={() => { setProfile(null); setRevision(value => value + 1); }}>
                Réessayer
              </button>
              <button type="button" onClick={signOut} className="w-full text-sm text-gray-400">Se déconnecter</button>
            </div>
          ) : current.status === 'missing' ? (
            <form onSubmit={submitProfile} className="mt-6 space-y-4">
              <p className="text-sm text-gray-300">Complétez votre boutique pour terminer votre inscription.</p>
              <div>
                <label htmlFor="shop" className={label}>Nom de la boutique</label>
                <input id="shop" required minLength={2} maxLength={60} value={shopName}
                  onChange={event => {
                    setShopName(event.target.value);
                    if (!slugEdited) setSlug(makeSlug(event.target.value));
                  }} className={input} />
              </div>
              <div>
                <label htmlFor="slug" className={label}>Identifiant du lien boutique</label>
                <input id="slug" required minLength={3} maxLength={40} value={slug}
                  onChange={event => { setSlugEdited(true); setSlug(event.target.value.toLowerCase()); }}
                  className={input} />
                <p className="mt-1 text-xs text-gray-400">3 à 40 caractères : lettres sans accent, chiffres et tirets.</p>
              </div>
              <div>
                <label htmlFor="whatsapp" className={label}>Numéro WhatsApp</label>
                <input id="whatsapp" type="tel" required autoComplete="tel" placeholder="+225..."
                  value={whatsapp} onChange={event => setWhatsapp(event.target.value)} className={input} />
                <p className="mt-1 text-xs text-gray-400">Avec indicatif international. Sa diffusion publique sera à votre choix.</p>
              </div>
              <div>
                <label htmlFor="city" className={label}>Ville</label>
                <input id="city" required minLength={2} maxLength={100} autoComplete="address-level2"
                  value={city} onChange={event => setCity(event.target.value)} className={input} />
              </div>
              <button type="submit" disabled={busy} className={button}>
                {busy ? 'Création...' : 'Créer ma boutique'}
              </button>
              <button type="button" className="w-full text-sm text-gray-400"
                onClick={() => { setProfile(null); setRevision(value => value + 1); }}>
                Boutique déjà créée ? Recharger
              </button>
              <button type="button" onClick={signOut} className="w-full text-sm text-gray-400">Se déconnecter</button>
            </form>
          ) : (
            <div className="mt-6 space-y-4">
              <p className="font-semibold text-emerald-300">Boutique créée : {current.vendor.shop_name}</p>
              <p className="text-sm text-gray-300">
                Adresse prévue : <span className="font-mono">/s/{current.vendor.slug}</span>
              </p>
              <p className="text-sm text-gray-400">
                La boutique publique est encore en cours de raccordement : ne partagez pas encore ce lien.
              </p>
              <Link href="/dashboard" className="block w-full rounded-xl bg-rose-500 px-4 py-3 text-center font-semibold text-white">
                Accéder à mon tableau de bord
              </Link>
              <button type="button" onClick={signOut}
                className="w-full rounded-xl border border-white/15 py-3 text-sm">
                Se déconnecter
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}