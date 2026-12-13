import { Router } from 'express';
import { HttpError } from '../middlewares/errorHandler';
import { toRoute } from '../mappers';
import { COLLECTIONS, listDocs, numericId } from '../store';
import { requestContext } from './context';

const router = Router();

router.get('/route', async (req, res, next) => {
  try {
    const [ctx, routes, experiences] = await Promise.all([
      requestContext(req),
      listDocs(COLLECTIONS.routes),
      listDocs(COLLECTIONS.experiences),
    ]);
    res.json(routes.map((r) => toRoute(r, experiences, ctx)));
  } catch (e) {
    next(e);
  }
});

router.get('/route/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [ctx, routes, experiences] = await Promise.all([
      requestContext(req),
      listDocs(COLLECTIONS.routes),
      listDocs(COLLECTIONS.experiences),
    ]);
    const route = routes.find((r) => numericId(r.docId) === id);
    if (!route) {
      throw new HttpError(404, 'Rota não encontrada.');
    }
    res.json(toRoute(route, experiences, ctx));
  } catch (e) {
    next(e);
  }
});

export default router;
