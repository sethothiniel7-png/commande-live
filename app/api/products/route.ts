import { z } from 'zod';
import { authenticateUser } from '@/lib/server/auth';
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

async function authenticate(request: Request) {
  const auth = await authenticateUser(request);
  if (auth.ok) return auth;
  return { ok: false as const, response: failWith(auth.failure) };
}

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  if (requestContentType(request) !== 'application/json') {
    return fail('Le format des donnees est invalide.', 415, 'INVALID_CONTENT_TYPE');
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, maxBodyBytes);
  } catch (error) {
    if (isBodyTooLarge(error)) {
      return fail('Les donnees sont trop volumineuses.', 413, 'BODY_TOO_LARGE');
    }
    return fail('Les donnees sont invalides.', 400, 'INVALID_BODY');
  }

  const parsed = productSchema.safeParse(body);
  if (!parsed.success) {
    return fail('Verifiez les informations du produit.', 400, 'VALIDATION_ERROR');
  }

  const { data: vendor, error: vendorError } = await auth.admin
    .from('vendors')
    .select('id, is_active')
    .eq('id', auth.userId)
    .maybeSingle();

  if (vendorError) {
    return fail('Impossible de verifier la boutique.', 500, 'INTERNAL');
  }

  const vendorResult = z.object({
    id: z.string().uuid(),
    is_active: z.boolean(),
  }).safeParse(vendor);

  if (!vendorResult.success || !vendorResult.data.is_active) {
    return fail('Une boutique active est necessaire.', 403, 'VENDOR_REQUIRED');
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
      return fail('Ce code produit est deja utilise.', 409, 'CONFLICT');
    }
    return fail('Impossible de creer le produit.', 500, 'INTERNAL');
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
    return fail('Le produit a ete enregistre, mais sa reponse est invalide.', 500, 'INTERNAL');
  }

  return reply({ data: output.data }, 201);
}

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  // product_images(product_id) : sert seulement a savoir si le produit
  // a au moins une photo (10 photos maximum par produit).
  const { data, error } = await auth.admin
    .from('products')
    .select('id, code, name, price_fcfa, stock, category, is_active, published_at, product_images(product_id)')
    .eq('vendor_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return fail('Impossible de charger les produits.', 500, 'INTERNAL');
  }

  const rows = z.array(z.object({
    id: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    price_fcfa: z.number().int(),
    stock: z.number().int(),
    category: z.string(),
    is_active: z.boolean(),
    published_at: z.string().nullable(),
    product_images: z.array(z.object({ product_id: z.string().uuid() })),
  })).safeParse(data);

  if (!rows.success) {
    return fail('Impossible de charger les produits.', 500, 'INTERNAL');
  }

  return reply({
    data: rows.data.map(({ product_images: photos, ...product }) => ({
      ...product,
      has_photo: photos.length > 0,
    })),
  }, 200);
}