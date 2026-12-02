import { z } from 'zod';
import { createAdminClient } from '@/lib/server/auth';
import { reply } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ token: string }> };

// Route PUBLIQUE de suivi : la commande est retrouvee par son jeton de
// suivi (64 caracteres aleatoires), jamais par son identifiant.
// Lecture seule. Ne renvoie ni le telephone ni l'adresse de la cliente.
const orderSchema = z.object({
  id: z.string().uuid(),
  reference: z.string(),
  status: z.string(),
  customer_name: z.string(),
  items_total_fcfa: z.number().int(),
  deposit_fcfa: z.number().int(),
  created_at: z.string(),
  deposit_confirmed_at: z.string().nullable(),
  shipped_at: z.string().nullable(),
  delivered_at: z.string().nullable(),
  cancelled_at: z.string().nullable(),
  vendors: z.object({ shop_name: z.string(), slug: z.string() }),
  couriers: z.object({ name: z.string() }).nullable(),
  order_items: z.array(z.object({
    product_code: z.string(),
    product_name: z.string(),
    variant_options: z.record(z.string(), z.unknown()).nullable(),
    unit_price_fcfa: z.number().int(),
    quantity: z.number().int(),
  })),
});

export async function GET(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!/^[0-9a-f]{64}$/.test(token)) return reply({ error: 'Commande introuvable.' }, 404);

  const admin = createAdminClient();
  if (!admin) return reply({ error: 'Suivi temporairement indisponible.' }, 503);

  try {
    const { data, error } = await admin
      .from('orders')
      .select(`
        id, reference, status, customer_name, items_total_fcfa, deposit_fcfa, created_at,
        deposit_confirmed_at, shipped_at, delivered_at, cancelled_at,
        vendors ( shop_name, slug ), couriers ( name ),
        order_items ( product_code, product_name, variant_options, unit_price_fcfa, quantity )
      `)
      .eq('public_token', token)
      .maybeSingle();

    if (error) return reply({ error: 'Suivi temporairement indisponible.' }, 503);
    if (!data) return reply({ error: 'Commande introuvable.' }, 404);

    const order = orderSchema.safeParse(data);
    if (!order.success) return reply({ error: 'Suivi temporairement indisponible.' }, 503);
    const o = order.data;

    const { data: payments, error: paymentsError } = await admin
      .from('payments')
      .select('amount_fcfa')
      .eq('order_id', o.id)
      .not('confirmed_at', 'is', null);
    if (paymentsError || !Array.isArray(payments)) {
      return reply({ error: 'Suivi temporairement indisponible.' }, 503);
    }
    const paid = payments.reduce((sum, row) => sum + (Number(row.amount_fcfa) || 0), 0);

    return reply({
      data: {
        reference: o.reference,
        status: o.status,
        shop: { name: o.vendors.shop_name, slug: o.vendors.slug },
        customerFirstName: o.customer_name.trim().split(/\s+/)[0],
        courierFirstName: o.couriers ? o.couriers.name.trim().split(/\s+/)[0] : null,
        items: o.order_items.map((item) => ({
          code: item.product_code,
          name: item.product_name,
          options: item.variant_options,
          quantity: item.quantity,
          unitPriceFcfa: item.unit_price_fcfa,
        })),
        itemsTotalFcfa: o.items_total_fcfa,
        depositFcfa: o.deposit_fcfa,
        paidFcfa: paid,
        createdAt: o.created_at,
        depositConfirmedAt: o.deposit_confirmed_at,
        shippedAt: o.shipped_at,
        deliveredAt: o.delivered_at,
        cancelledAt: o.cancelled_at,
      },
    });
  } catch {
    return reply({ error: 'Suivi temporairement indisponible.' }, 503);
  }
}
