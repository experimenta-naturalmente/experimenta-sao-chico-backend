// Conversores dos registros do banco para o JSON exato que o app Flutter espera.

import { UserRow } from './db/users';
import {
  AnyMap,
  Category,
  COLLECTIONS,
  Doc,
  MapContext,
  normalizeName,
  numericId,
  refId,
} from './store';
import { PlaceInfo } from './services/places';

function asString(v: unknown, fallback = ''): string {
  return v === null || v === undefined ? fallback : String(v);
}

function asInt(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

const UNKNOWN_CATEGORY = { categoryId: -1, name: '' };

export function toCategory(category: Category | undefined) {
  if (!category) return UNKNOWN_CATEGORY;
  return { categoryId: category.categoryId, name: category.name };
}

export function toTag(tag: Doc, ctx: MapContext) {
  return {
    tagId: numericId(tag.docId),
    name: asString(tag.data.name),
    categories: asArray(tag.data.experienceCategories)
      .map((ref) => ctx.categories.get(refId(ref)))
      .filter((c): c is Category => c !== undefined)
      .map(toCategory),
  };
}

// As experiências guardam só o nome das tags; buscamos o documento completo.
function resolveTag(raw: unknown, ctx: MapContext) {
  const name =
    typeof raw === 'string' ? raw : asString((raw as AnyMap | null)?.name);
  const tag = ctx.tagsByName.get(normalizeName(name));
  if (tag) return toTag(tag, ctx);
  return { tagId: numericId(`tag:${name}`), name, categories: [] };
}

export function toAddress(data: AnyMap | undefined) {
  const a = data ?? {};
  return {
    street: asString(a.street),
    number: asInt(a.number),
    zipCode: asString(a.zipCode),
  };
}

// Imagens gravadas como data URI (base64) não carregam no app; são servidas
// pela rota GET /image/experiences/:docId/:index.
export function attachmentUrl(
  url: string,
  experienceDocId: string,
  index: number,
  ctx: MapContext,
): string {
  if (!url.startsWith('data:')) return url;
  return `${ctx.baseUrl}/image/${COLLECTIONS.experiences}/${experienceDocId}/${index}`;
}

function toAttachments(exp: Doc, ctx: MapContext) {
  return asArray(exp.data.attachments)
    .map((raw, index) => {
      const url =
        typeof raw === 'string' ? raw : asString((raw as AnyMap)?.url);
      return {
        attachmentId: index + 1,
        url: attachmentUrl(url, exp.docId, index, ctx),
      };
    })
    .filter((a) => a.url.length > 0);
}

export function toOpeningHours(data: AnyMap) {
  return {
    dayOfWeek: asString(data.dayOfWeek),
    openingHour: asString(data.openingHour),
    closingHour: asString(data.closingHour),
  };
}

export function experienceCategory(exp: Doc, ctx: MapContext) {
  return ctx.categories.get(refId(exp.data.categoryId ?? exp.data.category));
}

function asNumberOrNull(v: unknown): number | null {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : null;
}

// Coordenadas cadastradas manualmente no documento têm prioridade sobre as do Google.
function toPlaceFields(exp: Doc, place: PlaceInfo | null | undefined) {
  const location = (exp.data.location as AnyMap | undefined) ?? {};
  const latitude = asNumberOrNull(location.latitude);
  const longitude = asNumberOrNull(location.longitude);
  const hasManualLocation = latitude !== null && longitude !== null;
  return {
    rating: place?.rating ?? null,
    userRatingCount: place?.userRatingCount ?? null,
    latitude: hasManualLocation ? latitude : place?.latitude ?? null,
    longitude: hasManualLocation ? longitude : place?.longitude ?? null,
  };
}

function baseExperience(exp: Doc, ctx: MapContext, place?: PlaceInfo | null) {
  const data = exp.data;
  return {
    id: numericId(exp.docId),
    cnpj: asString(data.cnpj),
    name: asString(data.name),
    email: asString(data.email),
    phone: asString(data.phone),
    description: asString(data.description),
    address: toAddress(data.address as AnyMap),
    category: toCategory(experienceCategory(exp, ctx)),
    tags: asArray(data.tags).map((t) => resolveTag(t, ctx)),
    attachments: toAttachments(exp, ctx),
    ...toPlaceFields(exp, place),
  };
}

export function toSpot(exp: Doc, ctx: MapContext, place?: PlaceInfo | null) {
  return {
    ...baseExperience(exp, ctx, place),
    openingHours: asArray(exp.data.openingHours)
      .map((o) => o as AnyMap)
      .filter((o) => o.isWorkingDay !== false)
      .map(toOpeningHours),
  };
}

export function toEvent(exp: Doc, ctx: MapContext, place?: PlaceInfo | null) {
  const data = exp.data;
  return {
    ...baseExperience(exp, ctx, place),
    details: asString(data.details ?? data.eventDetails),
    eventStart: asString(data.eventStart),
    eventEnd: asString(data.eventEnd),
  };
}

// Os itens da rota (experienceList) referenciam a experiência pelo nome.
function findRouteExperience(item: AnyMap, experiences: Doc[]): Doc | undefined {
  const docId = refId(item.experienceId ?? item.ref);
  if (docId) {
    const byId = experiences.find((e) => e.docId === docId);
    if (byId) return byId;
  }
  const name = normalizeName(item.name ?? item.title);
  return experiences.find((e) => normalizeName(e.data.name) === name);
}

export function toRoute(route: Doc, experiences: Doc[], ctx: MapContext) {
  const items = asArray(route.data.experienceList ?? route.data.experiences)
    .map((i) => i as AnyMap)
    .sort((a, b) => asInt(a.order ?? a.orderIndex) - asInt(b.order ?? b.orderIndex));

  const routeExperiences = items.map((item, index) => {
    const exp = findRouteExperience(item, experiences);
    const image = exp ? toAttachments(exp, ctx)[0]?.url ?? '' : '';
    return {
      routeExperienceId: index + 1,
      experienceId: exp ? numericId(exp.docId) : asInt(item.id),
      title: asString(item.name ?? item.title ?? exp?.data.name),
      description: asString(exp?.data.description),
      orderIndex: asInt(item.order ?? item.orderIndex, index + 1),
      image,
    };
  });

  return {
    id: numericId(route.docId),
    name: asString(route.data.name),
    description: asString(route.data.description),
    // Sem capa cadastrada, usa a imagem da primeira parada.
    coverImage: asString(route.data.coverImage) || (routeExperiences[0]?.image ?? ''),
    experiences: routeExperiences,
  };
}

export function toUser(user: UserRow) {
  return {
    id: user.numeric_id,
    username: user.name,
    email: user.email,
    cpf: user.cpf,
    phone: user.phone,
  };
}

// Perfil completo do usuário logado (GET /me).
export function toProfile(user: UserRow) {
  return {
    ...toUser(user),
    uid: user.uid,
    name: user.name,
    isAdmin: user.is_admin,
    hasProfileImage: user.has_profile_image,
    favoriteExperienceIds: user.favorite_experience_ids,
    lastLocation: user.last_location,
  };
}
