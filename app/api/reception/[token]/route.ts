import { z } from 'zod';
import { createAdminClient } from '@/lib/server/auth';
import { fail, isBodyTooLarge, readJsonBody, reply, requestContentType } from '@/lib/server/http';
import { rpcFailure } from '@/lib/server/rpc-errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ token: string }> };

// Route PUBLIQUE du lien prive de reception (24 h, usage unique).
// GET ne modifie rien : un apercu de messagerie ne confirme jamais la remise.
// Seul un POST explicite (bouton de la cliente) confirme ou signale un probleme.
// Meme liste que l'ecran app/r/[token]/page.tsx.
const problemReasons = [
  'Je n’ai rien reçu',
  'L’article est abîmé',
  'Ce n’est pas le bon article',
] as const;

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm') }).strict(),
  z.object({ action: z.literal('problem'), reason: z.enum(problemReasons) }).strict(),
]);

const linkSchema = z.array(z.object({
  r_state: z.enum(['valide', 'utilise', 'revoque', 'expire']),
  r_reference: z.string(),
  r_shop_name: z.string(),
  r_customer_first_name: z.string(),
  r_items: z.array(z.object({
    code: z.string(),
    nom: z.string(),
    options: z.record(z.string(), z.unknown()).nullable(),
    quantite: z.number().int(),
    prix_unitaire_fcfa: z.number().int(),
  })),
  r_items_total_fcfa: z.number().int(),
  r_paid_fcfa: z.number().int(),
  r_expires_at: z.string(),
}));

function validToken(token: string) {
  return /^[0-9a-f]{64}$/.test(token);
}

export async function GET(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!validToken(token)) return fail('Ce lien n’est pas valide.', 404, 'LIEN_INVALIDE');

  const admin = createAdminClient();
  if (!admin) return fail('Service temporairement indisponible.', 503, 'CONFIGURATION');

  const { data, error } = await admin.rpc('get_receipt_link', { p_token: token });
  if (error) return fail('Service temporairement indisponible.', 503, 'INTERNAL');
  const rows = linkSchema.safeParse(data);
  if (!rows.success) return fail('Service temporairement indisponible.', 503, 'INTERNAL');
  if (rows.data.length === 0) return fail('Ce lien n’est pas valide.', 404, 'LIEN_INVALIDE');

  const row = rows.data[0];
  return reply({
    data: {
      state: row.r_state,
      reference: row.r_reference,
      shopName: row.r_shop_name,
      customerFirstName: row.r_customer_first_name,
      items: row.r_items.map((item) => ({
        code: item.code, name: item.nom, options: item.options,
        quantity: item.quantite, unitPriceFcfa: item.prix_unitaire_fcfa,
      })),
      itemsTotalFcfa: row.r_items_total_fcfa,
      paidFcfa: row.r_paid_fcfa,
      expiresAt: row.r_expires_at,
    },
  });
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!validToken(token)) return fail('Ce lien n’est pas valide.', 404, 'LIEN_INVALIDE');

  if (requestContentType(request) !== 'application/json') {
    return fail('Le format des données est invalide.', 415, 'INVALID_CONTENT_TYPE');
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, 512);
  } catch (error) {
    if (isBodyTooLarge(error)) return fail('Les données sont trop volumineuses.', 413, 'BODY_TOO_LARGE');
    return fail('Les données sont invalides.', 400, 'INVALID_BODY');
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return fail('Action invalide.', 400, 'VALIDATION_ERROR');

  const admin = createAdminClient();
  if (!admin) return fail('Service temporairement indisponible.', 503, 'CONFIGURATION');

  if (parsed.data.action === 'confirm') {
    const { error } = await admin.rpc('confirm_receipt', { p_token: token });
    if (error) return rpcFailure(error);
    return reply({ data: { confirmed: true } });
  }

  const { error } = await admin.rpc('report_receipt_problem', { p_token: token, p_reason: parsed.data.reason });
  if (error) return rpcFailure(error);
  return reply({ data: { reported: true } });
}
