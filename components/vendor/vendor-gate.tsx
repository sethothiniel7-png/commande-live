'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useVendor, type Vendor } from '@/components/vendor/use-vendor';
import { LiveShopMark } from '@/components/vendor/ui';

// Affiche les etats "chargement / non connectee / boutique a creer / erreur"
// et ne rend les enfants que lorsque la vendeuse et sa boutique sont pretes.
export default function VendorGate({
  children,
}: {
  children: (vendor: Vendor, token: string) => ReactNode;
}) {
  const state = useVendor();

  if (state.phase === 'ready') return <>{children(state.vendor, state.token)}</>;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-ls-bg px-6 text-center">
      <LiveShopMark />
      {state.phase === 'loading' && (
        <p role="status" className="text-sm text-ls-muted">Chargement…</p>
      )}
      {state.phase === 'signed-out' && (
        <>
          <p className="max-w-xs text-sm text-ls-soft">Connecte-toi pour retrouver tes commandes et ton stock.</p>
          <Link href="/auth" className="ls-btn-coral w-full max-w-xs">Se connecter</Link>
        </>
      )}
      {state.phase === 'missing' && (
        <>
          <p className="max-w-xs text-sm text-ls-soft">Ta boutique n’est pas encore créée.</p>
          <Link href="/auth" className="ls-btn-coral w-full max-w-xs">Créer ma boutique</Link>
        </>
      )}
      {state.phase === 'error' && (
        <>
          <p role="alert" className="max-w-xs text-sm text-ls-coral-dark">{state.message}</p>
          <button type="button" onClick={state.retry} className="ls-btn-dark w-full max-w-xs">Réessayer</button>
        </>
      )}
    </main>
  );
}
