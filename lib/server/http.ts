// Outils HTTP partages par les routes API (code serveur uniquement).
import { NextResponse } from 'next/server';
import type { ServerFailure } from '@/lib/server/auth';

// Reponse JSON jamais mise en cache (donnees privees ou changeantes).
export function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

// Format d'erreur des routes produits : { error: { message, code? } }.
export function fail(message: string, status: number, code?: string) {
  return reply({ error: code ? { code, message } : { message } }, status);
}

export function failWith(failure: ServerFailure) {
  return fail(failure.message, failure.status, failure.code);
}

// Type de contenu sans parametres, en minuscules ('' si absent).
export function requestContentType(request: Request) {
  return (request.headers.get('content-type') ?? '')
    .split(';')[0].trim().toLowerCase();
}

export class BodyError extends Error {
  constructor(readonly reason: 'EMPTY' | 'TOO_LARGE') {
    super(reason);
    this.name = 'BodyError';
  }
}

export function isBodyTooLarge(error: unknown) {
  return error instanceof BodyError && error.reason === 'TOO_LARGE';
}

// Lit le corps en s'arretant des que la limite est depassee :
// un envoi trop gros n'est jamais charge entierement en memoire.
export async function readBodyBytes(request: Request, maxBytes: number): Promise<Buffer> {
  if (!request.body) throw new BodyError('EMPTY');

  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    size += value.byteLength;
    if (size > maxBytes) {
      try { await reader.cancel(); } catch { /* Rien a afficher. */ }
      throw new BodyError('TOO_LARGE');
    }
    chunks.push(Buffer.from(value));
  }

  if (size === 0) throw new BodyError('EMPTY');
  return Buffer.concat(chunks);
}

// JSON strict : UTF-8 invalide ou JSON mal forme => exception.
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const bytes = await readBodyBytes(request, maxBytes);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return JSON.parse(text) as unknown;
}
