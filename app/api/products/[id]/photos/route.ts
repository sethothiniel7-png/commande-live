import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bucket = 'product-photos';
const maxBytes = 5 * 1024 * 1024;
const maxPixels = 30_000_000;

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function fail(message: string, status: number) {
  return reply({ error: { message } }, status);
}

type RouteContext = { params: Promise<{ id: string }> };

async function authorize(request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return { ok: false as const, response: fail('Produit invalide.', 400) };
  }

  const match = /^Bearer ([^\s]+)$/i.exec(
    request.headers.get('authorization') ?? '',
  );
  if (!match) {
    return { ok: false as const, response: fail('Connexion requise.', 401) };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !publicKey || !secret || !secret.startsWith('sb_secret_')) {
    return { ok: false as const, response: fail('Configuration serveur incomplete.', 503) };
  }

  try {
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const verifier = createClient(url, publicKey, options);
    const { data: session, error: sessionError } = await verifier.auth.getUser(match[1]);

    if (sessionError || !session.user) {
      return { ok: false as const, response: fail('Session invalide ou expiree.', 401) };
    }

    const admin = createClient(url, secret, options);
    const userId = session.user.id;

    const { data: vendor, error: vendorError } = await admin
      .from('vendors')
      .select('id')
      .eq('id', userId)
      .eq('is_active', true)
      .maybeSingle();

    if (vendorError) {
      return { ok: false as const, response: fail('Verification de la boutique impossible.', 503) };
    }
    if (!vendor) {
      return { ok: false as const, response: fail('Une boutique active est necessaire.', 403) };
    }

    const { data: product, error: productError } = await admin
      .from('products')
      .select('id')
      .eq('id', id)
      .eq('vendor_id', userId)
      .maybeSingle();

    if (productError) {
      return { ok: false as const, response: fail('Verification du produit impossible.', 503) };
    }
    if (!product) {
      return { ok: false as const, response: fail('Produit introuvable.', 404) };
    }

    return { ok: true as const, admin, userId, productId: id };
  } catch {
    return { ok: false as const, response: fail('Service temporairement indisponible.', 503) };
  }
}

async function readBytes(request: Request): Promise<Buffer> {
  if (!request.body) throw new Error('EMPTY');

  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    size += value.byteLength;
    if (size > maxBytes) {
      try { await reader.cancel(); } catch { /* Rien a afficher. */ }
      throw new Error('TOO_LARGE');
    }
    chunks.push(Buffer.from(value));
  }

  if (size === 0) throw new Error('EMPTY');
  return Buffer.concat(chunks);
}

export async function GET(request: Request, context: RouteContext) {
  const auth = await authorize(request, context);
  if (!auth.ok) return auth.response;

  const { data: photos, error } = await auth.admin
    .from('product_images')
    .select('id, storage_path, sort_order')
    .eq('product_id', auth.productId)
    .order('sort_order', { ascending: true })
    .limit(10);

  if (error || !photos) return fail('Lecture des photos impossible.', 503);
  if (photos.length === 0) return reply({ data: [] });

  const { data: links, error: linkError } = await auth.admin.storage
    .from(bucket)
    .createSignedUrls(photos.map((photo) => photo.storage_path), 300);

  if (
    linkError || !links || links.length !== photos.length ||
    links.some((link) => !link.signedUrl)
  ) {
    return fail('Affichage des photos impossible.', 503);
  }

  return reply({
    data: photos.map((photo, index) => ({
      id: photo.id,
      sortOrder: photo.sort_order,
      url: links[index].signedUrl,
    })),
  });
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await authorize(request, context);
  if (!auth.ok) return auth.response;

  const contentType = (request.headers.get('content-type') ?? '')
    .split(';')[0].trim().toLowerCase();

  const formats: Record<string, string> = {
    'image/jpeg': 'jpeg',
    'image/png': 'png',
    'image/webp': 'webp',
  };

  if (!formats[contentType]) {
    return fail('Format accepte : JPEG, PNG ou WebP.', 415);
  }

  const { data: last, error: listError } = await auth.admin
    .from('product_images')
    .select('sort_order')
    .eq('product_id', auth.productId)
    .order('sort_order', { ascending: false })
    .limit(1);

  if (listError || !last) return fail('Verification des photos impossible.', 503);

  const nextOrder = last.length ? last[0].sort_order + 1 : 0;
  if (nextOrder >= 10) return fail('Maximum de 10 photos atteint.', 409);

  let bytes: Buffer;
  try {
    bytes = await readBytes(request);
  } catch (error) {
    if (error instanceof Error && error.message === 'TOO_LARGE') {
      return fail('La photo depasse 5 Mo.', 413);
    }
    return fail('Lecture de la photo impossible.', 400);
  }

  let processed: Buffer;
  try {
    const image = sharp(bytes, { limitInputPixels: maxPixels, failOn: 'error' });
    const metadata = await image.metadata();

    if (
      metadata.format !== formats[contentType] ||
      !metadata.width || !metadata.height ||
      metadata.width * metadata.height > maxPixels ||
      (metadata.pages ?? 1) > 1
    ) {
      return fail('Image invalide, animee ou trop grande.', 400);
    }

    processed = await image
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return fail('Impossible de lire cette image.', 400);
  }

  const path = `${auth.userId}/${auth.productId}/${randomUUID()}.webp`;
  const { error: uploadError } = await auth.admin.storage
    .from(bucket)
    .upload(path, processed, { contentType: 'image/webp', upsert: false });

  if (uploadError) {
    console.error('Photo : resultat du stockage incertain.', path);
    return fail('Envoi impossible. Actualise les photos avant de reessayer.', 503);
  }

  const { data: photo, error: insertError } = await auth.admin
    .from('product_images')
    .insert({
      product_id: auth.productId,
      storage_path: path,
      sort_order: nextOrder,
    })
    .select('id, sort_order')
    .single();

  if (insertError || !photo) {
    if (insertError?.code === '23505') {
      const { error: cleanupError } = await auth.admin.storage.from(bucket).remove([path]);
      if (cleanupError) console.error('Photo : nettoyage a verifier.', path);
      return fail('Une autre photo a ete ajoutee en meme temps. Actualise et reessaie.', 409);
    }

    console.error('Photo : resultat de l’enregistrement incertain.', path);
    return fail('Enregistrement incertain. Actualise les photos avant de reessayer.', 503);
  }

  return reply({ data: { id: photo.id, sortOrder: photo.sort_order } }, 201);
}