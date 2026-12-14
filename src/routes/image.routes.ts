import { Router } from 'express';
import { getExperience } from '../db/content';
import { HttpError } from '../middlewares/errorHandler';
import { AnyMap } from '../store';

const router = Router();

const DATA_URI = /^data:([^;,]+)?(;base64)?,(.*)$/s;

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

    const match = DATA_URI.exec(url);
    if (!match) {
      res.redirect(url);
      return;
    }

    const [, mimeType = 'application/octet-stream', base64, payload] = match;
    const body = base64
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload));
    res.set('Content-Type', mimeType);
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(body);
  } catch (e) {
    next(e);
  }
});

export default router;
