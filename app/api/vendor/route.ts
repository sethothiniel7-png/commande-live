import { z } from 'zod';
import { authenticateUser } from '@/lib/server/auth';
import { reply } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const vendorFields =
  'id, shop_name, slug, whatsapp_e164, city, created_at, is_active';

const vendorSchema = z.object({
  shopName: z.string().trim().min(2).max(60),
  slug: z.string().regex(/^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$/),
  whatsapp: z.string().regex(/^\+[1-9][0-9]{7,14}$/),
  city: z.string().trim().min(2).max(100),
}).strict();

// Cette route renvoie { error: "texte" } (lu ainsi par /auth et /dashboard),
// contrairement aux routes produits qui renvoient { error: { message } }.
async function authenticate(request: Request) {
  const auth = await authenticateUser(request);
  if (auth.ok) return auth;
  return {
    ok: false as const,
    response: reply({ error: auth.failure.message }, auth.failure.status),
  };
}

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.admin
    .from('vendors')
    .select(vendorFields)
    .eq('id', auth.userId)
    .maybeSingle();

  if (error) {
    return reply({ error: 'Impossible de lire le profil.' }, 500);
  }

  if (!data) {
    return reply({ error: 'Profil vendeuse introuvable.' }, 404);
  }

  return reply({ vendor: data }, 200);
}

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply({ error: 'Donnees invalides.' }, 400);
  }

  const parsed = vendorSchema.safeParse(body);
  if (!parsed.success) {
    return reply({ error: 'Verifiez les informations de la boutique.' }, 400);
  }

  const { shopName, slug, whatsapp, city } = parsed.data;

  const { data, error } = await auth.admin
    .from('vendors')
    .insert({
      id: auth.userId,
      shop_name: shopName,
      slug,
      whatsapp_e164: whatsapp,
      city,
    })
    .select(vendorFields)
    .single();

  if (error) {
    if (error.code === '23505') {
      return reply({
        error: 'Ce lien de boutique est deja pris ou votre profil existe deja.',
      }, 409);
    }

    return reply({ error: 'Impossible de creer la boutique.' }, 500);
  }

  return reply({ vendor: data }, 201);
}