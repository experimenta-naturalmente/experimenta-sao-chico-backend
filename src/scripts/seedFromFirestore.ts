// Copia o Firestore para o Postgres UMA vez (primeiro boot do banco).
// Roda como o serviço `db-seed` do docker-compose, antes da API subir.
// Se a tabela seed_state já tiver registro, não faz nada.
// `--force` apaga o conteúdo do Postgres e copia tudo de novo (use com cuidado:
// favoritos, perfis e experiências criados depois da migração são perdidos).

import { PoolClient } from 'pg';
import { DocumentReference, GeoPoint, Timestamp } from 'firebase-admin/firestore';
import { admin } from '../config/firebase';
import { pool } from '../db/pool';
import { ensureSchema } from '../db/schema';
import { AnyMap, COLLECTIONS, numericId, refId } from '../store';

const SEED_LOCK_KEY = 2718281828;
const force = process.argv.includes('--force');

type SourceDoc = { id: string; data: AnyMap };

// Converte tipos do Firestore em JSON puro. Bytes viram base64.
function toPlain(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (v instanceof DocumentReference) return v.path;
  if (v instanceof GeoPoint) return { latitude: v.latitude, longitude: v.longitude };
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return Buffer.from(v).toString('base64');
  if (Array.isArray(v)) return v.map(toPlain);
  if (typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v as AnyMap).map(([k, val]) => [k, toPlain(val)]),
    );
  }
  return v;
}

function str(v: unknown): string {
  return v === null || v === undefined ? '' : String(v);
}

function strOrNull(v: unknown): string | null {
  return v === null || v === undefined ? null : String(v);
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function obj(v: unknown): AnyMap {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as AnyMap) : {};
}

