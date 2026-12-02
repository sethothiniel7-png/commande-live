import { z } from 'zod';
import { createAdminClient } from '@/lib/server/auth';
import { reply } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Route PUBLIQUE : liste des boutiques actives ayant au moins un produit
// visible (actif, publie, avec photo). Ne renvoie que le nom, l'adresse
// du lien, la ville et l'etat "en live". Aucun numero, aucun chiffre de vente.
const vendorSchema = z.array(z.object({
  id: z.string().uuid(),
  shop_name: z.string(),
  slug: z.string(),
  city: z.string(),
}));

const productSchema = z.array(z.object({ vendor_id: z.string().uuid() }));
const liveSchema = z.array(z.object({ vendor_id: z.string().uuid() }));

export async function GET() {
  const admin = createAdminClient();
  if (!admin) return reply({ error: 'Service temporairement indisponible.' }, 503);

  try {
    const [vendors, products, lives] = await Promise.all([
      admin.from('vendors').select('id, shop_name, slug, city').eq('is_active', true).limit(500),
      // !inner : seulement les produits qui ont au moins une photo.
      admin.from('products')
        .select('vendor_id, product_images!inner(product_id)')
        .eq('is_active', true)
        .not('published_at', 'is', null)
        .limit(5000),
      admin.from('live_sessions').select('vendor_id').eq('status', 'en_cours').limit(500),
    ]);

    const vendorRows = vendorSchema.safeParse(vendors.data);
    const productRows = productSchema.safeParse(products.data);
    const liveRows = liveSchema.safeParse(lives.data);
    if (vendors.error || products.error || lives.error
        || !vendorRows.success || !productRows.success || !liveRows.success) {
      return reply({ error: 'Liste des boutiques indisponible.' }, 503);
    }

    const counts = new Map<string, number>();
    for (const row of productRows.data) counts.set(row.vendor_id, (counts.get(row.vendor_id) ?? 0) + 1);
    const live = new Set(liveRows.data.map((row) => row.vendor_id));

    const shops = vendorRows.data
      .filter((vendor) => (counts.get(vendor.id) ?? 0) > 0)
      .map((vendor) => ({
        name: vendor.shop_name,
        slug: vendor.slug,
        city: vendor.city,
        live: live.has(vendor.id),
        productCount: counts.get(vendor.id) ?? 0,
      }))
      .sort((a, b) => Number(b.live) - Number(a.live) || a.name.localeCompare(b.name, 'fr'));

    return reply({ data: shops });
  } catch {
    return reply({ error: 'Liste des boutiques indisponible.' }, 503);
  }
}
