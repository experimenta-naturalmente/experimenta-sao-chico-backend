// Tipos e helpers compartilhados. Os IDs de documento vieram do Firestore (texto)
// e são convertidos para IDs numéricos estáveis, que é o que o app Flutter espera.

import { listCategories, listTags } from './db/content';

export type AnyMap = Record<string, unknown>;

// Nomes das coleções no Firestore, usados pelo seed e nas URLs de imagem.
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

// Referências podem vir como string com o ID/caminho ou como mapa.
export function refId(v: unknown): string {
  if (!v) return '';
  if (typeof v === 'string') return v.split('/').pop() ?? '';
  const obj = v as AnyMap;
  if (typeof obj.id === 'string') return obj.id;
  if (typeof obj.categoryId === 'string') return obj.categoryId;
  return '';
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

export async function loadContext(baseUrl: string): Promise<MapContext> {
  const [categories, tags] = await Promise.all([listCategories(), listTags()]);
  return {
    categories: new Map(categories.map((c) => [c.docId, c])),
    tagsByName: new Map(tags.map((t) => [normalizeName(t.data.name), t])),
    baseUrl: baseUrl.replace(/\/+$/, ''),
  };
}
