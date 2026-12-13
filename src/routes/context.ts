import { Request } from 'express';
import { env } from '../config/env';
import { loadContext, MapContext } from '../store';

export function publicBaseUrl(req: Request): string {
  if (env.publicApiUrl) return env.publicApiUrl;
  return `${req.protocol}://${req.get('host')}`;
}

export function requestContext(req: Request): Promise<MapContext> {
  return loadContext(publicBaseUrl(req));
}
