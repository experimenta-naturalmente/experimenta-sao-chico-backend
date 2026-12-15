import { deleteObject, PROFILES_PREFIX, putObject } from '../config/storage';
import { AnyMap, numericId } from '../store';
import { query } from './pool';

export interface UserRow {
  uid: string;
  numeric_id: number;
  name: string;
  email: string;
  cpf: string;
  phone: string;
  has_profile_image: boolean;
  is_admin: boolean;
  favorite_experience_ids: number[];
  last_location: AnyMap | null;
  created_at: Date;
}

// isAdmin veio do Firestore e fica em `extra`; só é alterado direto no banco.
const USER_COLUMNS = `uid, numeric_id, name, email, cpf, phone,
  (profile_image_key IS NOT NULL OR profile_image IS NOT NULL) AS has_profile_image,
  COALESCE(extra->>'isAdmin', '') IN ('true', '1') AS is_admin,
  favorite_experience_ids, last_location, created_at`;

export async function getUser(uid: string): Promise<UserRow | undefined> {
  const rows = await query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE uid = $1`,
    [uid],
  );
  return rows[0];
}

export async function getUserByNumericId(
  id: number,
): Promise<UserRow | undefined> {
  const rows = await query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE numeric_id = $1`,
    [id],
  );
  return rows[0];
}

export interface UserProfilePatch {
  name?: string;
  email?: string;
  cpf?: string;
  phone?: string;
}

// Cria o usuário se não existir; campos ausentes no patch mantêm o valor atual.
export async function upsertUserProfile(
  uid: string,
  patch: UserProfilePatch,
): Promise<UserRow> {
  const rows = await query<UserRow>(
    `INSERT INTO users (uid, numeric_id, name, email, cpf, phone)
     VALUES ($1, $2, COALESCE($3, ''), COALESCE($4, ''), COALESCE($5, ''), COALESCE($6, ''))
     ON CONFLICT (uid) DO UPDATE SET
       name = COALESCE($3, users.name),
       email = COALESCE($4, users.email),
       cpf = COALESCE($5, users.cpf),
       phone = COALESCE($6, users.phone),
       updated_at = now()
     RETURNING ${USER_COLUMNS}`,
    [
      uid,
      numericId(uid),
      patch.name ?? null,
      patch.email ?? null,
      patch.cpf ?? null,
      patch.phone ?? null,
    ],
  );
  return rows[0];
}

export type ProfileImage =
  | { key: string; type: string }
  | { image: Buffer; type: string };

export async function getProfileImage(uid: string): Promise<ProfileImage | undefined> {
  const rows = await query<{
    profile_image_key: string | null;
    profile_image: Buffer | null;
    profile_image_type: string | null;
  }>(
    'SELECT profile_image_key, profile_image, profile_image_type FROM users WHERE uid = $1',
    [uid],
  );
  const row = rows[0];
  const type = row?.profile_image_type ?? 'image/jpeg';
  if (row?.profile_image_key) return { key: row.profile_image_key, type };
  if (row?.profile_image) return { image: row.profile_image, type };
  return undefined;
}

async function storeProfileImage(uid: string, image: Buffer, type: string): Promise<string> {
  const ext = type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  return putObject(PROFILES_PREFIX, image, `${uid}.${ext}`, type);
}

export async function setProfileImage(
  uid: string,
  image: Buffer,
  type: string,
): Promise<void> {
  const key = await storeProfileImage(uid, image, type);
  const previous = await query<{ old_key: string | null }>(
    `WITH old AS (SELECT profile_image_key FROM users WHERE uid = $1)
     INSERT INTO users (uid, numeric_id, profile_image_key, profile_image_type)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (uid) DO UPDATE SET
       profile_image_key = $3, profile_image = NULL, profile_image_type = $4, updated_at = now()
     RETURNING (SELECT profile_image_key FROM old) AS old_key`,
    [uid, numericId(uid), key, type],
  );
  const oldKey = previous[0]?.old_key;
  if (oldKey && oldKey !== key) {
    await deleteObject(oldKey).catch((e) =>
      console.warn(`Falha ao apagar foto antiga ${oldKey}`, e),
    );
  }
}

