import { z } from 'zod';
import { authenticateUser } from '@/lib/server/auth';
import { fail, failWith, isBodyTooLarge, readJsonBody, reply, requestContentType } from '@/lib/server/http';
import { rpcFailure } from '@/lib/server/rpc-errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const actionSchema = z.object({ action: z.enum(['start', 'end']) }).strict();

async function authenticate(request: Request) {
  const auth = await authenticateUser(request);
  if (auth.ok) return auth;
  return { ok: false as const, response: failWith(auth.failure) };
}

// Session de live en cours de la vendeuse connectee (ou null).
export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.admin
    .from('live_sessions')
    .select('id, started_at')
    .eq('vendor_id', auth.userId)
    .eq('status', 'en_cours')
    .maybeSingle();

  if (error) return fail('Impossible de lire l’état du live.', 503, 'INTERNAL');
  return reply({ data: data ? { id: data.id, startedAt: data.started_at } : null });
}

// Demarrer ou terminer le live (affiche "En live" aux clientes).
export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  if (requestContentType(request) !== 'application/json') {
    return fail('Le format des données est invalide.', 415, 'INVALID_CONTENT_TYPE');
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, 256);
  } catch (error) {
    if (isBodyTooLarge(error)) return fail('Les données sont trop volumineuses.', 413, 'BODY_TOO_LARGE');
    return fail('Les données sont invalides.', 400, 'INVALID_BODY');
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return fail('Action invalide.', 400, 'VALIDATION_ERROR');

  if (parsed.data.action === 'start') {
    const { data, error } = await auth.admin.rpc('start_live', { p_vendor_id: auth.userId });
    if (error) return rpcFailure(error);
    const row = Array.isArray(data) ? data[0] : null;
    if (!row) return fail('Résultat incertain. Actualisez.', 500, 'INTERNAL');
    return reply({ data: { id: row.r_session_id, startedAt: row.r_started_at } });
  }

  const { error } = await auth.admin.rpc('end_live', { p_vendor_id: auth.userId });
  if (error) return rpcFailure(error);
  return reply({ data: null });
}
