import { authenticateUser } from '@/lib/server/auth';
import { fail, failWith, reply } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Commandes de la cliente connectee par SMS : retrouvees avec son numero
// VERIFIE par Supabase (code SMS), jamais avec un numero envoye par le navigateur.
export async function GET(request: Request) {
  const auth = await authenticateUser(request);
  if (!auth.ok) return failWith(auth.failure);

  const { data: userData, error: userError } = await auth.admin.auth.admin.getUserById(auth.userId);
  if (userError || !userData?.user) return fail('Session invalide ou expirée.', 401, 'UNAUTHENTICATED');

  const user = userData.user;
  const digits = (user.phone ?? '').replace(/\D/g, '');
  if (!user.phone_confirmed_at || !/^[1-9][0-9]{7,14}$/.test(digits)) {
    return fail('Connecte-toi avec ton numéro de téléphone.', 403, 'PHONE_REQUIRED');
  }
  const phone = `+${digits}`;

  const { data, error } = await auth.admin
    .from('orders')
    .select(`
      reference, public_token, status, created_at, items_total_fcfa, deposit_fcfa,
      vendors ( shop_name ),
      order_items ( product_code, product_name, variant_options, quantity )
    `)
    .eq('customer_phone_e164', phone)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !data) return fail('Impossible de charger tes commandes.', 503, 'INTERNAL');

  return reply({
    data: {
      phone,
      orders: data,
    },
  });
}
