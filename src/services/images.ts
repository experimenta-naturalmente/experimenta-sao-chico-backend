// Imagens enviadas em base64 (data URI) são gravadas no Garage e substituídas
// pelo link servido pela API, para não guardar o arquivo inteiro no Postgres.

import { uploadObject } from '../config/storage';
import { AnyMap } from '../store';

export const DATA_URI = /^data:([^;,]+)?(;base64)?,(.*)$/s;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

export function decodeDataUri(url: string): { mimeType: string; body: Buffer } | null {
  const match = DATA_URI.exec(url);
  if (!match) return null;
  const [, mimeType = 'application/octet-stream', base64, payload] = match;
  const body = base64
    ? Buffer.from(payload, 'base64')
    : Buffer.from(decodeURIComponent(payload));
  return { mimeType, body };
}

export async function storeDataUri(url: string): Promise<string> {
  const decoded = decodeDataUri(url);
  if (!decoded) return url;
  const ext = EXTENSIONS[decoded.mimeType.toLowerCase()] ?? 'bin';
  return uploadObject(decoded.body, `image.${ext}`, decoded.mimeType);
}

// Aceita os dois formatos de anexo: string solta ou { type, url }.
export async function storeInlineAttachments(attachments: unknown): Promise<unknown> {
  if (!Array.isArray(attachments)) return attachments;
  return Promise.all(
    attachments.map(async (raw) => {
      if (typeof raw === 'string') return storeDataUri(raw);
      const att = raw as AnyMap | null;
      if (att && typeof att.url === 'string' && att.url.startsWith('data:')) {
        return { ...att, url: await storeDataUri(att.url) };
      }
      return raw;
    }),
  );
}

export function hasInlineImage(attachments: unknown): boolean {
  return Array.isArray(attachments) && JSON.stringify(attachments).includes('"data:');
}
