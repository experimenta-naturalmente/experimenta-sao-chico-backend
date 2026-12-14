// Nota e coordenadas das experiências via Google Places API (New).
// Pelos termos do Google, só o place ID pode ser persistido; nota e
// coordenadas ficam apenas em cache de memória.

import { db } from '../config/firebase';
import { env } from '../config/env';
import { AnyMap, COLLECTIONS, Doc } from '../store';

export interface PlaceInfo {
  placeId: string;
  rating: number | null;
  userRatingCount: number | null;
  latitude: number | null;
  longitude: number | null;
}

const PLACES_URL = 'https://places.googleapis.com/v1';
const FIELDS = ['id', 'rating', 'userRatingCount', 'location'];
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;
// São Francisco de Paula - RS
const REGION_CENTER = { latitude: -29.4481, longitude: -50.5836 };
const REGION_RADIUS_M = 50_000;

const cache = new Map<string, { info: PlaceInfo | null; expiresAt: number }>();
const inFlight = new Map<string, Promise<PlaceInfo | null>>();

interface PlaceResponse {
  id?: string;
  rating?: number;
  userRatingCount?: number;
  location?: { latitude?: number; longitude?: number };
}

function toPlaceInfo(p: PlaceResponse): PlaceInfo | null {
  if (!p.id) return null;
  return {
    placeId: p.id,
    rating: typeof p.rating === 'number' ? p.rating : null,
    userRatingCount:
      typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
    latitude: p.location?.latitude ?? null,
    longitude: p.location?.longitude ?? null,
  };
}

async function placesFetch(path: string, init: RequestInit, fieldMask: string) {
  const res = await fetch(`${PLACES_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': env.googlePlacesApiKey,
      'X-Goog-FieldMask': fieldMask,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Places API ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<AnyMap>;
}

async function fetchPlaceById(placeId: string): Promise<PlaceInfo | null> {
  const data = await placesFetch(
    `/places/${encodeURIComponent(placeId)}?languageCode=pt-BR`,
    { method: 'GET' },
    FIELDS.join(','),
  );
  return toPlaceInfo(data as PlaceResponse);
}

async function searchPlace(exp: Doc): Promise<PlaceInfo | null> {
  const address = (exp.data.address as AnyMap | undefined) ?? {};
  const textQuery = [
    exp.data.name,
    [address.street, address.number].filter(Boolean).join(' '),
    'São Francisco de Paula - RS',
    address.zipCode,
  ]
    .filter((p) => p !== undefined && String(p).trim().length > 0)
    .join(', ');

  const data = await placesFetch(
    '/places:searchText',
    {
      method: 'POST',
      body: JSON.stringify({
        textQuery,
        languageCode: 'pt-BR',
        regionCode: 'BR',
        pageSize: 1,
        locationBias: {
          circle: { center: REGION_CENTER, radius: REGION_RADIUS_M },
        },
      }),
    },
    FIELDS.map((f) => `places.${f}`).join(','),
  );
  const places = (data.places as PlaceResponse[] | undefined) ?? [];
  return places.length > 0 ? toPlaceInfo(places[0]) : null;
}

async function resolvePlace(exp: Doc): Promise<PlaceInfo | null> {
  const storedPlaceId = String(exp.data.googlePlaceId ?? '').trim();
  if (storedPlaceId) {
    return fetchPlaceById(storedPlaceId);
  }
  const info = await searchPlace(exp);
  if (info) {
    await db
      .collection(COLLECTIONS.experiences)
      .doc(exp.docId)
      .set({ googlePlaceId: info.placeId }, { merge: true });
  }
  return info;
}

export async function getPlaceInfo(exp: Doc): Promise<PlaceInfo | null> {
  if (!env.googlePlacesApiKey) return null;

  const cached = cache.get(exp.docId);
  if (cached && Date.now() < cached.expiresAt) return cached.info;

  let pending = inFlight.get(exp.docId);
  if (!pending) {
    pending = resolvePlace(exp)
      .then((info) => {
        cache.set(exp.docId, { info, expiresAt: Date.now() + CACHE_TTL_MS });
        return info;
      })
      .catch((e) => {
        console.warn(`[places] ${exp.docId}: ${(e as Error).message}`);
        cache.set(exp.docId, {
          info: cached?.info ?? null,
          expiresAt: Date.now() + FAILURE_TTL_MS,
        });
        return cached?.info ?? null;
      })
      .finally(() => inFlight.delete(exp.docId));
    inFlight.set(exp.docId, pending);
  }
  return pending;
}

export async function getPlaceInfos(
  exps: Doc[],
): Promise<Map<string, PlaceInfo | null>> {
  const entries = await Promise.all(
    exps.map(async (e) => [e.docId, await getPlaceInfo(e)] as const),
  );
  return new Map(entries);
}
