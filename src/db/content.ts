// Leitura e escrita do conteúdo público (categorias, tags, experiências, rotas).
// As linhas são devolvidas como `Doc` com os mesmos nomes de campo do Firestore,
// para que os mappers continuem gerando exatamente o JSON que o app espera.

import crypto from 'crypto';
import { QueryResultRow } from 'pg';
import { fileUrl, legacyStoragePrefix } from '../config/storage';
import { HttpError } from '../middlewares/errorHandler';
import { hasInlineImage, storeInlineAttachments } from '../services/images';
import { AnyMap, Category, Doc, numericId } from '../store';
import { query } from './pool';

interface CategoryRow {
  id: string;
  numeric_id: number;
  name: string;
}

interface TagRow {
  id: string;
  name: string;
  extra: AnyMap;
  category_ids: string[];
}

interface ExperienceRow {
  id: string;
  category_id: string | null;
  owner_id: string | null;
  name: string;
  cnpj: string;
  email: string;
  phone: string;
  description: string;
  address: AnyMap;
  attachments: unknown[];
  opening_hours: unknown[];
  social_networks: AnyMap;
  tags: string[];
  details: string | null;
  event_start: string | null;
  event_end: string | null;
  google_place_id: string | null;
  location: AnyMap | null;
  extra: AnyMap;
  created_at: Date;
}

interface RouteRow {
  id: string;
  owner_id: string | null;
  name: string;
  description: string;
  is_loop: boolean;
  experience_list: unknown[];
  opening_hours: unknown[];
  cover_image: string | null;
  extra: AnyMap;
  created_at: Date;
}

// Mesmo formato dos IDs automáticos do Firestore (20 caracteres alfanuméricos).
const ID_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function newDocId(): string {
  const bytes = crypto.randomBytes(20);
  let id = '';
  for (const b of bytes) id += ID_ALPHABET[b % ID_ALPHABET.length];
  return id;
}

function withoutNulls(map: AnyMap): AnyMap {
  return Object.fromEntries(
    Object.entries(map).filter(([, v]) => v !== null && v !== undefined),
  );
}

export async function listCategories(): Promise<Category[]> {
  const rows = await query<CategoryRow>(
    'SELECT id, numeric_id, name FROM experience_categories ORDER BY name',
  );
  return rows.map((r) => ({
    docId: r.id,
    categoryId: r.numeric_id,
    name: r.name,
  }));
}

export async function listTags(): Promise<Doc[]> {
  const rows = await query<TagRow>(
    `SELECT t.id, t.name, t.extra,
            COALESCE(
              array_agg(tc.category_id ORDER BY tc.position)
                FILTER (WHERE tc.category_id IS NOT NULL),
              '{}'
            ) AS category_ids
       FROM tags t
       LEFT JOIN tag_categories tc ON tc.tag_id = t.id
      GROUP BY t.id
      ORDER BY t.name`,
  );
  return rows.map((r) => ({
    docId: r.id,
    data: { ...r.extra, name: r.name, experienceCategories: r.category_ids },
  }));
}

const EXPERIENCE_COLUMNS = `id, category_id, owner_id, name, cnpj, email, phone,
  description, address, attachments, opening_hours, social_networks, tags,
  details, event_start, event_end, google_place_id, location, extra, created_at`;

function experienceToDoc(r: ExperienceRow): Doc {
  return {
    docId: r.id,
    data: {
      ...r.extra,
      ...withoutNulls({
        categoryId: r.category_id,
        ownerId: r.owner_id,
        details: r.details,
        eventStart: r.event_start,
        eventEnd: r.event_end,
        googlePlaceId: r.google_place_id,
        location: r.location,
      }),
      name: r.name,
      cnpj: r.cnpj,
      email: r.email,
      phone: r.phone,
      description: r.description,
      address: r.address,
      attachments: r.attachments,
      openingHours: r.opening_hours,
      socialNetworks: r.social_networks,
      tags: r.tags,
      createdAt: r.created_at.toISOString(),
    },
  };
}

export async function listExperiences(): Promise<Doc[]> {
  const rows = await query<ExperienceRow>(
    `SELECT ${EXPERIENCE_COLUMNS} FROM experiences ORDER BY created_at, id`,
  );
  return rows.map(experienceToDoc);
}

export async function getExperience(docId: string): Promise<Doc | undefined> {
  const rows = await query<ExperienceRow>(
    `SELECT ${EXPERIENCE_COLUMNS} FROM experiences WHERE id = $1`,
    [docId],
  );
  return rows[0] ? experienceToDoc(rows[0]) : undefined;
}

export async function getExperienceByNumericId(
  id: number,
): Promise<Doc | undefined> {
  const rows = await query<ExperienceRow>(
    `SELECT ${EXPERIENCE_COLUMNS} FROM experiences WHERE numeric_id = $1`,
    [id],
  );
  return rows[0] ? experienceToDoc(rows[0]) : undefined;
}

