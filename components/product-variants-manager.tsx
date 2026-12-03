'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase-client';
import VariantStockEditor from '@/components/variant-stock-editor';

type Variant = {
  id: string;
  option_values: Record<string, unknown>;
  stock: number;
  stock_version: number;
};

type Option = {
  name: string;
  value: string;
};

async function getToken() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error('Reconnecte-toi pour gérer les variantes.');
  }
  return data.session.access_token;
}

function describeOptions(values: Record<string, unknown>) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return 'Options indisponibles';
  }

  return Object.entries(values)
    .map(([name, value]) => {
      const text = typeof value === 'string' ? value : JSON.stringify(value);
      return `${name} : ${text ?? 'valeur indisponible'}`;
    })
    .join(' · ');
}

export default function ProductVariantsManager({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [options, setOptions] = useState<Option[]>([{ name: '', value: '' }]);
  const [stock, setStock] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshGeneration, setRefreshGeneration] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const endpoint = `/api/products/${encodeURIComponent(productId)}/variants`;

  // Aucun setState avant le premier await : lancee par un effet a l'ouverture.
  const fetchVariants = useCallback(async (after: string | null, append: boolean) => {
    try {
      const token = await getToken();
      const url = after ? `${endpoint}?after=${encodeURIComponent(after)}` : endpoint;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(result?.data)) {
        throw new Error(result?.error?.message || 'Lecture des variantes impossible.');
      }

      const page = result.data as Variant[];
      setVariants((current) => append ? [...current, ...page] : page);
      setNextCursor(typeof result.nextCursor === 'string' ? result.nextCursor : null);
      if (!append) setRefreshGeneration((current) => current + 1);
      setLoaded(true);
    } catch (err) {
      if (!append) setLoaded(false);
      setError(err instanceof Error ? err.message : 'Lecture impossible.');
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  // Chargement demande par une action (boutons, apres enregistrement).
  async function loadVariants(after: string | null, append: boolean) {
    setLoading(true);
    await fetchVariants(after, append);
  }

  useEffect(() => {
    // Faux positif : fetchVariants ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) void fetchVariants(null, false);
  }, [open, fetchVariants]);

  function updateOption(index: number, field: keyof Option, value: string) {
    setOptions((current) =>
      current.map((option, position) =>
        position === index ? { ...option, [field]: value } : option,
      ),
    );
  }

  async function saveVariant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading || !loaded) return;

    setError('');
    setNotice('');

    const quantity = Number(stock);
    if (
      stock.trim() === '' ||
      !Number.isInteger(quantity) ||
      quantity < 0 ||
      quantity > 2147483647
    ) {
      setError('Renseigne un stock entier valide.');
      return;
    }

    setSaving(true);

    try {
      const token = await getToken();
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ options, stock: quantity }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error?.message || 'Enregistrement impossible.');
      }

      setOptions([{ name: '', value: '' }]);
      setStock('');
      setNotice('Variante enregistrée. Parcours la liste si elle n’apparaît pas dans la première page.');
      await loadVariants(null, false);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Enregistrement impossible.';
      setError(`${message} Vérifie la liste avant de réessayer.`);
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    'ls-field mt-1 h-12 text-base';

  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={saving}
        onClick={() => {
          setError('');
          setNotice('');
          if (!open) setLoading(true);
          setOpen(!open);
        }}
        className="ls-btn-outline w-full"
      >
        {open ? 'Fermer les tailles et modèles' : 'Tailles et modèles (stock)'}
      </button>

      {open && (
        <div className="mt-3 space-y-4">
          <p className="text-xs leading-5 text-ls-muted">
            Chaque combinaison a son propre stock et utilise le prix du produit.
            Les noms et valeurs sont enregistrés en minuscules.
          </p>

          <p className="rounded-[14px] bg-ls-orange-bg p-3 text-xs leading-5 text-ls-orange-fg">
            Le stock peut être modifié. La suppression et la modification des options ne sont pas encore disponibles.
            Vérifie les informations avant d’enregistrer une variante.
          </p>

          {error && (
            <p role="alert" className="ls-alert">
              {error}
            </p>
          )}

          {notice && (
            <p role="status" className="ls-success">
              {notice}
            </p>
          )}

          {loading && <p className="text-xs text-ls-muted">Chargement…</p>}

          {loaded && variants.length === 0 && !loading && (
            <p className="text-sm text-ls-muted">Aucune variante enregistrée.</p>
          )}

          {loaded && variants.length > 0 && (
            <ul className="space-y-2">
              {variants.map((variant) => (
                <li key={variant.id} className="rounded-[14px] bg-ls-bg p-3 text-sm">
                  <p className="break-words font-semibold text-ls-ink">
                    {describeOptions(variant.option_values)}
                  </p>
                  <p className="mt-1 text-xs text-ls-muted">Stock : {variant.stock}</p>
                  <VariantStockEditor
                    key={`${variant.stock_version}:${refreshGeneration}`}
                    productId={productId}
                    variantId={variant.id}
                    stock={variant.stock}
                    version={variant.stock_version}
                    onUpdated={(updated) => {
                      setVariants((current) => current.map((item) =>
                        item.id === variant.id
                          ? { ...item, stock: updated.stock, stock_version: updated.stockVersion }
                          : item,
                      ));
                      setNotice('Stock mis à jour.');
                    }}
                    onRefresh={() => {
                      setError('');
                      void loadVariants(null, false);
                    }}
                  />
                </li>
              ))}
            </ul>
          )}

          {loaded && nextCursor && (
            <button
              type="button"
              disabled={loading || saving}
              onClick={() => {
                setError('');
                void loadVariants(nextCursor, true);
              }}
              className="min-h-11 text-sm font-semibold text-ls-coral underline disabled:opacity-50"
            >
              Charger les variantes suivantes
            </button>
          )}

          <button
            type="button"
            disabled={loading || saving}
            onClick={() => {
              setError('');
              void loadVariants(null, false);
            }}
            className="block min-h-11 text-sm font-semibold text-ls-muted underline disabled:opacity-50"
          >
            Actualiser la liste
          </button>

          <form onSubmit={saveVariant} className="space-y-3 rounded-[18px] border border-ls-line p-3.5">
            <h3 className="text-sm font-semibold">Ajouter une combinaison</h3>
            <p className="text-xs text-ls-muted">
              Renseigne de une à trois options pour cette variante.
            </p>

            {options.map((option, index) => (
              <div key={index} className="rounded-[14px] bg-ls-bg p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-[13px] font-semibold text-ls-ink">
                    Nom de l’option
                    <input
                      className={inputClass}
                      required maxLength={40}
                      placeholder="Ex. taille"
                      value={option.name}
                      onChange={(event) => updateOption(index, 'name', event.target.value)}
                    />
                  </label>
                  <label className="text-[13px] font-semibold text-ls-ink">
                    Valeur
                    <input
                      className={inputClass}
                      required maxLength={40}
                      placeholder="Ex. M"
                      value={option.value}
                      onChange={(event) => updateOption(index, 'value', event.target.value)}
                    />
                  </label>
                </div>

                {options.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setOptions((current) => current.filter((_, i) => i !== index))}
                    className="mt-2 min-h-11 text-xs font-semibold text-ls-muted underline"
                  >
                    Retirer cette option
                  </button>
                )}
              </div>
            ))}

            {options.length < 3 && (
              <button
                type="button"
                onClick={() => setOptions((current) => [...current, { name: '', value: '' }])}
                className="min-h-11 text-sm font-semibold text-ls-coral underline"
              >
                Ajouter une option
              </button>
            )}

            <label className="block text-[13px] font-semibold text-ls-ink">
              Stock de cette combinaison
              <input
                className={inputClass}
                type="number" inputMode="numeric" required
                min={0} max={2147483647} step={1}
                value={stock}
                onChange={(event) => setStock(event.target.value)}
              />
            </label>

            <button
              type="submit"
              disabled={!loaded || loading || saving}
              className="ls-btn-coral h-12 text-[15px]"
            >
              {saving ? 'Enregistrement…' : 'Enregistrer la variante'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}