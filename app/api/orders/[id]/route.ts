import { z } from 'zod';
import { authenticateUser } from '@/lib/server/auth';
import { fail, failWith, isBodyTooLarge, readJsonBody, reply, requestContentType } from '@/lib/server/http';
import { rpcFailure } from '@/lib/server/rpc-errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

const maxBodyBytes = 4096;
const maxInteger = 2147483647;
const uuid = z.string().uuid();

// Actions de la vendeuse sur SA commande. Chaque action appelle une
// fonction SQL qui reverifie la propriete (vendor_id) et l'etape.
const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('payment'),
    kind: z.enum(['acompte', 'solde']),
    amountFcfa: z.number().int().min(1).max(maxInteger),
    method: z.enum(['wave', 'orange_money', 'mtn_momo', 'moov_money', 'especes_vendeuse', 'virement']),
    txnReference: z.string().trim().min(4).max(64).nullable().optional(),
  }).strict(),
  z.object({ action: z.literal('ship'), courierId: uuid }).strict(),
  z.object({ action: z.literal('renew_link') }).strict(),
  z.object({ action: z.literal('receipt_call') }).strict(),
  z.object({ action: z.literal('cancel'), reason: z.string().trim().min(3).max(200) }).strict(),
]);

const linkRows = z.array(z.object({ r_link_token: z.string().regex(/^[0-9a-f]{64}$/), r_expires_at: z.string() })).length(1);

async function authenticate(request: Request) {
  const auth = await authenticateUser(request);
  if (auth.ok) return auth;
  return { ok: false as const, response: failWith(auth.failure) };
}

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!uuid.safeParse(id).success) return fail('Commande introuvable.', 404, 'NOT_FOUND');

  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  const { data: order, error } = await auth.admin
    .from('orders')
    .select(`
      id, reference, public_token, status, customer_name, customer_phone_e164, delivery_area,
      delivery_note, items_total_fcfa, deposit_fcfa, balance_due_fcfa, created_at,
      deposit_confirmed_at, shipped_at, delivered_at, cancelled_at, cancellation_reason, courier_id,
      order_items ( id, product_code, product_name, variant_options, unit_price_fcfa, quantity )
    `)
    .eq('id', id)
    .eq('vendor_id', auth.userId)
    .maybeSingle();

  if (error) return fail('Impossible de charger la commande.', 503, 'INTERNAL');
  if (!order) return fail('Commande introuvable.', 404, 'NOT_FOUND');

  const [payments, events, couriers, link] = await Promise.all([
    auth.admin.from('payments')
      .select('id, kind, amount_fcfa, method, txn_reference, declared_by, declared_at, confirmed_at')
      .eq('order_id', id).order('declared_at', { ascending: true }),
    auth.admin.from('order_events')
      .select('id, actor, event_type, from_status, to_status, metadata, created_at')
      .eq('order_id', id).order('id', { ascending: true }).limit(200),
    auth.admin.from('couriers')
      .select('id, name, phone_e164')
      .eq('vendor_id', auth.userId).eq('is_active', true).order('name').limit(50),
    auth.admin.rpc('latest_delivery_link', { p_vendor_id: auth.userId, p_order_id: id }),
  ]);

  if (payments.error || events.error || couriers.error || link.error) {
    return fail('Impossible de charger le détail de la commande.', 503, 'INTERNAL');
  }

  const latest = Array.isArray(link.data) && link.data.length > 0 ? link.data[0] : null;

  return reply({
    data: {
      order,
      payments: payments.data,
      events: events.data,
      couriers: couriers.data,
      deliveryLink: latest && {
        createdAt: latest.r_created_at,
        expiresAt: latest.r_expires_at,
        usedAt: latest.r_used_at,
        revokedAt: latest.r_revoked_at,
      },
    },
  });
}

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!uuid.safeParse(id).success) return fail('Commande introuvable.', 404, 'NOT_FOUND');

  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  if (requestContentType(request) !== 'application/json') {
    return fail('Le format des données est invalide.', 415, 'INVALID_CONTENT_TYPE');
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, maxBodyBytes);
  } catch (error) {
    if (isBodyTooLarge(error)) return fail('Les données sont trop volumineuses.', 413, 'BODY_TOO_LARGE');
    return fail('Les données sont invalides.', 400, 'INVALID_BODY');
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return fail('Vérifiez les informations saisies.', 400, 'VALIDATION_ERROR');
  const input = parsed.data;
  const vendor = auth.userId;

  switch (input.action) {
    case 'payment': {
      const { data, error } = await auth.admin.rpc('confirm_payment', {
        p_vendor_id: vendor, p_order_id: id, p_kind: input.kind, p_amount: input.amountFcfa,
        p_method: input.method, p_txn_reference: input.txnReference ?? null,
      });
      if (error) return rpcFailure(error);
      return reply({ data: { status: Array.isArray(data) ? data[0]?.r_status : null } });
    }
    case 'ship':
    case 'renew_link': {
      const { data, error } = input.action === 'ship'
        ? await auth.admin.rpc('ship_order', { p_vendor_id: vendor, p_order_id: id, p_courier_id: input.courierId })
        : await auth.admin.rpc('renew_delivery_link', { p_vendor_id: vendor, p_order_id: id });
      if (error) return rpcFailure(error);
      const rows = linkRows.safeParse(data);
      if (!rows.success) return fail('Lien créé, mais la réponse est invalide. Renouvelez le lien.', 500, 'INTERNAL');
      // Le jeton n'est renvoye qu'ici, une seule fois, a la vendeuse proprietaire.
      return reply({ data: { linkToken: rows.data[0].r_link_token, expiresAt: rows.data[0].r_expires_at } });
    }
    case 'receipt_call': {
      const { data, error } = await auth.admin.rpc('confirm_receipt_by_call', { p_vendor_id: vendor, p_order_id: id });
      if (error) return rpcFailure(error);
      return reply({ data: { status: data } });
    }
    case 'cancel': {
      const { data, error } = await auth.admin.rpc('cancel_order', { p_vendor_id: vendor, p_order_id: id, p_reason: input.reason });
      if (error) return rpcFailure(error);
      return reply({ data: { status: data } });
    }
  }
}
