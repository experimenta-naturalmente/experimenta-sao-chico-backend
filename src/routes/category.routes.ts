import { Router } from 'express';
import { toCategory, toTag } from '../mappers';
import { COLLECTIONS, listDocs } from '../store';
import { requestContext } from './context';

const router = Router();

router.get('/category', async (req, res, next) => {
  try {
    const ctx = await requestContext(req);
    res.json([...ctx.categories.values()].map(toCategory));
  } catch (e) {
    next(e);
  }
});

router.get('/category/:id/tags', async (req, res, next) => {
  try {
    const categoryId = Number(req.params.id);
    const ctx = await requestContext(req);
    const tags = (await listDocs(COLLECTIONS.tags))
      .map((t) => toTag(t, ctx))
      .filter((t) => t.categories.some((c) => c.categoryId === categoryId));
    res.json(tags);
  } catch (e) {
    next(e);
  }
});

export default router;
