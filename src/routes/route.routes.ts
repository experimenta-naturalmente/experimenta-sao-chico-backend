import { Router } from 'express';
import { getRouteByNumericId, listExperiences, listRoutes } from '../db/content';
import { HttpError } from '../middlewares/errorHandler';
import { toRoute } from '../mappers';
import { requestContext } from './context';

const router = Router();

router.get('/route', async (req, res, next) => {
  try {
    const [ctx, routes, experiences] = await Promise.all([
      requestContext(req),
      listRoutes(),
      listExperiences(),
    ]);
    res.json(routes.map((r) => toRoute(r, experiences, ctx)));
  } catch (e) {
    next(e);
  }
});

router.get('/route/:id', async (req, res, next) => {
  try {
    const [ctx, route, experiences] = await Promise.all([
      requestContext(req),
      getRouteByNumericId(Number(req.params.id)),
      listExperiences(),
    ]);
    if (!route) {
      throw new HttpError(404, 'Rota não encontrada.');
    }
    res.json(toRoute(route, experiences, ctx));
  } catch (e) {
    next(e);
  }
});

export default router;
