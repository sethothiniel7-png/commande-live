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

const maxBodyBytes = 8192;

type RouteContext = { params: Promise<{ id: string }> };

async function authorize(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const auth = await authorizeVendorProduct(request, id);
  if (auth.ok) return auth;
  return { ok: false as const, response: failWith(auth.failure) };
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

  const contentType = requestContentType(request);

  if (contentType !== 'application/json') {
    return fail('Format des donnees invalide.', 415);
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, maxBodyBytes);
  } catch (error) {
    if (isBodyTooLarge(error)) {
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

  const contentType = requestContentType(request);

  if (contentType !== 'application/json') {
    return fail('Format des donnees invalide.', 415);
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, maxBodyBytes);
  } catch (error) {
    if (isBodyTooLarge(error)) {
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