import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ slug: string }> };

const vendorSchema = z.object({
  id: z.string().uuid(),
  shop_name: z.string(),
  slug: z.string(),
  city: z.string(),
});

const productSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  code: z.string(),
  description: z.string().nullable(),
  price_fcfa: z.number().int().positive(),
  category: z.string(),
  condition: z.string().nullable(),
});

const imageSchema = z.object({
  product_id: z.string().uuid(),
  storage_path: z.string(),
  sort_order: z.number().int().min(0),
});

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function validPhotoPath(path: string, vendorId: string, productId: string) {
  const parts = path.split('/');
  if (
    parts.length !== 3 ||
    parts[0] !== vendorId ||
    parts[1] !== productId ||
    !parts[2].endsWith('.webp')
  ) {
    return false;
  }
  return z.string().uuid().safeParse(parts[2].slice(0, -5)).success;
}

export async function GET(request: Request, context: RouteContext) {
  const { slug: rawSlug } = await context.params;
  const slug = rawSlug.trim().toLowerCase();

  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) {
    return reply({ error: 'Boutique introuvable.' }, 404);
  }

  const after = new URL(request.url).searchParams.get('after');
  if (after && !z.string().uuid().safeParse(after).success) {
    return reply({ error: 'Position de lecture invalide.' }, 400);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret || !secret.startsWith('sb_secret_')) {
    return reply({ error: 'Boutique temporairement indisponible.' }, 503);
  }

  try {
    const admin = createClient(url, secret, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: vendorData, error: vendorError } = await admin
      .from('vendors')
      .select('id, shop_name, slug, city')
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();

    if (vendorError) {
      return reply({ error: 'Boutique temporairement indisponible.' }, 503);
    }
    if (!vendorData) return reply({ error: 'Boutique introuvable.' }, 404);

    const vendorResult = vendorSchema.safeParse(vendorData);
    if (!vendorResult.success) {
      return reply({ error: 'Boutique temporairement indisponible.' }, 503);
    }
    const vendor = vendorResult.data;

    let query = admin
      .from('products')
      .select('id, name, code, description, price_fcfa, category, condition')
      .eq('vendor_id', vendor.id)
      .eq('is_active', true)
      .not('published_at', 'is', null)
      .order('id', { ascending: true })
      .limit(25);

    if (after) query = query.gt('id', after);

    const { data: productData, error: productError } = await query;
    if (productError || !productData) {
      return reply({ error: 'Chargement des produits impossible.' }, 503);
    }

    const productResult = z.array(productSchema).safeParse(productData);
    if (!productResult.success) {
      return reply({ error: 'Chargement des produits impossible.' }, 503);
    }

    const page = productResult.data.slice(0, 24);
    const nextCursor = productResult.data.length > 24
      ? page[page.length - 1].id
      : null;

    if (page.length === 0) {
      return reply({
        shop: { name: vendor.shop_name, slug: vendor.slug, city: vendor.city },
        products: [],
        nextCursor,
      });
    }

    const ids = page.map((product) => product.id);
    const { data: imageData, error: imageError } = await admin
      .from('product_images')
      .select('product_id, storage_path, sort_order')
      .in('product_id', ids)
      .lt('sort_order', 10)
      .order('sort_order', { ascending: true })
      .limit(240);

    if (imageError || !imageData) {
      return reply({ error: 'Chargement des photos impossible.' }, 503);
    }

    const imageResult = z.array(imageSchema).safeParse(imageData);
    if (!imageResult.success) {
      return reply({ error: 'Chargement des photos impossible.' }, 503);
    }

    const images = imageResult.data.filter((image) =>
      validPhotoPath(image.storage_path, vendor.id, image.product_id),
    );

    const photosByProduct = new Map<string, string[]>();

    if (images.length > 0) {
      const { data: links, error: linkError } = await admin.storage
        .from('product-photos')
        .createSignedUrls(images.map((image) => image.storage_path), 300);

      const linkResult = z.array(
        z.object({ signedUrl: z.string().url() }),
      ).safeParse(links);

      if (linkError || !linkResult.success || linkResult.data.length !== images.length) {
        return reply({ error: 'Affichage des photos impossible.' }, 503);
      }

      images.forEach((image, index) => {
        const existing = photosByProduct.get(image.product_id) ?? [];
        existing.push(linkResult.data[index].signedUrl);
        photosByProduct.set(image.product_id, existing);
      });
    }

    const products = page.flatMap((product) => {
      const photos = photosByProduct.get(product.id) ?? [];
      if (photos.length === 0) return [];

      return [{
        id: product.id,
        name: product.name,
        code: product.code,
        description: product.description,
        priceFcfa: product.price_fcfa,
        category: product.category,
        condition: product.condition,
        photos,
      }];
    });

    return reply({
      shop: { name: vendor.shop_name, slug: vendor.slug, city: vendor.city },
      products,
      nextCursor,
    });
  } catch {
    return reply({ error: 'Boutique temporairement indisponible.' }, 503);
  }
}