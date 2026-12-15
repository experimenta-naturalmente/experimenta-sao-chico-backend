import { Readable } from 'stream';
import { Router } from 'express';
import { getObject, UPLOADS_PREFIX } from '../config/storage';
import { getExperience } from '../db/content';
import { HttpError } from '../middlewares/errorHandler';
import { decodeDataUri } from '../services/images';
import { AnyMap } from '../store';

const router = Router();

// As chaves têm timestamp no nome e nunca são sobrescritas.
const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

router.get('/files/*', async (req, res, next) => {
  const key = (req.params as Record<string, string>)[0] ?? '';
  try {
    if (!key.startsWith(UPLOADS_PREFIX) || key.includes('..')) {
      throw new HttpError(404, 'Arquivo não encontrado.');
    }
    const obj = await getObject(key, req.get('if-none-match') ?? undefined);
    res.set('Cache-Control', IMMUTABLE_CACHE);
    if (obj.ContentType) res.set('Content-Type', obj.ContentType);
    if (obj.ContentLength !== undefined) res.set('Content-Length', String(obj.ContentLength));
    if (obj.ETag) res.set('ETag', obj.ETag);
    (obj.Body as Readable).on('error', next).pipe(res);
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 304) {
      res.set('Cache-Control', IMMUTABLE_CACHE).status(304).end();
      return;
    }
    if (status === 404 || (e as Error).name === 'NoSuchKey') {
      next(new HttpError(404, 'Arquivo não encontrado.'));
      return;
    }
    next(e);
  }
});

router.get('/image/experiences/:docId/:index', async (req, res, next) => {
  try {
    const exp = await getExperience(req.params.docId);
    const attachments = Array.isArray(exp?.data.attachments)
      ? exp.data.attachments
      : [];
    const raw = attachments[Number(req.params.index)];
    const url = typeof raw === 'string' ? raw : String((raw as AnyMap)?.url ?? '');
    if (!url) {
      throw new HttpError(404, 'Imagem não encontrada.');
    }

    const decoded = decodeDataUri(url);
    if (!decoded) {
      res.redirect(url);
      return;
    }

    res.set('Content-Type', decoded.mimeType);
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(decoded.body);
  } catch (e) {
    next(e);
  }
});

export default router;
