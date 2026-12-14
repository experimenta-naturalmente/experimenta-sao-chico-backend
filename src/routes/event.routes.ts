import { Router } from 'express';
import { getExperienceByNumericId, insertExperience, listExperiences } from '../db/content';
import { AuthedRequest, requireAuth } from '../middlewares/auth';
import { HttpError } from '../middlewares/errorHandler';
import { experienceCategory, toEvent } from '../mappers';
import { normalizeExperienceRegistration } from '../normalizers';
import { isEventCategory } from '../store';
import { getPlaceInfo, getPlaceInfos } from '../services/places';
import { requestContext } from './context';

const router = Router();

router.get('/event', async (req, res, next) => {
  try {
    const [ctx, experiences] = await Promise.all([
      requestContext(req),
      listExperiences(),
    ]);
    const events = experiences.filter((e) =>
      isEventCategory(experienceCategory(e, ctx)),
    );
    const places = await getPlaceInfos(events);
    res.json(events.map((e) => toEvent(e, ctx, places.get(e.docId))));
  } catch (e) {
    next(e);
  }
});

router.get('/event/:id', async (req, res, next) => {
  try {
    const [ctx, event] = await Promise.all([
      requestContext(req),
      getExperienceByNumericId(Number(req.params.id)),
    ]);
    if (!event || !isEventCategory(experienceCategory(event, ctx))) {
      throw new HttpError(404, 'Evento não encontrado.');
    }
    res.json(toEvent(event, ctx, await getPlaceInfo(event)));
  } catch (e) {
    next(e);
  }
});

router.post('/event', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const ctx = await requestContext(req);
    const doc = await insertExperience(
      normalizeExperienceRegistration(req.body, 'event', ctx, req.uid),
    );
    res.status(201).json(toEvent(doc, ctx));
  } catch (e) {
    next(e);
  }
});

export default router;
