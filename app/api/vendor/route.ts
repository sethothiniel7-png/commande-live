import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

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

type AuthResult =
  | { ok: true; userId: string; admin: SupabaseClient }
  | { ok: false; response: NextResponse };

function reply(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function authenticate(request: Request): Promise<AuthResult> {
  const match = /^Bearer ([^\s]+)$/i.exec(
    request.headers.get('authorization') ?? '',
  );

  if (!match) {
    return {
      ok: false,
      response: reply({ error: 'Connexion requise.' }, 401),
    };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !anonKey || !serviceKey) {
    return {
      ok: false,
      response: reply({ error: 'Configuration serveur incomplete.' }, 503),
    };
  }

  try {
    // Verifie le jeton aupres de Supabase Auth.
    const verifier = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await verifier.auth.getUser(match[1]);

    if (error || !data.user) {
      return {
        ok: false,
        response: reply({ error: 'Session invalide ou expiree.' }, 401),
      };
    }

    // Ce client privilegie reste strictement dans cette route serveur.
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    return { ok: true, userId: data.user.id, admin };
  } catch {
    return {
      ok: false,
      response: reply({ error: 'Service temporairement indisponible.' }, 503),
    };
  }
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