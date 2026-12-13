// Leitura das coleções reais do Firestore (IDs de documento em texto) e
// conversão para IDs numéricos estáveis, que é o que o app Flutter espera.

import { db } from './config/firebase';

export type AnyMap = Record<string, unknown>;

export const COLLECTIONS = {
  categories: 'experienceCategories',
  tags: 'tags',
  experiences: 'experiences',
  routes: 'routes',
  users: 'users',
} as const;

export const EVENT_CATEGORY_NAME = 'evento';

export interface Doc {
  docId: string;
  data: AnyMap;
}

export interface Category {
  docId: string;
  categoryId: number;
  name: string;
}

// FNV-1a 32 bits limitado a 31 bits: inteiro positivo, estável e seguro em JSON/Dart.
export function numericId(docId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < docId.length; i++) {
    hash ^= docId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash & 0x7fffffff;
}

export function normalizeName(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

// Referências podem vir como DocumentReference, string com o ID/caminho ou mapa.
export function refId(v: unknown): string {
  if (!v) return '';
  if (typeof v === 'string') return v.split('/').pop() ?? '';
  const obj = v as AnyMap;
  if (typeof obj.id === 'string') return obj.id;
  if (typeof obj.categoryId === 'string') return obj.categoryId;
  return '';
}

export async function listDocs(collection: string): Promise<Doc[]> {
  const snap = await db.collection(collection).get();
  return snap.docs.map((d) => ({ docId: d.id, data: d.data() }));
}

export async function findByNumericId(
  collection: string,
  id: number,
): Promise<Doc | undefined> {
  const docs = await listDocs(collection);
  return docs.find((d) => numericId(d.docId) === id);
}

export async function getDoc(
  collection: string,
  docId: string,
): Promise<Doc | undefined> {
  const snap = await db.collection(collection).doc(docId).get();
  return snap.exists ? { docId: snap.id, data: snap.data() ?? {} } : undefined;
}

export async function loadCategories(): Promise<Map<string, Category>> {
  const docs = await listDocs(COLLECTIONS.categories);
  return new Map(
    docs.map((d) => [
      d.docId,
      {
        docId: d.docId,
        categoryId: numericId(d.docId),
        name: String(d.data.name ?? ''),
      },
    ]),
  );
}

export function isEventCategory(category: Category | undefined): boolean {
  return normalizeName(category?.name) === EVENT_CATEGORY_NAME;
}

// Contexto compartilhado pelos mappers: categorias, tags e URL pública da API.
export interface MapContext {
  categories: Map<string, Category>;
  tagsByName: Map<string, Doc>;
  baseUrl: string;
}

const CONTEXT_CACHE_TTL_MS = 60_000;
let cachedCategories: Map<string, Category> | null = null;
let cachedTagsByName: Map<string, Doc> | null = null;
let cacheExpiresAt = 0;
let cacheInFlight: Promise<void> | null = null;

async function refreshSharedCache(): Promise<void> {
  const [categories, tags] = await Promise.all([
    loadCategories(),
    listDocs(COLLECTIONS.tags),
  ]);
  cachedCategories = categories;
  cachedTagsByName = new Map(tags.map((t) => [normalizeName(t.data.name), t]));
  cacheExpiresAt = Date.now() + CONTEXT_CACHE_TTL_MS;
}

async function ensureSharedCache(): Promise<void> {
  if (cachedCategories && cachedTagsByName && Date.now() < cacheExpiresAt) {
    return;
  }
  if (!cacheInFlight) {
    cacheInFlight = refreshSharedCache().finally(() => {
      cacheInFlight = null;
    });
  }
  await cacheInFlight;
}

export async function loadContext(baseUrl: string): Promise<MapContext> {
  await ensureSharedCache();
  return {
    categories: cachedCategories!,
    tagsByName: cachedTagsByName!,
    baseUrl: baseUrl.replace(/\/+$/, ''),
  };
}