// Fotos ainda gravadas no Postgres (BYTEA) vão para o Garage. Idempotente.
export async function migrateProfileImages(): Promise<number> {
  const rows = await query<{ uid: string; profile_image: Buffer; profile_image_type: string | null }>(
    `SELECT uid, profile_image, profile_image_type FROM users
      WHERE profile_image IS NOT NULL AND profile_image_key IS NULL`,
  );
  for (const row of rows) {
    const type = row.profile_image_type ?? 'image/jpeg';
    const key = await storeProfileImage(row.uid, row.profile_image, type);
    await query(
      `UPDATE users SET profile_image_key = $2, profile_image = NULL, updated_at = now()
        WHERE uid = $1`,
      [row.uid, key],
    );
  }
  return rows.length;
}

export async function addFavorite(uid: string, experienceId: number): Promise<number[]> {
  const rows = await query<{ favorite_experience_ids: number[] }>(
    `INSERT INTO users (uid, numeric_id, favorite_experience_ids)
     VALUES ($1, $2, ARRAY[$3::integer])
     ON CONFLICT (uid) DO UPDATE SET
       favorite_experience_ids = CASE
         WHEN $3 = ANY(users.favorite_experience_ids) THEN users.favorite_experience_ids
         ELSE array_append(users.favorite_experience_ids, $3)
       END,
       updated_at = now()
     RETURNING favorite_experience_ids`,
    [uid, numericId(uid), experienceId],
  );
  return rows[0].favorite_experience_ids;
}

export async function removeFavorite(uid: string, experienceId: number): Promise<number[]> {
  const rows = await query<{ favorite_experience_ids: number[] }>(
    `UPDATE users
        SET favorite_experience_ids = array_remove(favorite_experience_ids, $2),
            updated_at = now()
      WHERE uid = $1
      RETURNING favorite_experience_ids`,
    [uid, experienceId],
  );
  return rows[0]?.favorite_experience_ids ?? [];
}

export async function setLastLocation(
  uid: string,
  latitude: number,
  longitude: number,
): Promise<AnyMap> {
  const location = { latitude, longitude, updatedAt: new Date().toISOString() };
  await query(
    `INSERT INTO users (uid, numeric_id, last_location)
     VALUES ($1, $2, $3)
     ON CONFLICT (uid) DO UPDATE SET last_location = $3, updated_at = now()`,
    [uid, numericId(uid), JSON.stringify(location)],
  );
  return location;
}

export interface PasswordResetCode {
  codeHash: string;
  expiresAt: Date;
  attempts: number;
}

export async function savePasswordResetCode(
  email: string,
  codeHash: string,
  expiresAt: Date,
): Promise<void> {
  await query(
    `INSERT INTO password_reset_codes (email, code_hash, expires_at, attempts)
     VALUES ($1, $2, $3, 0)
     ON CONFLICT (email) DO UPDATE SET
       code_hash = $2, expires_at = $3, attempts = 0, created_at = now()`,
    [email, codeHash, expiresAt],
  );
}

export async function getPasswordResetCode(
  email: string,
): Promise<PasswordResetCode | undefined> {
  const rows = await query<{ code_hash: string; expires_at: Date; attempts: number }>(
    'SELECT code_hash, expires_at, attempts FROM password_reset_codes WHERE email = $1',
    [email],
  );
  const row = rows[0];
  if (!row) return undefined;
  return { codeHash: row.code_hash, expiresAt: row.expires_at, attempts: row.attempts };
}

export async function incrementPasswordResetAttempts(email: string): Promise<void> {
  await query(
    'UPDATE password_reset_codes SET attempts = attempts + 1 WHERE email = $1',
    [email],
  );
}

export async function deletePasswordResetCode(email: string): Promise<void> {
  await query('DELETE FROM password_reset_codes WHERE email = $1', [email]);
}
