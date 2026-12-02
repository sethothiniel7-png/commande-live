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
      <label className="block text-[13px] font-semibold text-ls-ink">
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
          className="ls-field mt-1 h-12 text-base disabled:opacity-50"
        />
      </label>

      {error && <p role="alert" className="text-xs font-medium text-ls-coral-dark">{error}</p>}

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={saving || needsRefresh}
          className="h-11 rounded-xl bg-ls-ink px-3.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saving ? 'Enregistrement…' : 'Mettre à jour le stock'}
        </button>

        {needsRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-11 text-sm font-semibold text-ls-coral underline"
          >
            Actualiser la liste
          </button>
        )}
      </div>
    </form>
  );
}