// Verification de session et des droits, partagee par les routes API.
// Ce fichier utilise la cle secrete Supabase : il ne doit JAMAIS etre
// importe par un composant client ('use client').
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

export type ServerFailure = { status: number; code: string; message: string };

type Result<T> = ({ ok: true } & T) | { ok: false; failure: ServerFailure };

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false },
};

function failure(status: number, code: string, message: string) {
  return { ok: false as const, failure: { status, code, message } };
}

// N'accepte que les nouvelles cles secretes Supabase (sb_secret_...).
function secretKey() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  return secret && secret.startsWith('sb_secret_') ? secret : null;
}

// Client privilegie : ignore RLS. Retourne null si la configuration manque.
export function createAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = secretKey();
  if (!url || !secret) return null;
  return createClient(url, secret, clientOptions);
}

// Verifie le jeton "Authorization: Bearer ..." aupres de Supabase Auth.
export async function authenticateUser(
  request: Request,
): Promise<Result<{ userId: string; admin: SupabaseClient }>> {
  const match = /^Bearer ([^\s]+)$/i.exec(
    request.headers.get('authorization') ?? '',
  );
  if (!match) return failure(401, 'UNAUTHENTICATED', 'Connexion requise.');

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = secretKey();

  if (!url || !publicKey || !secret || secret === publicKey) {
    return failure(503, 'CONFIGURATION', 'Configuration serveur incomplete.');
  }

  try {
    const verifier = createClient(url, publicKey, clientOptions);
    const { data, error } = await verifier.auth.getUser(match[1]);

    if (error || !data.user) {
      return failure(401, 'UNAUTHENTICATED', 'Session invalide ou expiree.');
    }

    const admin = createClient(url, secret, clientOptions);
    return { ok: true, userId: data.user.id, admin };
  } catch {
    return failure(503, 'UNAVAILABLE', 'Service temporairement indisponible.');
  }
}

// Session valide + boutique active + produit appartenant a cette boutique.
export async function authorizeVendorProduct(
  request: Request,
  productId: string,
): Promise<Result<{ userId: string; admin: SupabaseClient; productId: string }>> {
  if (!z.string().uuid().safeParse(productId).success) {
    return failure(400, 'INVALID_PRODUCT', 'Produit invalide.');
  }

  const auth = await authenticateUser(request);
  if (!auth.ok) return auth;
  const { admin, userId } = auth;

  try {
    const { data: vendor, error: vendorError } = await admin
      .from('vendors')
      .select('id')
      .eq('id', userId)
      .eq('is_active', true)
      .maybeSingle();

    if (vendorError) {
      return failure(503, 'UNAVAILABLE', 'Verification de la boutique impossible.');
    }
    if (!vendor) {
      return failure(403, 'VENDOR_REQUIRED', 'Une boutique active est necessaire.');
    }

    const { data: product, error: productError } = await admin
      .from('products')
      .select('id')
      .eq('id', productId)
      .eq('vendor_id', userId)
      .maybeSingle();

    if (productError) {
      return failure(503, 'UNAVAILABLE', 'Verification du produit impossible.');
    }
    if (!product) return failure(404, 'NOT_FOUND', 'Produit introuvable.');

    return { ok: true, userId, admin, productId };
  } catch {
    return failure(503, 'UNAVAILABLE', 'Service temporairement indisponible.');
  }
}
