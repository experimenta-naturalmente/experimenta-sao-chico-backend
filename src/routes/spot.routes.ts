import { Router } from 'express';
import { getExperienceByNumericId, insertExperience, listExperiences } from '../db/content';
import { AuthedRequest, requireAuth } from '../middlewares/auth';
import { HttpError } from '../middlewares/errorHandler';
import { experienceCategory, toSpot } from '../mappers';
import { normalizeExperienceRegistration } from '../normalizers';
import { isEventCategory, numericId } from '../store';
import { getPlaceInfo, getPlaceInfos } from '../services/places';
import { requestContext } from './context';

const router = Router();

router.get('/spot', async (req, res, next) => {
  try {
    const { profileId } = req.query;
    const [ctx, experiences] = await Promise.all([
      requestContext(req),
      listExperiences(),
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
    const [ctx, spot] = await Promise.all([
      requestContext(req),
      getExperienceByNumericId(Number(req.params.id)),
    ]);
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
    const doc = await insertExperience(
      normalizeExperienceRegistration(req.body, 'spot', ctx, req.uid),
    );
    res.status(201).json(toSpot(doc, ctx));
  } catch (e) {
    next(e);
  }
});

export default router;
