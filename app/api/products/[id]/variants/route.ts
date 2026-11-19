import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function fail(message: string, status: number) {
  return reply({ error: { message } }, status);
}

async function authorize(request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return { ok: false as const, response: fail('Produit invalide.', 400) };
  }

  const match = /^Bearer ([^\s]+)$/i.exec(
    request.headers.get('authorization') ?? '',
  );
  if (!match) {
    return { ok: false as const, response: fail('Connexion requise.', 401) };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !publicKey || !secret || !secret.startsWith('sb_secret_')) {
    return { ok: false as const, response: fail('Configuration serveur incomplete.', 503) };
  }

  try {
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const verifier = createClient(url, publicKey, options);
    const { data: session, error: sessionError } = await verifier.auth.getUser(match[1]);

    if (sessionError || !session.user) {
      return { ok: false as const, response: fail('Session invalide ou expiree.', 401) };
    }

    const admin = createClient(url, secret, options);
    const userId = session.user.id;

    const { data: vendor, error: vendorError } = await admin
      .from('vendors')
      .select('id')
      .eq('id', userId)
      .eq('is_active', true)
      .maybeSingle();

    if (vendorError) {
      return { ok: false as const, response: fail('Verification de la boutique impossible.', 503) };
    }
    if (!vendor) {
      return { ok: false as const, response: fail('Une boutique active est necessaire.', 403) };
    }

    const { data: product, error: productError } = await admin
      .from('products')
      .select('id')
      .eq('id', id)
      .eq('vendor_id', userId)
      .maybeSingle();

    if (productError) {
      return { ok: false as const, response: fail('Verification du produit impossible.', 503) };
    }
    if (!product) {
      return { ok: false as const, response: fail('Produit introuvable.', 404) };
    }

    return { ok: true as const, admin, userId, productId: id };
  } catch {
    return { ok: false as const, response: fail('Service temporairement indisponible.', 503) };
  }
}

const optionText = z.string()
  .trim()
  .min(1)
  .max(50)
  .transform((value) => value.normalize('NFKC').toLowerCase())
  .pipe(
    z.string()
      .min(1)
      .max(40)
      .refine((value) => !/[\u0000-\u001f\u007f]/.test(value)),
  );

const variantSchema = z.object({
  options: z.array(
    z.object({
      name: optionText,
      value: optionText,
    }).strict(),
  ).min(1).max(3),
  stock: z.number().int().min(0).max(2147483647),
}).strict().superRefine((variant, context) => {
  const names = variant.options.map((option) => option.name);
  if (new Set(names).size !== names.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Chaque nom d’option doit etre unique.',
    });
  }
});

async function readJson(request: Request): Promise<unknown> {
  if (!request.body) throw new Error('EMPTY');

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    size += value.byteLength;
    if (size > 8192) {
      try { await reader.cancel(); } catch { /* Rien a afficher. */ }
      throw new Error('TOO_LARGE');
    }
    chunks.push(value);
  }

  const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return JSON.parse(text) as unknown;
}

export async function GET(request: Request, context: RouteContext) {
  const auth = await authorize(request, context);
  if (!auth.ok) return auth.response;

  const after = new URL(request.url).searchParams.get('after');
  if (after && !z.string().uuid().safeParse(after).success) {
    return fail('Position de lecture invalide.', 400);
  }

  let query = auth.admin
    .from('product_variants')
    .select('id, option_values, stock, stock_version')
    .eq('product_id', auth.productId)
    .order('id', { ascending: true })
    .limit(101);

  if (after) query = query.gt('id', after);

  const { data, error } = await query;
  if (error || !data) return fail('Lecture des variantes impossible.', 503);

  const page = data.slice(0, 100);
  const nextCursor = data.length > 100 ? page[page.length - 1].id : null;

  return reply({ data: page, nextCursor });
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await authorize(request, context);
  if (!auth.ok) return auth.response;

  const contentType = (request.headers.get('content-type') ?? '')
    .split(';')[0].trim().toLowerCase();

  if (contentType !== 'application/json') {
    return fail('Format des donnees invalide.', 415);
  }

  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    if (error instanceof Error && error.message === 'TOO_LARGE') {
      return fail('Donnees trop volumineuses.', 413);
    }
    return fail('Donnees invalides.', 400);
  }

  const parsed = variantSchema.safeParse(body);
  if (!parsed.success) {
    return fail('Verifie les options et le stock.', 400);
  }

  const optionValues = Object.fromEntries(
    parsed.data.options.map((option) => [option.name, option.value]),
  );

  const { data, error } = await auth.admin
    .from('product_variants')
    .insert({
      product_id: auth.productId,
      option_values: optionValues,
      stock: parsed.data.stock,
    })
    .select('id, option_values, stock, stock_version')
    .single();

  if (error || !data) {
    if (error?.code === '23505') {
      return fail('Cette combinaison existe deja pour ce produit.', 409);
    }
    return fail('Enregistrement incertain. Actualise avant de reessayer.', 503);
  }

  return reply({ data }, 201);
}

const stockUpdateSchema = z.object({
  variantId: z.string().uuid(),
  expectedVersion: z.number().int().min(0).max(2147483647),
  stock: z.number().int().min(0).max(2147483647),
}).strict();

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await authorize(request, context);
  if (!auth.ok) return auth.response;

  const contentType = (request.headers.get('content-type') ?? '')
    .split(';')[0].trim().toLowerCase();

  if (contentType !== 'application/json') {
    return fail('Format des donnees invalide.', 415);
  }

  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    if (error instanceof Error && error.message === 'TOO_LARGE') {
      return fail('Donnees trop volumineuses.', 413);
    }
    return fail('Donnees invalides.', 400);
  }

  const parsed = stockUpdateSchema.safeParse(body);
  if (!parsed.success) return fail('Verifie le stock demande.', 400);

  const { data, error } = await auth.admin.rpc('set_product_variant_stock', {
    p_vendor_id: auth.userId,
    p_product_id: auth.productId,
    p_variant_id: parsed.data.variantId,
    p_expected_version: parsed.data.expectedVersion,
    p_new_stock: parsed.data.stock,
  });

  if (error || !Array.isArray(data)) {
    return fail('Resultat incertain. Actualise avant de reessayer.', 503);
  }

  if (data.length === 0) {
    return fail('La variante ou son stock a change. Actualise la liste.', 409);
  }

  const result = z.object({
    variant_id: z.string().uuid(),
    stock: z.number().int().min(0),
    stock_version: z.number().int().min(0),
  }).safeParse(data[0]);

  if (data.length !== 1 || !result.success) {
    return fail('Resultat incertain. Actualise avant de reessayer.', 503);
  }

  return reply({
    data: {
      id: result.data.variant_id,
      stock: result.data.stock,
      stockVersion: result.data.stock_version,
    },
  });
}