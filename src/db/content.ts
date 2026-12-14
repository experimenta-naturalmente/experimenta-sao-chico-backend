// Leitura e escrita do conteúdo público (categorias, tags, experiências, rotas).
// As linhas são devolvidas como `Doc` com os mesmos nomes de campo do Firestore,
// para que os mappers continuem gerando exatamente o JSON que o app espera.

import crypto from 'crypto';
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
  const id = newDocId();
  const rows = await query<ExperienceRow>(
    `INSERT INTO experiences (id, numeric_id, category_id, owner_id, name, cnpj,
       email, phone, description, address, attachments, opening_hours, tags,
       details, event_start, event_end)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING ${EXPERIENCE_COLUMNS}`,
    [
      id,
      numericId(id),
      exp.categoryId,
      exp.ownerId ?? null,
      exp.name,
      exp.cnpj,
      exp.email,
      exp.phone,
      exp.description,
      JSON.stringify(exp.address),
      JSON.stringify(exp.attachments),
      JSON.stringify(exp.openingHours),
      exp.tags,
      exp.details ?? null,
      exp.eventStart ?? null,
      exp.eventEnd ?? null,
    ],
  );
  return experienceToDoc(rows[0]);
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
      ...withoutNulls({ ownerId: r.owner_id }),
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
  opening_hours, extra, created_at`;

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
