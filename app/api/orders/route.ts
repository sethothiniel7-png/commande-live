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

const maxBodyBytes = 16384;
const maxInteger = 2147483647;

// Le telephone arrive deja au format international (+225...) :
// c'est l'ecran qui le convertit. La base reverifie le meme format.
const orderSchema = z.object({
  customerName: z.string().trim().min(2).max(60),
  customerPhone: z.string().regex(/^\+[1-9][0-9]{7,14}$/),
  deliveryArea: z.string().trim().min(2).max(100),
  deliveryNote: z.string().trim().max(500).nullable().optional(),
  depositFcfa: z.number().int().min(0).max(maxInteger),
  items: z.array(
    z.object({
      productId: z.string().uuid(),
      variantId: z.string().uuid().nullable().optional(),
      quantity: z.number().int().min(1).max(999),
    }).strict(),
  ).min(1).max(20),
}).strict();

// Codes renvoyes par create_order (voir la migration 20261201120000).
// detail = code produit concerne, quand la base le fournit.
const businessErrors: Record<string, { status: number; message: (detail: string) => string }> = {
  BOUTIQUE_INACTIVE: { status: 403, message: () => 'Une boutique active est nécessaire.' },
  CLIENTE_INVALIDE: { status: 400, message: () => 'Vérifiez le nom, le téléphone et le quartier de la cliente.' },
  ARTICLES_INVALIDES: { status: 400, message: () => 'Vérifiez les articles de la commande.' },
  PRODUIT_INTROUVABLE: { status: 404, message: () => 'Un produit est introuvable. Actualisez la liste.' },
  PRODUIT_PERIME: { status: 409, message: (d) => `Produit périmé${d ? ` : ${d}` : ''}.` },
  VARIANTE_INTROUVABLE: { status: 404, message: (d) => `Variante introuvable${d ? ` pour ${d}` : ''}. Actualisez la liste.` },
  VARIANTE_REQUISE: { status: 400, message: (d) => `Choisissez une variante${d ? ` pour ${d}` : ''}.` },
  STOCK_INSUFFISANT: { status: 409, message: (d) => `Stock insuffisant${d ? ` pour ${d}` : ''}.` },
  ACOMPTE_INVALIDE: { status: 400, message: () => "L'acompte doit être compris entre 0 et le total." },
  MONTANT_TROP_ELEVE: { status: 400, message: () => 'Le montant de la commande est trop élevé.' },
  REFERENCE_INDISPONIBLE: { status: 503, message: () => 'Réessayez dans un instant.' },
};

const createdSchema = z.array(z.object({
  order_id: z.string().uuid(),
  reference: z.string(),
  items_total_fcfa: z.number().int(),
  deposit_fcfa: z.number().int(),
  balance_due_fcfa: z.number().int(),
})).length(1);

async function authenticate(request: Request) {
  const auth = await authenticateUser(request);
  if (auth.ok) return auth;
  return { ok: false as const, response: failWith(auth.failure) };
}

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  if (requestContentType(request) !== 'application/json') {
    return fail('Le format des données est invalide.', 415, 'INVALID_CONTENT_TYPE');
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, maxBodyBytes);
  } catch (error) {
    if (isBodyTooLarge(error)) {
      return fail('Les données sont trop volumineuses.', 413, 'BODY_TOO_LARGE');
    }
    return fail('Les données sont invalides.', 400, 'INVALID_BODY');
  }

  const parsed = orderSchema.safeParse(body);
  if (!parsed.success) {
    return fail('Vérifiez les informations de la commande.', 400, 'VALIDATION_ERROR');
  }
  const order = parsed.data;

  // L'identifiant de la vendeuse vient de la session, jamais du formulaire.
  const { data, error } = await auth.admin.rpc('create_order', {
    p_vendor_id: auth.userId,
    p_customer_name: order.customerName,
    p_customer_phone: order.customerPhone,
    p_delivery_area: order.deliveryArea,
    p_delivery_note: order.deliveryNote || null,
    p_deposit_fcfa: order.depositFcfa,
    p_items: order.items.map((item) => ({
      product_id: item.productId,
      variant_id: item.variantId ?? null,
      quantity: item.quantity,
    })),
  });

  if (error) {
    const known = Object.hasOwn(businessErrors, error.message)
      ? businessErrors[error.message]
      : undefined;
    if (known) {
      const detail = /^[A-Z0-9-]{2,12}$/.test(error.details ?? '') ? error.details : '';
      return fail(known.message(detail), known.status, error.message);
    }
    // Resultat inconnu : la commande a pu etre creee ou non.
    return fail('Enregistrement incertain. Vérifiez la liste des commandes avant de réessayer.', 503, 'INTERNAL');
  }

  const created = createdSchema.safeParse(data);
  if (!created.success) {
    return fail('Commande enregistrée, mais la réponse est invalide. Actualisez la liste.', 500, 'INTERNAL');
  }

  const row = created.data[0];
  return reply({
    data: {
      id: row.order_id,
      reference: row.reference,
      itemsTotalFcfa: row.items_total_fcfa,
      depositFcfa: row.deposit_fcfa,
      balanceDueFcfa: row.balance_due_fcfa,
    },
  }, 201);
}

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.admin
    .from('orders')
    .select(`
      id, reference, status, customer_name, customer_phone_e164, delivery_area,
      delivery_note, items_total_fcfa, deposit_fcfa, balance_due_fcfa, created_at,
      order_items ( id, product_code, product_name, variant_options, unit_price_fcfa, quantity )
    `)
    .eq('vendor_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !data) {
    return fail('Impossible de charger les commandes.', 503, 'INTERNAL');
  }

  return reply({ data });
}
