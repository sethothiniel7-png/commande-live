'use client';

import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase-client';

export type Vendor = {
  id: string;
  shop_name: string;
  slug: string;
  whatsapp_e164: string;
  city: string;
  created_at: string;
  is_active: boolean;
};

type Profile =
  | { token: string; status: 'missing' }
  | { token: string; status: 'ready'; vendor: Vendor }
  | { token: string; status: 'error'; message: string };

export type VendorState =
  | { phase: 'loading' }
  | { phase: 'signed-out' }
  | { phase: 'missing'; token: string }
  | { phase: 'error'; message: string; retry: () => void }
  | { phase: 'ready'; token: string; vendor: Vendor };

// Session Supabase + fiche de la vendeuse (/api/vendor).
// Le jeton sert ensuite aux appels des routes app/api/.
export function useVendor(): VendorState {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [revision, setRevision] = useState(0);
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

  if (!authReady) return { phase: 'loading' };
  if (!session) return { phase: 'signed-out' };
  if (!current) return { phase: 'loading' };
  if (current.status === 'missing') return { phase: 'missing', token };
  if (current.status === 'error') {
    return {
      phase: 'error',
      message: current.message,
      retry: () => {
        setProfile(null);
        setRevision((value) => value + 1);
      },
    };
  }
  return { phase: 'ready', token, vendor: current.vendor };
}

// Jeton frais pour un appel ponctuel (il peut avoir ete renouvele).
export async function getFreshToken(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session?.access_token ?? null;
}
