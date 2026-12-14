import { Router } from 'express';
import { db } from '../config/firebase';
import { AuthedRequest, requireAuth } from '../middlewares/auth';
import { HttpError } from '../middlewares/errorHandler';
import { experienceCategory, toSpot } from '../mappers';
import { normalizeExperienceRegistration } from '../normalizers';
import { COLLECTIONS, isEventCategory, listDocs, numericId } from '../store';
import { getPlaceInfo, getPlaceInfos } from '../services/places';
import { requestContext } from './context';

const router = Router();

router.get('/spot', async (req, res, next) => {
  try {
    const { profileId } = req.query;
    const [ctx, experiences] = await Promise.all([
      requestContext(req),
      listDocs(COLLECTIONS.experiences),
    ]);
    const spots = experiences
      .filter((e) => !isEventCategory(experienceCategory(e, ctx)))
      .filter(
        (e) =>
          profileId === undefined ||
          numericId(String(e.data.ownerId ?? '')) === Number(profileId),
      );
    const places = await getPlaceInfos(spots);
    res.json(spots.map((s) => toSpot(s, ctx, places.get(s.docId))));
  } catch (e) {
    next(e);
  }
});

router.get('/spot/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [ctx, experiences] = await Promise.all([
      requestContext(req),
      listDocs(COLLECTIONS.experiences),
    ]);
    const spot = experiences.find((e) => numericId(e.docId) === id);
    if (!spot) {
      throw new HttpError(404, 'Spot não encontrado.');
    }
    res.json(toSpot(spot, ctx, await getPlaceInfo(spot)));
  } catch (e) {
    next(e);
  }
});

router.post('/spot', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const ctx = await requestContext(req);
    const data = normalizeExperienceRegistration(req.body, 'spot', ctx, req.uid);
    const ref = await db.collection(COLLECTIONS.experiences).add(data);
    res.status(201).json(toSpot({ docId: ref.id, data }, ctx));
  } catch (e) {
    next(e);
  }
});

export default router;