export interface NewExperience {
  categoryId: string;
  ownerId?: string;
  name: string;
  cnpj: string;
  email: string;
  phone: string;
  description: string;
  address: AnyMap;
  attachments: unknown[];
  openingHours: unknown[];
  tags: string[];
  details?: string;
  eventStart?: string;
  eventEnd?: string;
}

export async function insertExperience(exp: NewExperience): Promise<Doc> {
  return createExperienceDoc({ ...exp });
}

// Escrita no formato de documento do Firestore (usado pelo painel web e pelo
// cadastro do app). Campos conhecidos vão para colunas; o resto, para `extra`.

type FieldKind = 'text' | 'textOrNull' | 'jsonArray' | 'jsonObject' | 'jsonOrNull' | 'tags' | 'bool';
type FieldSpec = Record<string, [column: string, kind: FieldKind]>;

const READ_ONLY_FIELDS = new Set(['id', 'createdAt', 'updatedAt']);

const EXPERIENCE_FIELDS: FieldSpec = {
  categoryId: ['category_id', 'textOrNull'],
  ownerId: ['owner_id', 'textOrNull'],
  name: ['name', 'text'],
  cnpj: ['cnpj', 'text'],
  email: ['email', 'text'],
  phone: ['phone', 'text'],
  description: ['description', 'text'],
  address: ['address', 'jsonObject'],
  attachments: ['attachments', 'jsonArray'],
  openingHours: ['opening_hours', 'jsonArray'],
  socialNetworks: ['social_networks', 'jsonObject'],
  tags: ['tags', 'tags'],
  details: ['details', 'textOrNull'],
  eventDetails: ['details', 'textOrNull'],
  eventStart: ['event_start', 'textOrNull'],
  eventEnd: ['event_end', 'textOrNull'],
  googlePlaceId: ['google_place_id', 'textOrNull'],
  location: ['location', 'jsonOrNull'],
};

const ROUTE_FIELDS: FieldSpec = {
  ownerId: ['owner_id', 'textOrNull'],
  name: ['name', 'text'],
  description: ['description', 'text'],
  isLoop: ['is_loop', 'bool'],
  experienceList: ['experience_list', 'jsonArray'],
  openingHours: ['opening_hours', 'jsonArray'],
  coverImage: ['cover_image', 'textOrNull'],
};

function toColumnValue(field: string, value: unknown, kind: FieldKind): unknown {
  const isEmpty = value === null || value === undefined;
  switch (kind) {
    case 'text':
      return isEmpty ? '' : String(value);
    case 'textOrNull':
      return isEmpty ? null : String(value);
    case 'bool':
      return value === true;
    case 'tags':
      if (isEmpty) return [];
      if (!Array.isArray(value)) throw new HttpError(400, `"${field}" deve ser uma lista.`);
      return value
        .map((t) => (typeof t === 'string' ? t : String((t as AnyMap | null)?.name ?? '')))
        .filter((t) => t.length > 0);
    case 'jsonArray':
      if (isEmpty) return '[]';
      if (!Array.isArray(value)) throw new HttpError(400, `"${field}" deve ser uma lista.`);
      return JSON.stringify(value);
    case 'jsonObject':
      if (isEmpty) return '{}';
      if (typeof value !== 'object' || Array.isArray(value)) {
        throw new HttpError(400, `"${field}" deve ser um objeto.`);
      }
      return JSON.stringify(value);
    case 'jsonOrNull':
      return isEmpty ? null : JSON.stringify(value);
  }
}

function splitFields(fields: AnyMap, spec: FieldSpec) {
  const columns = new Map<string, unknown>();
  const extra: AnyMap = {};
  for (const [field, value] of Object.entries(fields)) {
    if (value === undefined || READ_ONLY_FIELDS.has(field)) continue;
    const target = spec[field];
    if (target) {
      columns.set(target[0], toColumnValue(field, value, target[1]));
    } else {
      extra[field] = value;
    }
  }
  return { columns, extra };
}

async function insertDoc<R extends QueryResultRow>(
  table: string,
  returning: string,
  fields: AnyMap,
  spec: FieldSpec,
): Promise<R> {
  const id = newDocId();
  const { columns, extra } = splitFields(fields, spec);
  const names = ['id', 'numeric_id', 'extra', ...columns.keys()];
  const values = [id, numericId(id), JSON.stringify(extra), ...columns.values()];
  const placeholders = values.map((_, i) => `$${i + 1}`);
  const rows = await query<R>(
    `INSERT INTO ${table} (${names.join(', ')}) VALUES (${placeholders.join(', ')})
     RETURNING ${returning}`,
    values,
  );
  return rows[0];
}

async function updateDoc<R extends QueryResultRow>(
  table: string,
  returning: string,
  docId: string,
  fields: AnyMap,
  spec: FieldSpec,
): Promise<R | undefined> {
  const { columns, extra } = splitFields(fields, spec);
  const values: unknown[] = [docId, JSON.stringify(extra)];
  const sets = ['extra = extra || $2::jsonb', 'updated_at = now()'];
  for (const [column, value] of columns) {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  }
  const rows = await query<R>(
    `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $1 RETURNING ${returning}`,
    values,
  );
  return rows[0];
}

