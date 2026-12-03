import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { authorizeVendorProduct } from '@/lib/server/auth';
import {
  fail,
  failWith,
  isBodyTooLarge,
  readBodyBytes,
  reply,
  requestContentType,
} from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bucket = 'product-photos';
const maxBytes = 5 * 1024 * 1024;
const maxPixels = 30_000_000;

type RouteContext = { params: Promise<{ id: string }> };

async function authorize(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const auth = await authorizeVendorProduct(request, id);
  if (auth.ok) return auth;
  return { ok: false as const, response: failWith(auth.failure) };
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

  const contentType = requestContentType(request);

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
    bytes = await readBodyBytes(request, maxBytes);
  } catch (error) {
    if (isBodyTooLarge(error)) {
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