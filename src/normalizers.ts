// Converte o payload de cadastro enviado pelo app (ExperienceRegistration.toJson)
// no documento da coleção `experiences`, no mesmo formato dos já existentes.

import { admin } from './config/firebase';
import { HttpError } from './middlewares/errorHandler';
import { AnyMap, MapContext, normalizeName } from './store';

function asString(v: unknown, fallback = ''): string {
  return v === null || v === undefined ? fallback : String(v);
}

function asInt(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

function resolveCategoryDocId(v: unknown, ctx: MapContext): string {
  const c = (v as AnyMap) ?? {};
  const categoryId = asInt(c.categoryId, -1);
  const name = normalizeName(c.name);
  for (const category of ctx.categories.values()) {
    if (category.categoryId === categoryId || normalizeName(category.name) === name) {
      return category.docId;
    }
  }
  throw new HttpError(400, 'Categoria inválida.');
}

function normalizeTags(body: AnyMap): string[] {
  const selected = Array.isArray(body.selectedTags) ? body.selectedTags : [];
  const raw = selected.length > 0 ? selected : Array.isArray(body.tags) ? body.tags : [];
  return raw
    .map((t) => (typeof t === 'string' ? t : asString((t as AnyMap)?.name)))
    .filter((name) => name.length > 0);
}

function normalizeAttachments(body: AnyMap): { type: string; url: string }[] {
  const raw = Array.isArray(body.attachments) ? body.attachments : [];
  return raw
    .map((item) => (typeof item === 'string' ? item : asString((item as AnyMap)?.url)))
    .filter((url) => url.length > 0)
    .map((url) => ({ type: 'image', url }));
}

function normalizeAddress(body: AnyMap): {
  street: string;
  number: number;
  zipCode: string;
} {
  // No cadastro o endereço vem como string simples + zipCode/number separados.
  if (body.address && typeof body.address === 'object') {
    const a = body.address as AnyMap;
    return {
      street: asString(a.street),
      number: asInt(a.number ?? body.number),
      zipCode: asString(a.zipCode ?? body.zipCode),
    };
  }
  return {
    street: asString(body.address),
    number: asInt(body.number),
    zipCode: asString(body.zipCode),
  };
}

export function normalizeExperienceRegistration(
  body: AnyMap,
  kind: 'spot' | 'event',
  ctx: MapContext,
  ownerId?: string,
): AnyMap {
  const base: AnyMap = {
    cnpj: asString(body.cnpj),
    name: asString(body.name ?? body.fantasyName),
    email: asString(body.email),
    phone: asString(body.phone),
    description: asString(body.description),
    address: normalizeAddress(body),
    categoryId: resolveCategoryDocId(body.category, ctx),
    tags: normalizeTags(body),
    attachments: normalizeAttachments(body),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    ...(ownerId ? { ownerId } : {}),
  };

  if (kind === 'event') {
    return {
      ...base,
      details: asString(body.eventDetails ?? body.details),
      eventStart: asString(body.eventStart),
      eventEnd: asString(body.eventEnd),
    };
  }

  const openingHours = (Array.isArray(body.openingHours) ? body.openingHours : []).map(
    (o) => ({ ...(o as AnyMap), isWorkingDay: true }),
  );
  return { ...base, openingHours };
}
