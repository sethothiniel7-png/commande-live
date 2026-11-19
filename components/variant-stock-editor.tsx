'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase-client';

type UpdatedStock = {
  stock: number;
  stockVersion: number;
};

export default function VariantStockEditor({
  productId,
  variantId,
  stock,
  version,
  onUpdated,
  onRefresh,
}: {
  productId: string;
  variantId: string;
  stock: number;
  version: number;
  onUpdated: (updated: UpdatedStock) => void;
  onRefresh: () => void;
}) {
  const [value, setValue] = useState(String(stock));
  const [saving, setSaving] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [error, setError] = useState('');

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || needsRefresh) return;

    const quantity = Number(value);
    if (
      value.trim() === '' ||
      !Number.isInteger(quantity) ||
      quantity < 0 ||
      quantity > 2147483647
    ) {
      setError('Renseigne un stock entier valide.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const { data: session, error: sessionError } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (sessionError || !token) throw new Error('Reconnecte-toi avant de continuer.');

      const response = await fetch(
        `/api/products/${encodeURIComponent(productId)}/variants`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            variantId,
            expectedVersion: version,
            stock: quantity,
          }),
        },
      );

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        setNeedsRefresh(true);
        setError(result?.error?.message || 'Modification impossible. Actualise la liste.');
        return;
      }

      const updated = result?.data;
      if (
        updated?.id !== variantId ||
        !Number.isInteger(updated?.stock) ||
        !Number.isInteger(updated?.stockVersion)
      ) {
        setNeedsRefresh(true);
        setError('Résultat incertain. Actualise la liste avant de réessayer.');
        return;
      }

      onUpdated({ stock: updated.stock, stockVersion: updated.stockVersion });
    } catch {
      setNeedsRefresh(true);
      setError('Connexion interrompue ou session expirée. Actualise la liste avant de réessayer.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-3 space-y-2">
      <label className="block text-xs text-gray-300">
        Nouveau stock
        <input
          type="number"
          inputMode="numeric"
          required
          min={0}
          max={2147483647}
          step={1}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={saving || needsRefresh}
          className="mt-1 w-full rounded-lg border border-white/15 bg-[#101119] px-3 py-2 text-sm text-white outline-none focus:border-rose-400 disabled:opacity-50"
        />
      </label>

      {error && <p role="alert" className="text-xs text-rose-200">{error}</p>}

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={saving || needsRefresh}
          className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-50"
        >
          {saving ? 'Enregistrement…' : 'Mettre à jour le stock'}
        </button>

        {needsRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="text-xs text-rose-300 underline"
          >
            Actualiser la liste
          </button>
        )}
      </div>
    </form>
  );
}