async function withStoredImages(fields: AnyMap): Promise<AnyMap> {
  if (!hasInlineImage(fields.attachments)) return fields;
  return { ...fields, attachments: await storeInlineAttachments(fields.attachments) };
}

export async function createExperienceDoc(fields: AnyMap): Promise<Doc> {
  const row = await insertDoc<ExperienceRow>(
    'experiences', EXPERIENCE_COLUMNS, await withStoredImages(fields), EXPERIENCE_FIELDS,
  );
  return experienceToDoc(row);
}

export async function updateExperienceDoc(docId: string, fields: AnyMap): Promise<Doc | undefined> {
  const row = await updateDoc<ExperienceRow>(
    'experiences', EXPERIENCE_COLUMNS, docId, await withStoredImages(fields), EXPERIENCE_FIELDS,
  );
  return row ? experienceToDoc(row) : undefined;
}

// Migração idempotente das imagens antigas: base64 no banco vai para o Garage
// e links do endpoint web do Garage passam a apontar para a API.
export async function migrateStoredImages(): Promise<{ experiences: number; routes: number }> {
  const legacy = legacyStoragePrefix();
  const files = fileUrl('');

  const rewrittenExperiences = await query<{ id: string }>(
    `UPDATE experiences
        SET attachments = replace(attachments::text, $1, $2)::jsonb, updated_at = now()
      WHERE strpos(attachments::text, $1) > 0
      RETURNING id`,
    [legacy, files],
  );
  const rewrittenRoutes = await query(
    `UPDATE routes
        SET cover_image = $2 || substr(cover_image, length($1) + 1), updated_at = now()
      WHERE strpos(cover_image, $1) = 1
      RETURNING id`,
    [legacy, files],
  );

  const inline = await query<{ id: string; attachments: unknown[] }>(
    `SELECT id, attachments FROM experiences WHERE strpos(attachments::text, '"data:') > 0`,
  );
  for (const row of inline) {
    const attachments = await storeInlineAttachments(row.attachments);
    await query(
      'UPDATE experiences SET attachments = $2::jsonb, updated_at = now() WHERE id = $1',
      [row.id, JSON.stringify(attachments)],
    );
  }

  return {
    experiences: new Set([...rewrittenExperiences, ...inline].map((r) => r.id)).size,
    routes: rewrittenRoutes.length,
  };
}

export async function deleteExperienceDoc(docId: string): Promise<boolean> {
  const rows = await query('DELETE FROM experiences WHERE id = $1 RETURNING id', [docId]);
  return rows.length > 0;
}

export async function listExperiencesByOwner(ownerId: string): Promise<Doc[]> {
  const rows = await query<ExperienceRow>(
    `SELECT ${EXPERIENCE_COLUMNS} FROM experiences WHERE owner_id = $1 ORDER BY created_at, id`,
    [ownerId],
  );
  return rows.map(experienceToDoc);
}

export async function setExperiencePlaceId(
  docId: string,
  placeId: string,
): Promise<void> {
  await query(
    'UPDATE experiences SET google_place_id = $2, updated_at = now() WHERE id = $1',
    [docId, placeId],
  );
}

function routeToDoc(r: RouteRow): Doc {
  return {
    docId: r.id,
    data: {
      ...r.extra,
      ...withoutNulls({ ownerId: r.owner_id, coverImage: r.cover_image }),
      name: r.name,
      description: r.description,
      isLoop: r.is_loop,
      experienceList: r.experience_list,
      openingHours: r.opening_hours,
      createdAt: r.created_at.toISOString(),
    },
  };
}

const ROUTE_COLUMNS = `id, owner_id, name, description, is_loop, experience_list,
  opening_hours, cover_image, extra, created_at`;

export async function listRoutes(): Promise<Doc[]> {
  const rows = await query<RouteRow>(
    `SELECT ${ROUTE_COLUMNS} FROM routes ORDER BY created_at, id`,
  );
  return rows.map(routeToDoc);
}

export async function getRouteByNumericId(id: number): Promise<Doc | undefined> {
  const rows = await query<RouteRow>(
    `SELECT ${ROUTE_COLUMNS} FROM routes WHERE numeric_id = $1`,
    [id],
  );
  return rows[0] ? routeToDoc(rows[0]) : undefined;
}

export async function createRouteDoc(fields: AnyMap): Promise<Doc> {
  return routeToDoc(await insertDoc<RouteRow>('routes', ROUTE_COLUMNS, fields, ROUTE_FIELDS));
}

export async function updateRouteDoc(docId: string, fields: AnyMap): Promise<Doc | undefined> {
  const row = await updateDoc<RouteRow>('routes', ROUTE_COLUMNS, docId, fields, ROUTE_FIELDS);
  return row ? routeToDoc(row) : undefined;
}

export async function deleteRouteDoc(docId: string): Promise<boolean> {
  const rows = await query('DELETE FROM routes WHERE id = $1 RETURNING id', [docId]);
  return rows.length > 0;
}
