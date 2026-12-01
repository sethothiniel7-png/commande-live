/* eslint-disable @next/next/no-img-element */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase-client';

type Photo = {
  id: string;
  sortOrder: number;
  url: string;
};

async function getToken() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error('Reconnecte-toi pour gérer les photos.');
  }
  return data.session.access_token;
}

export default function ProductPhotosManager({
  productId,
  productName,
}: {
  productId: string;
  productName: string;
}) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const endpoint = `/api/products/${encodeURIComponent(productId)}/photos`;

  // Aucun setState avant le premier await (fonction lancee par un effet) :
  // l'etat "chargement" est mis par l'action qui demande le chargement.
  const loadPhotos = useCallback(async () => {
    try {
      const token = await getToken();
      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(result?.data)) {
        throw new Error(result?.error?.message || 'Chargement des photos impossible.');
      }

      setPhotos(result.data as Photo[]);
      setLoaded(true);
    } catch (err) {
      setLoaded(false);
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    if (!open) return;

    // Faux positif : loadPhotos ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadPhotos();
    const timer = window.setInterval(() => void loadPhotos(), 240_000);
    return () => window.clearInterval(timer);
  }, [open, loadPhotos]);

  async function uploadPhotos() {
    if (uploading || !loaded || files.length === 0) return;

    setError('');
    setNotice('');

    if (files.length > 10 - photos.length) {
      setError('Le total ne peut pas dépasser 10 photos par produit.');
      return;
    }

    const formats = ['image/jpeg', 'image/png', 'image/webp'];
    if (files.some((file) => !formats.includes(file.type))) {
      setError('Choisis uniquement des images JPEG, PNG ou WebP.');
      return;
    }

    if (files.some((file) => file.size === 0 || file.size > 5 * 1024 * 1024)) {
      setError('Chaque photo doit peser au maximum 5 Mo et ne pas être vide.');
      return;
    }

    setUploading(true);
    let sent = 0;

    try {
      const token = await getToken();

      for (const file of files) {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': file.type,
          },
          body: file,
        });

        const result = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(result?.error?.message || 'Envoi interrompu.');
        }
        sent += 1;
      }

      setNotice(`${sent} photo(s) ajoutée(s).`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Envoi interrompu.';
      setError(
        `${message} ${sent} photo(s) confirmée(s). Vérifie la liste avant de réessayer.`
      );
    } finally {
      setFiles([]);
      if (inputRef.current) inputRef.current.value = '';
      setLoading(true);
      await loadPhotos();
      setUploading(false);
    }
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <button
        type="button"
        disabled={uploading}
        onClick={() => {
          setError('');
          setNotice('');
          if (!open) setLoading(true);
          setOpen(!open);
        }}
        className="text-sm font-medium text-rose-300 hover:text-rose-200 disabled:opacity-50"
      >
        {open ? 'Fermer les photos' : 'Gérer les photos'}
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-xs leading-5 text-gray-400">
            Jusqu’à 10 photos réelles. JPEG, PNG ou WebP ; 5 Mo maximum par photo.
            La suppression sera ajoutée plus tard.
          </p>

          {error && (
            <p role="alert" className="rounded-lg bg-rose-500/10 p-2 text-sm text-rose-200">
              {error}
            </p>
          )}

          {notice && (
            <p role="status" className="rounded-lg bg-emerald-500/10 p-2 text-sm text-emerald-200">
              {notice}
            </p>
          )}

          {loading && <p className="text-xs text-gray-400">Chargement des photos…</p>}

          {loaded && photos.length === 0 && !loading && (
            <p className="text-sm text-gray-400">Aucune photo enregistrée.</p>
          )}

          {loaded && photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {photos.map((photo, index) => (
                <img
                  key={photo.id}
                  src={photo.url}
                  alt={`Photo ${index + 1} de ${productName}`}
                  className="aspect-square w-full rounded-lg object-cover"
                />
              ))}
            </div>
          )}

          <div>
            <label htmlFor={`photos-${productId}`} className="block text-sm text-gray-300">
              Choisir des photos
            </label>
            <input
              ref={inputRef}
              id={`photos-${productId}`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={!loaded || uploading}
              onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
              className="mt-2 block w-full text-xs text-gray-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!loaded || uploading || files.length === 0}
              onClick={() => void uploadPhotos()}
              className="rounded-lg bg-rose-500 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
            >
              {uploading ? 'Envoi en cours…' : `Ajouter ${files.length} photo(s)`}
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setError('');
                setLoading(true);
                void loadPhotos();
              }}
              className="px-2 py-2 text-sm text-gray-300 underline disabled:opacity-50"
            >
              Actualiser
            </button>
          </div>
        </div>
      )}
    </div>
  );
}