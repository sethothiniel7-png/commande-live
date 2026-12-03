import { z } from 'zod';
import { authenticateUser } from '@/lib/server/auth';
import { fail, failWith, isBodyTooLarge, readJsonBody, reply, requestContentType } from '@/lib/server/http';
import { rpcFailure } from '@/lib/server/rpc-errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const courierSchema = z.object({
  name: z.string().trim().min(2).max(60),
  phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/),
}).strict();

async function authenticate(request: Request) {
  const auth = await authenticateUser(request);
  if (auth.ok) return auth;
  return { ok: false as const, response: failWith(auth.failure) };
}

// Repertoire des livreurs de la vendeuse connectee.
export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.admin
    .from('couriers')
    .select('id, name, phone_e164')
    .eq('vendor_id', auth.userId)
    .eq('is_active', true)
    .order('name')
    .limit(50);

  if (error || !data) return fail('Impossible de charger les livreurs.', 503, 'INTERNAL');
  return reply({ data });
}

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  if (requestContentType(request) !== 'application/json') {
    return fail('Le format des données est invalide.', 415, 'INVALID_CONTENT_TYPE');
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, 1024);
  } catch (error) {
    if (isBodyTooLarge(error)) return fail('Les données sont trop volumineuses.', 413, 'BODY_TOO_LARGE');
    return fail('Les données sont invalides.', 400, 'INVALID_BODY');
  }

  const parsed = courierSchema.safeParse(body);
  if (!parsed.success) return fail('Vérifiez le nom et le numéro du livreur.', 400, 'VALIDATION_ERROR');

  const { data, error } = await auth.admin.rpc('add_courier', {
    p_vendor_id: auth.userId, p_name: parsed.data.name, p_phone: parsed.data.phone,
  });
  if (error) return rpcFailure(error);
  if (typeof data !== 'string') return fail('Livreur enregistré, mais la réponse est invalide. Actualisez.', 500, 'INTERNAL');

  return reply({ data: { id: data } }, 201);
}
