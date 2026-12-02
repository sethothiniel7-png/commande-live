'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase-client';
import { LiveShopMark, Initials } from '@/components/vendor/ui';
import { normalizePhone } from '@/components/vendor/orders';

type Vendor = { shop_name: string; slug: string };
type Profile =
  | { token: string; status: 'missing' }
  | { token: string; status: 'ready'; vendor: Vendor }
  | { token: string; status: 'error'; message: string };

function makeSlug(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
}

export default function AuthPage() {
  const router = useRouter();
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
            message: data.error || 'Impossible de charger ta boutique.',
          });
          return;
        }

        setProfile({ token, status: 'ready', vendor: data.vendor as Vendor });
      } catch {
        if (!controller.signal.aborted) {
          setProfile({
            token,
            status: 'error',
            message: 'Connexion au serveur impossible. Réessaie.',
          });
        }
      }
    }

    void loadProfile();
    return () => controller.abort();
  }, [token, revision]);

  // Boutique prete : direction l'accueil vendeuse.
  const ready = current?.status === 'ready';
  useEffect(() => {
    if (ready) router.replace('/dashboard');
  }, [ready, router]);

  function switchMode(next: 'signin' | 'signup') {
    setMode(next);
    setError('');
    setNotice('');
  }

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);

    try {
      if (mode === 'signup') {
        if (password.length < 8) {
          setError('Choisis un mot de passe de 8 caractères minimum.');
          return;
        }

        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(), password,
        });

        if (authError) {
          setError('Impossible de créer le compte. Vérifie tes informations.');
          return;
        }

        setPassword('');
        if (!data.session) {
          setNotice('Si ton inscription est acceptée, confirme ton e-mail si on te le demande, puis connecte-toi.');
          setMode('signin');
        }
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(), password,
        });

        if (authError) {
          setError('Connexion impossible. Vérifie tes identifiants et la confirmation de ton e-mail.');
          return;
        }
        setPassword('');
      }
    } catch {
      setError('Service indisponible. Réessaie.');
    } finally {
      setBusy(false);
    }
  }

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setError('');

    const phone = normalizePhone(whatsapp);
    if (!phone) {
      setError('Numéro WhatsApp non reconnu. Exemple : 07 12 34 56 78 ou +225…');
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
        setError(data.error || 'Impossible de créer ta boutique.');
        return;
      }

      setProfile(null);
      setRevision(value => value + 1);
    } catch {
      setError('Connexion au serveur impossible. Réessaie.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setError('');
    try {
      const { error: authError } = await supabase.auth.signOut();
      if (authError) setError('Déconnexion impossible. Réessaie.');
    } catch {
      setError('Déconnexion impossible. Réessaie.');
    }
  }

  const messages = (
    <>
      {error && <p role="alert" className="ls-alert">{error}</p>}
      {notice && <p role="status" className="rounded-[14px] bg-ls-blue-bg p-3 text-sm font-medium text-ls-blue">{notice}</p>}
    </>
  );

  // Etape 2 : la boutique (compte cree, profil vendeuse manquant).
  if (session && current?.status === 'missing') {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-bg">
        <header className="flex flex-col gap-3.5 px-5 pb-2 pt-5">
          <div className="flex items-center justify-between text-[13px] text-ls-muted">
            <span className="font-semibold">Étape 2 sur 2</span>
            <span>Presque fini</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5" aria-hidden="true">
            <span className="h-1.5 rounded-full bg-ls-coral" />
            <span className="h-1.5 rounded-full bg-ls-coral" />
          </div>
        </header>

        <form onSubmit={submitProfile} className="flex flex-1 flex-col">
          <main className="flex flex-1 flex-col gap-[18px] px-5 pb-5 pt-3">
            <div>
              <h1 className="font-display text-[26px] font-bold leading-tight">Présente ta boutique</h1>
              <p className="mt-1.5 text-sm text-ls-muted">C’est ce que tes clientes verront sur ton lien.</p>
            </div>

            <div className="ls-card flex items-center gap-3.5 rounded-[18px] p-3.5">
              <Initials name={shopName || '?'}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-ls-ink font-display text-xl font-bold text-white" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-lg font-bold">{shopName.trim() || 'Ta boutique'}</p>
                <p className="truncate text-[13px] text-ls-muted">/s/{slug || 'ta-boutique'}</p>
              </div>
            </div>

            {messages}

            <label className="block">
              <span className="ls-label">Nom de la boutique</span>
              <input className="ls-field" required minLength={2} maxLength={60} placeholder="Ex. Awa Boutique"
                value={shopName}
                onChange={event => {
                  setShopName(event.target.value);
                  if (!slugEdited) setSlug(makeSlug(event.target.value));
                }} />
            </label>

            <label className="block">
              <span className="ls-label">Adresse de ton lien</span>
              <input className="ls-field" required minLength={3} maxLength={40} value={slug}
                onChange={event => { setSlugEdited(true); setSlug(event.target.value.toLowerCase()); }} />
              <span className="ls-hint">3 à 40 caractères : lettres sans accent, chiffres et tirets.</span>
            </label>

            <label className="block">
              <span className="ls-label">Numéro WhatsApp</span>
              <input className="ls-field" type="tel" inputMode="tel" required autoComplete="tel" placeholder="07 12 34 56 78"
                value={whatsapp} onChange={event => setWhatsapp(event.target.value)} />
              <span className="ls-hint">Pour que tes clientes puissent t’écrire. Sa diffusion publique sera à ton choix.</span>
            </label>

            <label className="block">
              <span className="ls-label">Ville et quartier</span>
              <input className="ls-field" required minLength={2} maxLength={100} autoComplete="address-level2"
                placeholder="Ex. Cocody, Abidjan" value={city} onChange={event => setCity(event.target.value)} />
            </label>

            <div className="mt-1 flex flex-col items-center gap-1">
              <button type="button" className="min-h-11 text-sm font-semibold text-ls-muted underline"
                onClick={() => { setProfile(null); setRevision(value => value + 1); }}>
                Boutique déjà créée ? Recharger
              </button>
              <button type="button" onClick={() => void signOut()} className="min-h-11 text-sm font-semibold text-ls-muted underline">
                Se déconnecter
              </button>
            </div>
          </main>

          <footer className="sticky bottom-0 border-t border-ls-line bg-white px-5 pb-6 pt-3">
            <button type="submit" disabled={busy} className="ls-btn-coral w-full">
              {busy ? 'Création…' : <>Créer ma boutique <ArrowRight size={18} aria-hidden="true" /></>}
            </button>
          </footer>
        </form>
      </div>
    );
  }

  const signup = mode === 'signup';

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-ls-bg">
      <section className="flex flex-col gap-[22px] rounded-b-[32px] bg-ls-ink px-6 pb-8 pt-9 text-white">
        <Link href="/" aria-label="Retour à l’accueil" className="self-start"><LiveShopMark dark /></Link>
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight">
            {signup ? 'Ouvre ta boutique en 2 minutes.' : 'Content de te revoir.'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#CFC9D6]">
            {signup
              ? 'Crée ton compte, puis présente ta boutique. Gratuit pour commencer.'
              : 'Connecte-toi pour retrouver tes commandes et ton stock.'}
          </p>
        </div>
      </section>

      <main className="flex flex-1 flex-col gap-[18px] px-5 py-6">
        {!authReady ? (
          <p role="status" className="text-center text-sm text-ls-muted">Chargement…</p>
        ) : session ? (
          !current ? (
            <p role="status" className="text-center text-sm text-ls-muted">Chargement de ta boutique…</p>
          ) : current.status === 'error' ? (
            <>
              <p role="alert" className="ls-alert">{current.message}</p>
              <button type="button" className="ls-btn-dark"
                onClick={() => { setProfile(null); setRevision(value => value + 1); }}>
                Réessayer
              </button>
              <button type="button" onClick={() => void signOut()} className="min-h-11 text-sm font-semibold text-ls-muted underline">
                Se déconnecter
              </button>
            </>
          ) : (
            <p role="status" className="text-center text-sm text-ls-muted">Ouverture de ton espace…</p>
          )
        ) : (
          <>
            <div role="group" aria-label="Choix" className="flex gap-0.5 rounded-full bg-ls-chip p-1">
              {(['signin', 'signup'] as const).map((key) => {
                const on = mode === key;
                return (
                  <button key={key} type="button" aria-pressed={on} onClick={() => switchMode(key)}
                    className={`h-11 flex-1 rounded-full text-sm ${on
                      ? 'bg-white font-semibold text-ls-ink shadow-[0_1px_2px_rgba(23,20,28,0.12)]'
                      : 'font-medium text-ls-muted'}`}>
                    {key === 'signin' ? 'J’ai déjà un compte' : 'Je suis nouvelle'}
                  </button>
                );
              })}
            </div>

            {messages}

            <form onSubmit={submitAccount} className="flex flex-col gap-4">
              <label className="block">
                <span className="ls-label">Adresse e-mail</span>
                <input className="ls-field" type="email" autoComplete="email" required inputMode="email"
                  placeholder="awa@exemple.com" value={email} onChange={event => setEmail(event.target.value)} />
              </label>
              <label className="block">
                <span className="ls-label">Mot de passe</span>
                <input className="ls-field" type="password" required
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  value={password} onChange={event => setPassword(event.target.value)} />
                {signup && <span className="ls-hint">8 caractères minimum.</span>}
              </label>
              <button type="submit" disabled={busy} className="ls-btn-coral mt-1">
                {busy ? 'Patiente…' : <>{signup ? 'Créer mon compte' : 'Me connecter'} <ArrowRight size={18} aria-hidden="true" /></>}
              </button>
            </form>

            <div className="ls-card flex items-start gap-2.5 rounded-2xl px-3.5 py-3">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-ls-green" aria-hidden="true" />
              <span className="text-[13px] leading-relaxed text-ls-soft">
                Tes commandes et les numéros de tes clientes ne sont jamais affichés publiquement.
              </span>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
