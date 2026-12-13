import { Router } from 'express';
import { db } from '../config/firebase';
import { AuthedRequest, requireAuth } from '../middlewares/auth';
import { HttpError } from '../middlewares/errorHandler';
import { experienceCategory, toEvent } from '../mappers';
import { normalizeExperienceRegistration } from '../normalizers';
import { COLLECTIONS, isEventCategory, listDocs, numericId } from '../store';
import { requestContext } from './context';

const router = Router();

router.get('/event', async (req, res, next) => {
  try {
    const [ctx, experiences] = await Promise.all([
      requestContext(req),
      listDocs(COLLECTIONS.experiences),
    ]);
    const events = experiences.filter((e) =>
      isEventCategory(experienceCategory(e, ctx)),
    );
    res.json(events.map((e) => toEvent(e, ctx)));
  } catch (e) {
    next(e);
  }
});

router.get('/event/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [ctx, experiences] = await Promise.all([
      requestContext(req),
      listDocs(COLLECTIONS.experiences),
    ]);
    const event = experiences.find(
      (e) =>
        numericId(e.docId) === id && isEventCategory(experienceCategory(e, ctx)),
    );
    if (!event) {
      throw new HttpError(404, 'Evento não encontrado.');
    }
    res.json(toEvent(event, ctx));
  } catch (e) {
    next(e);
  }
});

router.post('/event', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const ctx = await requestContext(req);
    const data = normalizeExperienceRegistration(req.body, 'event', ctx, req.uid);
    const ref = await db.collection(COLLECTIONS.experiences).add(data);
    res.status(201).json(toEvent({ docId: ref.id, data }, ctx));
  } catch (e) {
    next(e);
  }
});

export default router;
