import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const maxInteger = 2147483647;
const maxBodyBytes = 16384;

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const date = new Date(`${value}T00:00:00Z`);
    return !value.startsWith('0000')
      && !Number.isNaN(date.getTime())
      && date.toISOString().slice(0, 10) === value;
  });

const productSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,12}$/),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(2000).nullable().optional(),
  priceFcfa: z.number().int().min(1).max(maxInteger),
  stock: z.number().int().min(0).max(maxInteger),
  category: z.string().trim().min(1).max(100),
  condition: z.enum(['neuf', 'occasion', 'reconditionne']).nullable(),
  perishable: z.boolean(),
  expiresAt: dateSchema.nullable().optional(),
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

function fail(code: string, message: string, status: number) {
  return reply({ error: { code, message } }, status);
}

async function authenticate(request: Request): Promise<AuthResult> {
  const match = /^Bearer ([^\s]+)$/i.exec(
    request.headers.get('authorization') ?? '',
  );

  if (!match) {
    return { ok: false, response: fail('UNAUTHENTICATED', 'Connexion requise.', 401) };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !publicKey || !secret || !secret.startsWith('sb_secret_') || secret === publicKey) {
    return { ok: false, response: fail('CONFIGURATION', 'Configuration serveur incomplete.', 503) };
  }

  try {
    const verifier = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await verifier.auth.getUser(match[1]);

    if (error || !data.user) {
      return { ok: false, response: fail('UNAUTHENTICATED', 'Session invalide ou expiree.', 401) };
    }

    const admin = createClient(url, secret, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    return { ok: true, userId: data.user.id, admin };
  } catch {
    return { ok: false, response: fail('UNAVAILABLE', 'Service temporairement indisponible.', 503) };
  }
}

async function readBody(request: Request): Promise<unknown> {
  if (!request.body) throw new Error('INVALID_BODY');

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    total += value.byteLength;
    if (total > maxBodyBytes) {
      await reader.cancel();
      throw new Error('BODY_TOO_LARGE');
    }

    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const body: unknown = JSON.parse(text);
  return body;
}

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return fail('INVALID_CONTENT_TYPE', 'Le format des donnees est invalide.', 415);
  }

  let body: unknown;
  try {
    body = await readBody(request);
  } catch (error) {
    if (error instanceof Error && error.message === 'BODY_TOO_LARGE') {
      return fail('BODY_TOO_LARGE', 'Les donnees sont trop volumineuses.', 413);
    }
    return fail('INVALID_BODY', 'Les donnees sont invalides.', 400);
  }

  const parsed = productSchema.safeParse(body);
  if (!parsed.success) {
    return fail('VALIDATION_ERROR', 'Verifiez les informations du produit.', 400);
  }

  const { data: vendor, error: vendorError } = await auth.admin
    .from('vendors')
    .select('id, is_active')
    .eq('id', auth.userId)
    .maybeSingle();

  if (vendorError) {
    return fail('INTERNAL', 'Impossible de verifier la boutique.', 500);
  }

  const vendorResult = z.object({
    id: z.string().uuid(),
    is_active: z.boolean(),
  }).safeParse(vendor);

  if (!vendorResult.success || !vendorResult.data.is_active) {
    return fail('VENDOR_REQUIRED', 'Une boutique active est necessaire.', 403);
  }

  const product = parsed.data;

  const { data, error } = await auth.admin
    .from('products')
    .insert({
      vendor_id: auth.userId,
      code: product.code,
      name: product.name,
      description: product.description || null,
      price_fcfa: product.priceFcfa,
      stock: product.stock,
      category: product.category,
      condition: product.condition,
      perishable: product.perishable,
      expires_at: product.expiresAt ?? null,
      deposit_fcfa: 0,
      is_active: false,
    })
    .select('id, code, name, price_fcfa, stock, category, condition, perishable, expires_at, is_active')
    .single();

  if (error) {
    if (error.code === '23505') {
      return fail('CONFLICT', 'Ce code produit est deja utilise.', 409);
    }
    return fail('INTERNAL', 'Impossible de creer le produit.', 500);
  }

  const output = z.object({
    id: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    price_fcfa: z.number().int(),
    stock: z.number().int(),
    category: z.string(),
    condition: z.enum(['neuf', 'occasion', 'reconditionne']).nullable(),
    perishable: z.boolean(),
    expires_at: z.string().nullable(),
    is_active: z.boolean(),
  }).safeParse(data);

  if (!output.success) {
    return fail('INTERNAL', 'Le produit a ete enregistre, mais sa reponse est invalide.', 500);
  }

  return reply({ data: output.data }, 201);
}

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.admin
    .from('products')
    .select('id, code, name, price_fcfa, stock, category, is_active')
    .eq('vendor_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return fail('INTERNAL', 'Impossible de charger les produits.', 500);
  }

  return reply({ data }, 200);
}