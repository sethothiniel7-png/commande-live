import { z } from 'zod';
import { authorizeVendorProduct } from '@/lib/server/auth';
import {
  fail,
  failWith,
  isBodyTooLarge,
  readJsonBody,
  reply,
  requestContentType,
} from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const maxBodyBytes = 1024;

type RouteContext = { params: Promise<{ id: string }> };

const bodySchema = z.object({ visible: z.boolean() }).strict();

const rowSchema = z.array(z.object({
  id: z.string().uuid(),
  is_active: z.boolean(),
  published_at: z.string().nullable(),
}));

// Publier ou depublier un produit de la boutique publique.
// authorizeVendorProduct verifie la session, la boutique active et que le
// produit appartient a la vendeuse (sinon 404, sans dire s'il existe).
// Chaque mise a jour refiltre aussi par vendor_id, par prudence.
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const auth = await authorizeVendorProduct(request, id);
  if (!auth.ok) return failWith(auth.failure);

  if (requestContentType(request) !== 'application/json') {
    return fail('Le format des données est invalide.', 415, 'INVALID_CONTENT_TYPE');
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, maxBodyBytes);
  } catch (error) {
    if (isBodyTooLarge(error)) {
      return fail('Les données sont trop volumineuses.', 413, 'BODY_TOO_LARGE');
    }
    return fail('Les données sont invalides.', 400, 'INVALID_BODY');
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return fail('Les données sont invalides.', 400, 'VALIDATION_ERROR');
  }

  const { admin, userId, productId } = auth;

  try {
    if (!parsed.data.visible) {
      // Depublier : published_at vide, is_active ne change pas
      // (le produit reste utilisable en mode live).
      const { data, error } = await admin
        .from('products')
        .update({ published_at: null })
        .eq('id', productId)
        .eq('vendor_id', userId)
        .select('id, is_active, published_at');

      return finish(data, error);
    }

    // Une boutique publique n'affiche jamais un produit sans photo.
    const { count, error: photoError } = await admin
      .from('product_images')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', productId);

    if (photoError || count === null) {
      return fail('Vérification des photos impossible. Réessaie.', 503, 'UNAVAILABLE');
    }
    if (count === 0) {
      return fail('Ajoute au moins une photo.', 409, 'PHOTO_REQUIRED');
    }

    // 1) Pas encore publie : on enregistre la date de publication.
    const first = await admin
      .from('products')
      .update({ is_active: true, published_at: new Date().toISOString() })
      .eq('id', productId)
      .eq('vendor_id', userId)
      .is('published_at', null)
      .select('id, is_active, published_at');

    if (first.error) return finish(null, first.error);
    if (Array.isArray(first.data) && first.data.length > 0) {
      return finish(first.data, null);
    }

    // 2) Deja publie : on garde la date existante, on s'assure seulement
    // que le produit est actif.
    const second = await admin
      .from('products')
      .update({ is_active: true })
      .eq('id', productId)
      .eq('vendor_id', userId)
      .not('published_at', 'is', null)
      .select('id, is_active, published_at');

    if (!second.error && Array.isArray(second.data) && second.data.length === 0) {
      // Le produit a ete depublie entre les deux mises a jour.
      return fail('Le produit vient de changer. Actualise la liste.', 409, 'CONFLICT');
    }
    return finish(second.data, second.error);
  } catch {
    return fail('Résultat incertain. Actualise la liste avant de réessayer.', 503, 'UNAVAILABLE');
  }
}

// Une seule ligne attendue ; sinon on ne sait pas ce qui a ete enregistre.
function finish(data: unknown, error: unknown) {
  const rows = rowSchema.safeParse(data);
  if (error || !rows.success || rows.data.length !== 1) {
    return fail('Résultat incertain. Actualise la liste avant de réessayer.', 503, 'UNAVAILABLE');
  }
  const row = rows.data[0];
  return reply({
    data: { id: row.id, isActive: row.is_active, publishedAt: row.published_at },
  });
}
