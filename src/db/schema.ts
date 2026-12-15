import { withTransaction } from './pool';

const SCHEMA_LOCK_KEY = 4815162342;

// Idempotente: roda a cada boot da API e do db-seed.
// `id` guarda o ID de documento original do Firestore; `numeric_id` é o
// inteiro estável que o app Flutter usa (ver numericId em store.ts).
// Campos sem coluna própria vão para `extra`, para nada se perder na migração.
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS experience_categories (
  id          TEXT PRIMARY KEY,
  numeric_id  INTEGER NOT NULL UNIQUE,
  name        TEXT NOT NULL DEFAULT '',
  extra       JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS tags (
  id          TEXT PRIMARY KEY,
  numeric_id  INTEGER NOT NULL UNIQUE,
  name        TEXT NOT NULL DEFAULT '',
  extra       JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS tag_categories (
  tag_id       TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  category_id  TEXT NOT NULL REFERENCES experience_categories(id) ON DELETE CASCADE,
  position     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tag_id, category_id)
);

CREATE TABLE IF NOT EXISTS experiences (
  id               TEXT PRIMARY KEY,
  numeric_id       INTEGER NOT NULL UNIQUE,
  category_id      TEXT REFERENCES experience_categories(id) ON DELETE SET NULL,
  owner_id         TEXT,
  name             TEXT NOT NULL DEFAULT '',
  cnpj             TEXT NOT NULL DEFAULT '',
  email            TEXT NOT NULL DEFAULT '',
  phone            TEXT NOT NULL DEFAULT '',
  description      TEXT NOT NULL DEFAULT '',
  address          JSONB NOT NULL DEFAULT '{}',
  attachments      JSONB NOT NULL DEFAULT '[]',
  opening_hours    JSONB NOT NULL DEFAULT '[]',
  social_networks  JSONB NOT NULL DEFAULT '{}',
  tags             TEXT[] NOT NULL DEFAULT '{}',
  details          TEXT,
  event_start      TEXT,
  event_end        TEXT,
  google_place_id  TEXT,
  location         JSONB,
  extra            JSONB NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS experiences_category_idx ON experiences (category_id);
CREATE INDEX IF NOT EXISTS experiences_owner_idx ON experiences (owner_id);

CREATE TABLE IF NOT EXISTS routes (
  id               TEXT PRIMARY KEY,
  numeric_id       INTEGER NOT NULL UNIQUE,
  owner_id         TEXT,
  name             TEXT NOT NULL DEFAULT '',
  description      TEXT NOT NULL DEFAULT '',
  is_loop          BOOLEAN NOT NULL DEFAULT false,
  experience_list  JSONB NOT NULL DEFAULT '[]',
  opening_hours    JSONB NOT NULL DEFAULT '[]',
  extra            JSONB NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE routes ADD COLUMN IF NOT EXISTS cover_image TEXT;

CREATE TABLE IF NOT EXISTS users (
  uid                      TEXT PRIMARY KEY,
  numeric_id               INTEGER NOT NULL UNIQUE,
  name                     TEXT NOT NULL DEFAULT '',
  email                    TEXT NOT NULL DEFAULT '',
  cpf                      TEXT NOT NULL DEFAULT '',
  phone                    TEXT NOT NULL DEFAULT '',
  profile_image            BYTEA,
  profile_image_type       TEXT,
  favorite_experience_ids  INTEGER[] NOT NULL DEFAULT '{}',
  last_location            JSONB,
  extra                    JSONB NOT NULL DEFAULT '{}',
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Chave da foto no Garage. profile_image (BYTEA) só resta de dados ainda não migrados.
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image_key TEXT;

CREATE TABLE IF NOT EXISTS password_reset_codes (
  email       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS seed_state (
  id          SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  source      TEXT NOT NULL,
  counts      JSONB NOT NULL DEFAULT '{}',
  seeded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export async function ensureSchema(): Promise<void> {
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [SCHEMA_LOCK_KEY]);
    await client.query(SCHEMA_SQL);
  });
}