function toDate(v: unknown): Date {
  if (v instanceof Timestamp) return v.toDate();
  if (typeof v === 'string' || typeof v === 'number') {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

function rest(data: AnyMap, known: string[]): AnyMap {
  return toPlain(
    Object.fromEntries(Object.entries(data).filter(([k]) => !known.includes(k))),
  ) as AnyMap;
}

async function readCollection(name: string): Promise<SourceDoc[]> {
  const snap = await admin.firestore().collection(name).get();
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
}

async function insertCategories(client: PoolClient, docs: SourceDoc[]) {
  for (const d of docs) {
    await client.query(
      `INSERT INTO experience_categories (id, numeric_id, name, extra)
       VALUES ($1, $2, $3, $4)`,
      [d.id, numericId(d.id), str(d.data.name), rest(d.data, ['name'])],
    );
  }
}

async function insertTags(client: PoolClient, docs: SourceDoc[], categoryIds: Set<string>) {
  for (const d of docs) {
    await client.query(
      `INSERT INTO tags (id, numeric_id, name, extra) VALUES ($1, $2, $3, $4)`,
      [d.id, numericId(d.id), str(d.data.name), rest(d.data, ['name', 'experienceCategories'])],
    );
    const refs = arr(d.data.experienceCategories).map((r) => refId(toPlain(r)));
    let position = 0;
    for (const categoryId of new Set(refs)) {
      if (!categoryIds.has(categoryId)) {
        console.warn(`[seed] tag ${d.id}: categoria inexistente "${categoryId}", ignorada`);
        continue;
      }
      await client.query(
        `INSERT INTO tag_categories (tag_id, category_id, position) VALUES ($1, $2, $3)`,
        [d.id, categoryId, position++],
      );
    }
  }
}

const EXPERIENCE_FIELDS = [
  'categoryId', 'category', 'ownerId', 'name', 'cnpj', 'email', 'phone',
  'description', 'address', 'attachments', 'openingHours', 'socialNetworks',
  'tags', 'details', 'eventDetails', 'eventStart', 'eventEnd', 'googlePlaceId',
  'location', 'createdAt',
];

async function insertExperiences(
  client: PoolClient,
  docs: SourceDoc[],
  categoryIds: Set<string>,
) {
  for (const d of docs) {
    const data = d.data;
    const plain = toPlain(data) as AnyMap;
    let categoryId: string | null = refId(plain.categoryId ?? plain.category) || null;
    if (categoryId && !categoryIds.has(categoryId)) {
      console.warn(`[seed] experiência ${d.id}: categoria inexistente "${categoryId}"`);
      categoryId = null;
    }
    const tags = arr(plain.tags)
      .map((t) => (typeof t === 'string' ? t : str(obj(t).name)))
      .filter((t) => t.length > 0);
    const location = plain.location && typeof plain.location === 'object' ? plain.location : null;

    await client.query(
      `INSERT INTO experiences (id, numeric_id, category_id, owner_id, name, cnpj,
         email, phone, description, address, attachments, opening_hours,
         social_networks, tags, details, event_start, event_end, google_place_id,
         location, extra, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
         $16, $17, $18, $19, $20, $21)`,
      [
        d.id,
        numericId(d.id),
        categoryId,
        strOrNull(plain.ownerId),
        str(plain.name),
        str(plain.cnpj),
        str(plain.email),
        str(plain.phone),
        str(plain.description),
        JSON.stringify(obj(plain.address)),
        JSON.stringify(arr(plain.attachments)),
        JSON.stringify(arr(plain.openingHours)),
        JSON.stringify(obj(plain.socialNetworks)),
        tags,
        strOrNull(plain.details ?? plain.eventDetails),
        strOrNull(plain.eventStart),
        strOrNull(plain.eventEnd),
        strOrNull(plain.googlePlaceId),
        location ? JSON.stringify(location) : null,
        rest(data, EXPERIENCE_FIELDS),
        toDate(data.createdAt),
      ],
    );
  }
}

const ROUTE_FIELDS = [
  'ownerId', 'name', 'description', 'isLoop', 'experienceList', 'experiences',
  'openingHours', 'createdAt',
];

async function insertRoutes(client: PoolClient, docs: SourceDoc[]) {
  for (const d of docs) {
    const plain = toPlain(d.data) as AnyMap;
    await client.query(
      `INSERT INTO routes (id, numeric_id, owner_id, name, description, is_loop,
         experience_list, opening_hours, extra, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        d.id,
        numericId(d.id),
        strOrNull(plain.ownerId),
        str(plain.name),
        str(plain.description),
        plain.isLoop === true,
        JSON.stringify(arr(plain.experienceList ?? plain.experiences)),
        JSON.stringify(arr(plain.openingHours)),
        rest(d.data, ROUTE_FIELDS),
        toDate(d.data.createdAt),
      ],
    );
  }
}

const USER_FIELDS = [
  'uid', 'name', 'username', 'email', 'cpf', 'phone', 'profileImage',
  'favoriteExperienceIds', 'lastLocation', 'createdAt',
];

const INT32_MAX = 2147483647;

async function insertUsers(client: PoolClient, docs: SourceDoc[]) {
  for (const d of docs) {
    const data = d.data;
    const plain = toPlain(data) as AnyMap;
    const rawImage = data.profileImage;
    const image =
      Buffer.isBuffer(rawImage) || rawImage instanceof Uint8Array
        ? Buffer.from(rawImage)
        : null;
    const favorites = [
      ...new Set(
        arr(data.favoriteExperienceIds)
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0 && id <= INT32_MAX),
      ),
    ];
    const lastLocation =
      plain.lastLocation && typeof plain.lastLocation === 'object' ? plain.lastLocation : null;

    await client.query(
      `INSERT INTO users (uid, numeric_id, name, email, cpf, phone, profile_image,
         profile_image_type, favorite_experience_ids, last_location, extra, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        d.id,
        numericId(d.id),
        str(plain.name ?? plain.username),
        str(plain.email),
        str(plain.cpf),
        str(plain.phone),
        image,
        image ? 'image/jpeg' : null,
        favorites,
        lastLocation ? JSON.stringify(lastLocation) : null,
        rest(data, USER_FIELDS),
        toDate(data.createdAt),
      ],
    );
  }
}

const CONTENT_TABLES = [
  'tag_categories', 'tags', 'experiences', 'routes', 'experience_categories', 'users',
];

async function assertEmpty(client: PoolClient): Promise<void> {
  for (const table of CONTENT_TABLES) {
    const { rows } = await client.query(`SELECT EXISTS (SELECT 1 FROM ${table}) AS has_rows`);
    if (rows[0].has_rows) {
      throw new Error(
        `A tabela "${table}" já tem dados mas o seed nunca foi concluído. ` +
          'Rode com --force para apagar e copiar o Firestore de novo.',
      );
    }
  }
}

async function seed(client: PoolClient): Promise<void> {
  const { rows: state } = await client.query('SELECT seeded_at FROM seed_state');
  if (state.length > 0 && !force) {
    console.log(
      `[seed] Postgres já populado em ${new Date(state[0].seeded_at).toISOString()}. Nada a fazer.`,
    );
    return;
  }

  console.log('[seed] Lendo o Firestore...');
  const [categories, tags, experiences, routes, users] = await Promise.all([
    readCollection(COLLECTIONS.categories),
    readCollection(COLLECTIONS.tags),
    readCollection(COLLECTIONS.experiences),
    readCollection(COLLECTIONS.routes),
    readCollection(COLLECTIONS.users),
  ]);
  const counts = {
    experienceCategories: categories.length,
    tags: tags.length,
    experiences: experiences.length,
    routes: routes.length,
    users: users.length,
  };
  console.log('[seed] Documentos lidos:', counts);

  await client.query('BEGIN');
  try {
    if (force) {
      console.warn('[seed] --force: apagando o conteúdo atual do Postgres');
      await client.query(`TRUNCATE ${CONTENT_TABLES.join(', ')}, seed_state CASCADE`);
    } else {
      await assertEmpty(client);
    }

    const categoryIds = new Set(categories.map((c) => c.id));
    await insertCategories(client, categories);
    await insertTags(client, tags, categoryIds);
    await insertExperiences(client, experiences, categoryIds);
    await insertRoutes(client, routes);
    await insertUsers(client, users);

    await client.query(
      `INSERT INTO seed_state (id, source, counts) VALUES (1, 'firestore', $1)
       ON CONFLICT (id) DO UPDATE SET source = EXCLUDED.source,
         counts = EXCLUDED.counts, seeded_at = now()`,
      [counts],
    );
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  }
  console.log('[seed] Postgres populado com sucesso.');
}

async function main(): Promise<void> {
  await ensureSchema();
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [SEED_LOCK_KEY]);
    await seed(client);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [SEED_LOCK_KEY]).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error('[seed] Falhou:', e instanceof Error ? e.message : e);
  process.exit(1);
});
